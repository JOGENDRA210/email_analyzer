import '../loadEnv.js';
import axios from 'axios';
import ollamaPrompt, { systemPrompt, cleanEmail, complaintClassifierSystem } from './ollamaPrompt.js';
import { collectKeywordHits, getRankedCategoryScores, normalizeCategory } from './keywords.js';
import { selectComplaintFewShotExamples } from './complaintTrainingData.js';

// Normalize OLLAMA URLs: accept either a base host (http://host:port) or a full API path.
// Default to 127.0.0.1 instead of localhost to avoid IPv6 resolution issues on Windows.
function resolveOllamaBaseUrl(rawValue) {
  const value = String(rawValue || 'http://127.0.0.1:11434').trim();
  return value.replace(/\/api\/.+$/, '').replace(/\/$/, '');
}

const ollamaBase = resolveOllamaBaseUrl(process.env.OLLAMA_URL);
const OLLAMA_URL = String(process.env.OLLAMA_URL || `${ollamaBase}/api/generate`).replace(/\/$/, '');
// Prefer the newer Ollama embed endpoint `/api/embed`.
const OLLAMA_EMBEDDINGS_URL = String(process.env.OLLAMA_EMBEDDINGS_URL || `${ollamaBase}/api/embed`).replace(/\/$/, '');
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:7b';
const DEFAULT_EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const TARGET_CATEGORIES = [
  'Frozen Account',
  'Fraud / Scam',
  'Phishing',
  'Unauthorized Transaction',
  'Identity Theft',
  'Threatening / Extortion',
  'OTP Misuse',
  'Mobile SIM Block'
];

function safeParseJsonMaybe(text) {
  if (!text || typeof text !== 'string') return null;
  // try direct parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // try to extract JSON object substring
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch (e2) {
        return null;
      }
    }
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logOllamaRequestFailure(endpoint, payload, err) {
  const status = err?.response?.status ?? err?.status ?? null;
  const message = err?.response?.data?.error || err?.response?.data?.message || err?.message || String(err);
  console.error({
    endpoint,
    status,
    message,
    payload
  });
}

// Simple concurrency limiter and rate limiter for Ollama calls
const MAX_CONCURRENT = Math.max(1, Number(process.env.OLLAMA_MAX_CONCURRENT || 4));
const MIN_INTERVAL_MS = Math.max(0, Number(process.env.OLLAMA_MIN_INTERVAL_MS || 150));
let currentConcurrency = 0;
let lastRequestAt = 0;
const pendingQueue = [];

async function acquireSlot() {
  if (currentConcurrency < MAX_CONCURRENT) {
    currentConcurrency += 1;
    return;
  }

  await new Promise((resolve) => pendingQueue.push(resolve));
  currentConcurrency += 1;
}

function releaseSlot() {
  currentConcurrency = Math.max(0, currentConcurrency - 1);
  const next = pendingQueue.shift();
  if (next) next();
}

async function sendOllamaRequestWithRetries(requestUrl, payload, { maxAttempts = 3, baseDelay = 300 } = {}) {
  let attempt = 0;
  while (attempt < maxAttempts) {
    attempt += 1;
    try {
      // rate-limit: ensure min interval between requests
      const now = Date.now();
      const since = now - lastRequestAt;
      if (since < MIN_INTERVAL_MS) {
        await sleep(MIN_INTERVAL_MS - since);
      }

      await acquireSlot();
      try {
        const resp = await axios.post(requestUrl, payload, { timeout: 30000 });
        lastRequestAt = Date.now();
        return resp;
      } finally {
        releaseSlot();
      }
    } catch (err) {
      logOllamaRequestFailure(requestUrl, payload, err);
      const isLast = attempt >= maxAttempts;
      const shouldRetry = !isLast && (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET' || err.response?.status >= 500 || err.code === 'ETIMEDOUT');
      if (!shouldRetry) throw err;
      const delay = baseDelay * Math.pow(2, attempt - 1);
      await sleep(delay + Math.floor(Math.random() * 100));
    }
  }
  throw new Error('Ollama request failed after retries');
}

export async function classifyText(rawText, subject = '(no subject)', preCalculatedCandidates = null) {
  const cleaned = cleanEmail(rawText || '');
  const rankedCandidates = preCalculatedCandidates || getRankedCategoryScores(cleaned, 3);
  let fewShotExamples = [];

  try {
    fewShotExamples = await selectComplaintFewShotExamples({
      subject,
      bodyText: cleaned,
      limit: Math.max(0, Number(process.env.COMPLAINT_FEW_SHOT_LIMIT || 3))
    });
  } catch (error) {
    console.warn('Unable to load complaint CSV examples for few-shot prompting:', error && error.message ? error.message : error);
  }

  // Build a user prompt using cleaned body; use a placeholder subject since worker sends combined snippet+body
  const userPrompt = ollamaPrompt.buildUserPrompt(subject, cleaned, rankedCandidates, fewShotExamples);

  // Default fallback using keyword hits
  function fallbackFromKeywords() {
    const emailLike = { subject: subject, snippet: '', bodyText: cleaned };
    const hits = collectKeywordHits(emailLike, '');
    const scoredCategories = rankedCandidates || getRankedCategoryScores(cleaned, 3);
    const categories = scoredCategories.map((item) => item.category).filter((category) => category !== 'Uncategorized');
    const primaryCategory = categories.length > 0 ? categories[0] : 'Uncategorized';
    const topScore = scoredCategories[0]?.score || 0;
    const confidence = categories.length > 0 ? Math.min(95, 45 + topScore) : 30;
    const summary = cleaned ? (cleaned.length > 240 ? cleaned.slice(0, 237) + '...' : cleaned) : '';
    return {
      category: primaryCategory,
      primaryCategory,
      secondaryCategory: categories[1] || '',
      categories,
      confidence,
      summary,
      needsManualReview: categories.length === 0 || topScore < 10,
      inferenceSource: 'keyword-fallback'
    };
  }

  try {
    // First: ask the dedicated complaint classifier prompt (meaning-first).
    try {
      const complaintPayload = {
        model: DEFAULT_MODEL,
        system: complaintClassifierSystem || ollamaPrompt.complaintClassifierSystem,
        prompt: ollamaPrompt.buildComplaintClassifierPrompt(subject, cleaned, fewShotExamples),
        stream: false,
        format: 'json'
      };

      const complaintResp = await sendOllamaRequestWithRetries(OLLAMA_URL, complaintPayload, { maxAttempts: 2, baseDelay: 200 });
      let complaintParsed = null;
      if (complaintResp?.data) {
        if (typeof complaintResp.data === 'string') {
          complaintParsed = safeParseJsonMaybe(complaintResp.data);
        } else if (typeof complaintResp.data === 'object') {
          complaintParsed = safeParseJsonMaybe(JSON.stringify(complaintResp.data)) || complaintResp.data;
        }
      }

      if (complaintParsed) {
        const primaryC = complaintParsed.primary_category || complaintParsed.primaryCategory || complaintParsed.category || '';
        const confidenceC = Number(complaintParsed.confidence || 0) || 0;
        const normalizedPrimary = normalizeCategory(primaryC || '');

        // Accept classifier output if it is one of our target categories or explicit Non Complaint.
        if (normalizedPrimary && (TARGET_CATEGORIES.includes(normalizedPrimary) || String(primaryC).toLowerCase().includes('non'))) {
          return {
            category: normalizedPrimary === '' ? 'Non Complaint' : normalizedPrimary,
            primaryCategory: normalizedPrimary === '' ? 'Non Complaint' : normalizedPrimary,
            secondaryCategory: '',
            categories: normalizedPrimary ? [normalizedPrimary] : [],
            confidence: Math.max(0, Math.min(100, confidenceC || 60)),
            summary: complaintParsed.summary || (cleaned.length > 240 ? cleaned.slice(0, 237) + '...' : cleaned),
            needsManualReview: false,
            inferenceSource: 'ollama'
          };
        }
      }
    } catch (complaintErr) {
      // Non-fatal: log and continue to the default full prompt path
      console.warn('Complaint classifier Ollama request failed, continuing to main prompt:', complaintErr && complaintErr.message ? complaintErr.message : complaintErr);
    }

    const payload = {
      model: DEFAULT_MODEL,
      system: systemPrompt,
      prompt: userPrompt,
      stream: false,
      format: 'json'
    };

    const maxAttempts = Math.max(1, Number(process.env.OLLAMA_MAX_ATTEMPTS || 3));
    const resp = await sendOllamaRequestWithRetries(OLLAMA_URL, payload, { maxAttempts, baseDelay: 300 });

    // Try to extract JSON from response in several common shapes
    let parsed = null;
    if (resp.data) {
      if (typeof resp.data === 'string') {
        parsed = safeParseJsonMaybe(resp.data);
      } else if (typeof resp.data === 'object') {
        // common responses might include an `output` field or `response`
        if (resp.data.output) {
          parsed = typeof resp.data.output === 'string' ? safeParseJsonMaybe(resp.data.output) : resp.data.output;
        } else if (resp.data.response) {
          parsed = typeof resp.data.response === 'string' ? safeParseJsonMaybe(resp.data.response) : resp.data.response;
        } else if (resp.data.results && Array.isArray(resp.data.results) && resp.data.results[0]) {
          parsed = typeof resp.data.results[0] === 'string' ? safeParseJsonMaybe(resp.data.results[0]) : resp.data.results[0];
        } else if (resp.data[0]) {
          parsed = typeof resp.data[0] === 'string' ? safeParseJsonMaybe(resp.data[0]) : resp.data[0];
        } else {
          // fallback to stringify and attempt to find JSON
          parsed = safeParseJsonMaybe(JSON.stringify(resp.data));
        }
      }
    }

    if (!parsed) {
      return fallbackFromKeywords();
    }

    // Normalize keys (accept both snake_case and camelCase)
    const primary = parsed.primary_category || parsed.primaryCategory || parsed.primary || parsed.category || '';
    const secondary = parsed.secondary_category || parsed.secondaryCategory || parsed.secondary || '';
    const confidenceRaw = parsed.confidence || parsed.confidence_score || parsed.confidenceScore || 0;
    const summary = parsed.summary || parsed.excerpt || parsed.description || '';
    const categories = parsed.categories || parsed.matched_categories || [];

    const confidence = Number.isFinite(Number(confidenceRaw)) ? Math.max(0, Math.min(100, Number(confidenceRaw))) : 0;

    const normalizedCategories = (Array.isArray(categories) ? categories : (typeof categories === 'string' ? [categories] : []))
      .map((category) => normalizeCategory(category))
      .filter((category) => category !== 'Uncategorized');
    const fallbackPrimary = rankedCandidates[0]?.category || normalizedCategories[0] || 'Uncategorized';
    const aiPrimary = normalizeCategory(primary || fallbackPrimary);
    const topCandidate = rankedCandidates[0]?.category || '';
    let primaryCategory = topCandidate && rankedCandidates[0].score >= 12 && aiPrimary !== topCandidate ? topCandidate : aiPrimary;
    const secondaryCategory = secondary ? normalizeCategory(secondary) : '';
    const topScore = rankedCandidates[0]?.score || 0;

    if (!TARGET_CATEGORIES.includes(primaryCategory)) {
      primaryCategory = 'MANUAL_REVIEW';
    }

    return {
      category: primaryCategory,
      primaryCategory,
      secondaryCategory: primaryCategory === 'MANUAL_REVIEW' ? '' : (secondaryCategory === 'Uncategorized' ? '' : secondaryCategory),
      categories: [...new Set([primaryCategory, ...normalizedCategories].filter((category) => TARGET_CATEGORIES.includes(category)))],
      confidence,
      summary: summary || (cleaned.length > 240 ? cleaned.slice(0, 237) + '...' : cleaned),
      needsManualReview: primaryCategory === 'MANUAL_REVIEW' || parsed.needsManualReview || parsed.needs_manual_review || topScore < 10,
      inferenceSource: 'ollama'
    };
  } catch (e) {
    // on any failure, fallback to keyword engine
    console.warn('Ollama classification failed, falling back to keywords:', e && e.message ? e.message : e);
    return fallbackFromKeywords();
  }
}

export async function embedText(text, model = DEFAULT_EMBEDDING_MODEL) {
  // Ollama 0.24+ expects POST /api/embed with { model, input }
  const payload = { model, input: String(text || '') };
  const maxAttempts = Math.max(1, Number(process.env.OLLAMA_EMBED_MAX_ATTEMPTS || 3));
  try {
    const resp = await sendOllamaRequestWithRetries(OLLAMA_EMBEDDINGS_URL, payload, { maxAttempts, baseDelay: 250 });
    const data = resp?.data;

    // Preferred shape for 0.24+: response.data.embeddings?.[0]
    const embedding = (data && (data.embeddings?.[0] || data.embedding || data.vector)) || (Array.isArray(data) ? data : null);

    if (!Array.isArray(embedding) || embedding.length === 0) {
      throw new Error('Ollama embedding response did not include a vector.');
    }

    return embedding.map((value) => Number(value) || 0);
  } catch (err) {
    throw new Error('Ollama embedding failed: ' + (err && err.message ? err.message : 'no vector returned'));
  }
}

export { normalizeCategory };

export default { classifyText, embedText, normalizeCategory };
