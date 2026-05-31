import crypto from 'crypto';
import { Pool } from 'pg';
import { embedText } from './ollamaClient.js';
import { normalizeCategory } from './keywords.js';
import { extractEntities } from './entityExtractor.js';

const ALLOWED_STATUSES = new Set(['NEW', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'FALSE_POSITIVE']);
const ALLOWED_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const SEMANTIC_MATCH_CATEGORIES = [
  'Frozen Account',
  'Fraud / Scam',
  'Phishing',
  'Unauthorized Transaction',
  'Identity Theft',
  'Threatening / Extortion',
  'OTP Misuse',
  'Mobile SIM Block'
];
const SEMANTIC_EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const SEMANTIC_COMPARISON_LIMIT = Math.max(25, Number(process.env.SEMANTIC_COMPARISON_LIMIT || 250));
const SEMANTIC_MATCH_THRESHOLD = Math.max(0, Math.min(1, Number(process.env.SEMANTIC_MATCH_THRESHOLD || 0.82)));
const SEMANTIC_REPEAT_THRESHOLD = Math.max(0, Math.min(1, Number(process.env.SEMANTIC_REPEAT_THRESHOLD || 0.9)));

const DEFAULT_KNOWN_SCAM_PATTERNS = [
  {
    patternKey: 'upi_fake_handle_fraud',
    label: 'Fake UPI handle scam',
    category: 'Fraud / Scam',
    patternText: 'A scammer shares a fake UPI handle or QR code and asks the victim to transfer money to complete a purchase, refund, or verification.'
  },
  {
    patternKey: 'bank_link_phishing',
    label: 'Bank link phishing',
    category: 'Phishing',
    patternText: 'The attacker sends a fake bank login or KYC link that mimics a real bank website and steals credentials or OTPs.'
  },
  {
    patternKey: 'otp_theft',
    label: 'OTP theft attempt',
    category: 'OTP Misuse',
    patternText: 'The message or complaint describes an attacker asking for a one time password, login OTP, or verification code to take over an account or authorize a transaction.'
  },
  {
    patternKey: 'account_frozen_extortion',
    label: 'Frozen account extortion',
    category: 'Frozen Account',
    patternText: 'The victim is told their account is frozen or blocked and is asked to pay a fee, share credentials, or verify personal details to restore access.'
  },
  {
    patternKey: 'unauthorized_debit_fraud',
    label: 'Unauthorized debit fraud',
    category: 'Unauthorized Transaction',
    patternText: 'Money is deducted, transferred, or debited without permission and the complaint mentions bank fraud, UPI fraud, or unknown transactions.'
  },
  {
    patternKey: 'identity_account_opening',
    label: 'Identity theft account misuse',
    category: 'Identity Theft',
    patternText: 'Personal documents, Aadhaar, PAN, photos, or a name are misused to open accounts, create fake profiles, or impersonate the victim.'
  },
  {
    patternKey: 'blackmail_threat',
    label: 'Threatening blackmail',
    category: 'Threatening / Extortion',
    patternText: 'The sender threatens to leak private photos, file false cases, harm the victim, or continues demanding payment under threat.'
  },
  {
    patternKey: 'sim_swap_attack',
    label: 'SIM swap or SIM block attack',
    category: 'Mobile SIM Block',
    patternText: 'The phone number or SIM is blocked, deactivated, cloned, swapped, or ported without permission and access to the number is lost.'
  }
];

let pool = null;
let schemaInitialized = false;

function getDatabaseUrl() {
  return process.env.SUPABASE_DATABASE_URL || process.env.SUPABASE_POSTGRES_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function getPool() {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    return null;
  }

  if (!pool) {
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });

    pool.on('error', (error) => {
      console.error('Postgres pool error:', error && error.message ? error.message : error);
    });
  }

  return pool;
}

function toTextArray(values = []) {
  return [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean))];
}

function normalizeStatus(value = '') {
  const status = String(value || '').trim().toUpperCase();
  return ALLOWED_STATUSES.has(status) ? status : 'NEW';
}

function normalizePriority(value = '') {
  const priority = String(value || '').trim().toUpperCase();
  return ALLOWED_PRIORITIES.has(priority) ? priority : 'MEDIUM';
}

function buildComplaintPayload({ emailId, subject, sender, category, confidence, entities, summary, timestamp } = {}) {
  return {
    email_id: String(emailId || '').trim(),
    subject: String(subject || '(no subject)'),
    sender: String(sender || 'Unknown sender'),
    category: normalizeCategory(category),
    confidence: Number.isFinite(Number(confidence)) ? Math.max(0, Math.min(100, Number(confidence))) : 0,
    entities: entities || {},
    summary: String(summary || ''),
    timestamp: timestamp || new Date().toISOString()
  };
}

function buildFraudIndicators({ entities = {}, primaryCategory = '', confidence = 0, bodyText = '', subject = '' } = {}) {
  const indicators = [];
  const addIndicator = (key, value = true) => {
    if (!indicators.some((indicator) => indicator.key === key)) {
      indicators.push({ key, value });
    }
  };

  const suspiciousUrlCount = (entities.suspiciousBankUrls || []).length;
  const shortenerCount = (entities.urlShorteners || []).length;
  const punycodeCount = (entities.punycodeDomains || []).length;
  const suspiciousTldCount = (entities.suspiciousTlds || []).length;
  const amountCount = (entities.amounts || []).length;
  const transactionIdCount = (entities.transactionIds || []).length;
  const accountNumberCount = (entities.accountNumbers || []).length;
  const ifscCount = (entities.ifscs || []).length;
  const phoneCount = (entities.phones || []).length;
  const upiCount = (entities.upiHandles || entities.upiIds || []).length;
  const bankCount = (entities.banks || []).length;

  if (suspiciousUrlCount > 0) addIndicator('suspicious_bank_url');
  if (shortenerCount > 0) addIndicator('url_shortener');
  if (punycodeCount > 0) addIndicator('punycode_domain');
  if (suspiciousTldCount > 0) addIndicator('suspicious_tld');
  if (amountCount > 0) addIndicator('amount_present');
  if (transactionIdCount > 0) addIndicator('transaction_id_present');
  if (accountNumberCount > 0) addIndicator('account_number_present');
  if (ifscCount > 0) addIndicator('ifsc_present');
  if (phoneCount > 0) addIndicator('phone_present');
  if (upiCount > 0) addIndicator('upi_present');
  if (bankCount > 0) addIndicator('bank_mentioned');

  const category = normalizeCategory(primaryCategory).toLowerCase();
  const text = `${subject || ''} ${bodyText || ''}`.toLowerCase();

  if (category.includes('phishing') || text.includes('login') || text.includes('verify')) addIndicator('credential_theft_risk');
  if (category.includes('fraud') || category.includes('unauthorized') || text.includes('deducted') || text.includes('debited')) addIndicator('financial_loss_risk');
  if (category.includes('threatening') || text.includes('blackmail') || text.includes('ransom')) addIndicator('coercion_risk');

  const severityScore = [
    suspiciousUrlCount * 20,
    shortenerCount * 12,
    punycodeCount * 15,
    suspiciousTldCount * 10,
    transactionIdCount * 8,
    accountNumberCount * 8,
    ifscCount * 6,
    amountCount * 6,
    phoneCount * 4,
    upiCount * 10,
    bankCount * 3
  ].reduce((sum, value) => sum + value, 0);

  return {
    counts: {
      suspiciousUrlCount,
      shortenerCount,
      punycodeCount,
      suspiciousTldCount,
      amountCount,
      transactionIdCount,
      accountNumberCount,
      ifscCount,
      phoneCount,
      upiCount,
      bankCount
    },
    indicators,
    severityScore: Math.min(100, severityScore),
    confidence: Number.isFinite(Number(confidence)) ? Math.max(0, Math.min(100, Number(confidence))) : 0
  };
}

function buildThreatIntelCorrelations({ intelSignals = [], semanticMatch = null, duplicateClusterKey = null } = {}) {
  const relatedSignals = (intelSignals || []).map((signal) => ({
    signalType: signal.signalType,
    signalValue: signal.signalValue,
    signalHash: signal.signalHash
  }));

  return {
    duplicateClusterKey: duplicateClusterKey || null,
    signalCount: relatedSignals.length,
    relatedSignals,
    semantic: semanticMatch
      ? {
          matchType: semanticMatch.matchType || '',
          matchId: semanticMatch.matchId || null,
          matchLabel: semanticMatch.matchLabel || '',
          matchCategory: semanticMatch.matchCategory || '',
          similarity: semanticMatch.similarity || 0,
          isDuplicate: Boolean(semanticMatch.isDuplicate),
          patternKey: semanticMatch.patternKey || ''
        }
      : null
  };
}

function hashSignal(value = '') {
  return crypto.createHash('sha256').update(String(value || '').trim().toLowerCase()).digest('hex');
}

function normalizeSignalValue(value = '') {
  return String(value || '').trim().toLowerCase();
}

function buildIntelSignals(entities = {}) {
  const signals = [];
  const pushSignal = (signalType, value) => {
    const normalizedValue = normalizeSignalValue(value);
    if (!normalizedValue) {
      return;
    }

    signals.push({
      signalType,
      signalValue: normalizedValue,
      signalHash: hashSignal(`${signalType}:${normalizedValue}`)
    });
  };

  for (const url of entities.suspiciousBankUrls || []) {
    pushSignal('phishing_url', url);
  }

  for (const url of entities.bankUrls || []) {
    pushSignal('url', url);
  }

  for (const upi of entities.upiHandles || entities.upiIds || []) {
    pushSignal('upi', upi);
  }

  for (const phone of entities.phones || []) {
    pushSignal('phone', phone);
  }

  for (const txnId of entities.transactionIds || []) {
    pushSignal('transaction_id', txnId);
  }

  return [...new Map(signals.map((signal) => [`${signal.signalType}:${signal.signalHash}`, signal])).values()];
}

function getPrimaryIntelSignal(signals = []) {
  const priority = ['phishing_url', 'upi', 'phone', 'transaction_id', 'url'];
  const ranked = [...signals].sort((left, right) => priority.indexOf(left.signalType) - priority.indexOf(right.signalType));
  return ranked[0] || null;
}

function calculatePriority({ primaryCategory = '', confidence = 0, bodyText = '', entities = {} } = {}) {
  const category = String(primaryCategory || '').toLowerCase();
  const text = String(bodyText || '').toLowerCase();
  const entityCount = Object.values(entities || {}).reduce((count, values) => count + (Array.isArray(values) ? values.length : 0), 0);

  if (category.includes('threatening') || category.includes('extortion') || text.includes('pay or else') || text.includes('blackmail')) {
    return 'CRITICAL';
  }

  if (text.includes('money deducted') || text.includes('amount debited') || text.includes('unauthorized transaction') || text.includes('fraud') || entityCount >= 2) {
    return 'HIGH';
  }

  if (category.includes('otp') || category.includes('phishing') || category.includes('fraud')) {
    return 'MEDIUM';
  }

  return confidence < 60 ? 'MEDIUM' : 'LOW';
}

function normalizeEmbedding(values = []) {
  return Array.isArray(values)
    ? values.map((value) => Number(value)).filter((value) => Number.isFinite(value))
    : [];
}

function cosineSimilarity(left = [], right = []) {
  const leftVector = normalizeEmbedding(left);
  const rightVector = normalizeEmbedding(right);

  if (!leftVector.length || leftVector.length !== rightVector.length) {
    return 0;
  }

  let dotProduct = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < leftVector.length; index += 1) {
    const leftValue = leftVector[index];
    const rightValue = rightVector[index];
    dotProduct += leftValue * rightValue;
    leftMagnitude += leftValue * leftValue;
    rightMagnitude += rightValue * rightValue;
  }

  if (!leftMagnitude || !rightMagnitude) {
    return 0;
  }

  return dotProduct / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
}

function buildSemanticText(record = {}, entities = {}) {
  const entityParts = [];
  const appendEntityPart = (label, values = []) => {
    const normalizedValues = toTextArray(values);
    if (normalizedValues.length > 0) {
      entityParts.push(`${label}: ${normalizedValues.join(', ')}`);
    }
  };

  appendEntityPart('URLs', entities.urls);
  appendEntityPart('Suspicious URLs', entities.suspiciousBankUrls);
  appendEntityPart('UPI', entities.upiHandles || entities.upiIds);
  appendEntityPart('Phones', entities.phones);
  appendEntityPart('Banks', entities.banks);
  appendEntityPart('Transaction IDs', entities.transactionIds);
  appendEntityPart('Account Numbers', entities.accountNumbers);
  appendEntityPart('IFSCs', entities.ifscs);
  appendEntityPart('IPs', entities.ips);

  const text = [
    record.subject,
    record.sender,
    record.snippet,
    record.bodyText,
    record.ollamaSummary,
    entityParts.join('\n')
  ]
    .filter(Boolean)
    .map((value) => String(value).replace(/\s+/g, ' ').trim())
    .join('\n')
    .trim();

  return text.length > 6000 ? text.slice(0, 6000) : text;
}

function shouldUseSemanticMatching(primaryCategory = '') {
  const category = normalizeCategory(primaryCategory);
  return SEMANTIC_MATCH_CATEGORIES.includes(category);
}

async function seedKnownScamPatterns(db) {
  const { rows: existingRows } = await db.query('SELECT pattern_key, embedding FROM known_scam_patterns');
  const existingByKey = new Map(existingRows.map((row) => [row.pattern_key, row]));

  for (const pattern of DEFAULT_KNOWN_SCAM_PATTERNS) {
    let embedding = normalizeEmbedding(existingByKey.get(pattern.patternKey)?.embedding || []);
    if (!embedding.length) {
      try {
        embedding = normalizeEmbedding(await embedText(pattern.patternText, SEMANTIC_EMBEDDING_MODEL));
      } catch (error) {
        console.warn('Unable to seed semantic pattern embedding:', pattern.patternKey, error && error.message ? error.message : error);
      }
    }

    await db.query(
      `
        INSERT INTO known_scam_patterns (
          pattern_key, label, category, pattern_text, embedding, embedding_model, active, first_seen_at, last_seen_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5::jsonb, $6, TRUE, COALESCE((SELECT first_seen_at FROM known_scam_patterns WHERE pattern_key = $1), NOW()), NOW(), NOW()
        )
        ON CONFLICT (pattern_key) DO UPDATE SET
          label = EXCLUDED.label,
          category = EXCLUDED.category,
          pattern_text = EXCLUDED.pattern_text,
          embedding = COALESCE(EXCLUDED.embedding, known_scam_patterns.embedding),
          embedding_model = EXCLUDED.embedding_model,
          active = TRUE,
          updated_at = NOW()
      `,
      [pattern.patternKey, pattern.label, pattern.category, pattern.patternText, JSON.stringify(embedding), SEMANTIC_EMBEDDING_MODEL]
    );
  }
}

async function findBestSemanticMatch(db, { officerEmail, semanticEmbedding = [], primaryCategory = '' } = {}) {
  const normalizedEmbedding = normalizeEmbedding(semanticEmbedding);
  if (!normalizedEmbedding.length || !shouldUseSemanticMatching(primaryCategory)) {
    return null;
  }

  const [complaintResult, patternResult] = await Promise.all([
    db.query(
      `
        SELECT id, primary_category, subject, sender, semantic_embedding
        FROM complaints
        WHERE officer_email = $1
          AND primary_category = ANY($2::text[])
          AND semantic_embedding IS NOT NULL
        ORDER BY updated_at DESC
        LIMIT $3
      `,
      [officerEmail, SEMANTIC_MATCH_CATEGORIES, SEMANTIC_COMPARISON_LIMIT]
    ),
    db.query(
      `
        SELECT id, pattern_key, label, category, pattern_text, embedding
        FROM known_scam_patterns
        WHERE active = TRUE
          AND embedding IS NOT NULL
      `
    )
  ]);

  const candidates = [];

  for (const row of complaintResult.rows) {
    const similarity = cosineSimilarity(normalizedEmbedding, row.semantic_embedding);
    if (similarity > 0) {
      candidates.push({
        matchType: 'previous_complaint',
        matchId: row.id,
        matchLabel: row.subject || row.primary_category || 'Previous complaint',
        matchCategory: row.primary_category || 'Uncategorized',
        similarity,
        sourceText: row.sender || ''
      });
    }
  }

  for (const row of patternResult.rows) {
    const similarity = cosineSimilarity(normalizedEmbedding, row.embedding);
    if (similarity > 0) {
      candidates.push({
        matchType: 'known_pattern',
        matchId: row.id,
        matchLabel: row.label || row.pattern_key,
        matchCategory: row.category || 'Uncategorized',
        similarity,
        patternKey: row.pattern_key,
        sourceText: row.pattern_text || ''
      });
    }
  }

  if (!candidates.length) {
    return null;
  }

  candidates.sort((left, right) => right.similarity - left.similarity);
  const bestMatch = candidates[0];

  if (bestMatch.similarity < SEMANTIC_MATCH_THRESHOLD) {
    return {
      embedding: normalizedEmbedding,
      embeddingModel: SEMANTIC_EMBEDDING_MODEL,
      matchType: '',
      matchId: null,
      matchLabel: '',
      matchCategory: '',
      similarity: 0,
      isDuplicate: false,
      patternKey: ''
    };
  }

  return {
    embedding: normalizedEmbedding,
    embeddingModel: SEMANTIC_EMBEDDING_MODEL,
    matchType: bestMatch.matchType,
    matchId: bestMatch.matchId,
    matchLabel: bestMatch.matchLabel,
    matchCategory: bestMatch.matchCategory,
    similarity: Math.max(0, Math.min(1, bestMatch.similarity)),
    isDuplicate: bestMatch.similarity >= SEMANTIC_REPEAT_THRESHOLD,
    patternKey: bestMatch.patternKey || ''
  };
}

async function updateSemanticPatternHit(db, { patternKey = '', complaintId = null, subject = '', sender = '', category = '' } = {}) {
  if (!patternKey) {
    return;
  }

  await db.query(
    `
      UPDATE known_scam_patterns
      SET match_count = match_count + 1,
          first_seen_at = COALESCE(first_seen_at, NOW()),
          last_seen_at = NOW(),
          sample_complaint_id = COALESCE(sample_complaint_id, $2),
          sample_subject = COALESCE(sample_subject, $3),
          sample_sender = COALESCE(sample_sender, $4),
          sample_category = COALESCE(sample_category, $5),
          updated_at = NOW()
      WHERE pattern_key = $1
    `,
    [patternKey, complaintId, subject || '', sender || '', category || '']
  );
}

export async function ensureDatabase() {
  const db = getPool();
  if (!db || schemaInitialized) {
    return false;
  }

  await db.query('SELECT 1');
  await db.query(`
    CREATE TABLE IF NOT EXISTS complaints (
      id BIGSERIAL PRIMARY KEY,
      officer_email TEXT NOT NULL,
      gmail_message_id TEXT NOT NULL,
      thread_id TEXT,
      subject TEXT,
      sender TEXT,
      message_date TIMESTAMPTZ,
      snippet TEXT,
      body_text TEXT,
      primary_category TEXT NOT NULL DEFAULT 'Uncategorized',
      secondary_category TEXT,
      confidence INTEGER NOT NULL DEFAULT 0,
      needs_manual_review BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'NEW',
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      entities JSONB NOT NULL DEFAULT '{}'::jsonb,
      complaint_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      matched_categories TEXT[] NOT NULL DEFAULT '{}'::text[],
      ollama_summary TEXT,
      classification_source TEXT,
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      review_notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(officer_email, gmail_message_id)
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS complaint_events (
      id BIGSERIAL PRIMARY KEY,
      complaint_id BIGINT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      officer_email TEXT NOT NULL,
      action TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query('CREATE INDEX IF NOT EXISTS complaints_officer_status_idx ON complaints (officer_email, status)');
  await db.query('CREATE INDEX IF NOT EXISTS complaints_officer_category_idx ON complaints (officer_email, primary_category)');
  await db.query('CREATE INDEX IF NOT EXISTS complaints_updated_at_idx ON complaints (updated_at DESC)');

  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_signals JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_cluster_key TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_signal_type TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_signal_value TEXT`);
  await db.query('ALTER TABLE complaints ADD COLUMN IF NOT EXISTS is_duplicate BOOLEAN NOT NULL DEFAULT FALSE');
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS complaint_payload JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_embedding JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_embedding_model TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_match_type TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_match_id BIGINT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_match_label TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_match_category TEXT`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_similarity NUMERIC`);
  await db.query('ALTER TABLE complaints ADD COLUMN IF NOT EXISTS semantic_is_duplicate BOOLEAN NOT NULL DEFAULT FALSE');
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS fraud_indicators JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await db.query(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS threat_intel_correlations JSONB NOT NULL DEFAULT '{}'::jsonb`);

  await db.query(`
    CREATE TABLE IF NOT EXISTS complaint_intel_clusters (
      id BIGSERIAL PRIMARY KEY,
      officer_email TEXT NOT NULL,
      signal_type TEXT NOT NULL,
      signal_value TEXT NOT NULL,
      signal_hash TEXT NOT NULL,
      complaint_count INTEGER NOT NULL DEFAULT 0,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      sample_complaint_id BIGINT,
      sample_subject TEXT,
      sample_sender TEXT,
      sample_category TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(officer_email, signal_type, signal_hash)
    )
  `);

  await db.query('CREATE INDEX IF NOT EXISTS complaint_intel_clusters_officer_idx ON complaint_intel_clusters (officer_email, complaint_count DESC, last_seen_at DESC)');
  await db.query('CREATE INDEX IF NOT EXISTS complaint_intel_clusters_signal_idx ON complaint_intel_clusters (signal_type, signal_hash)');
  await db.query('CREATE INDEX IF NOT EXISTS complaints_officer_semantic_idx ON complaints (officer_email, semantic_similarity DESC, updated_at DESC)');
  await db.query('CREATE INDEX IF NOT EXISTS complaints_fraud_indicators_gin_idx ON complaints USING GIN (fraud_indicators)');
  await db.query('CREATE INDEX IF NOT EXISTS complaints_threat_intel_gin_idx ON complaints USING GIN (threat_intel_correlations)');

  await db.query(`
    CREATE TABLE IF NOT EXISTS known_scam_patterns (
      id BIGSERIAL PRIMARY KEY,
      pattern_key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      pattern_text TEXT NOT NULL,
      embedding JSONB,
      embedding_model TEXT,
      match_count INTEGER NOT NULL DEFAULT 0,
      first_seen_at TIMESTAMPTZ,
      last_seen_at TIMESTAMPTZ,
      sample_complaint_id BIGINT,
      sample_subject TEXT,
      sample_sender TEXT,
      sample_category TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query('CREATE INDEX IF NOT EXISTS known_scam_patterns_active_idx ON known_scam_patterns (active, category, match_count DESC, last_seen_at DESC)');
  
    await db.query(`
      CREATE TABLE IF NOT EXISTS auth_providers (
        id BIGSERIAL PRIMARY KEY,
        user_id TEXT,
        provider TEXT NOT NULL,
        email TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        access_token TEXT,
        refresh_token TEXT,
        provider_data JSONB NOT NULL DEFAULT '{}'::jsonb,
        last_sync TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(provider, email)
      )
    `);

  await seedKnownScamPatterns(db);

  schemaInitialized = true;
  return true;
}

export async function pingDatabase() {
  const db = getPool();
  if (!db) {
    return false;
  }

  const result = await db.query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}

export async function upsertComplaintRecord(record = {}) {
  const db = getPool();
  if (!db) {
    return null;
  }

  await ensureDatabase();

  const entities = record.entities || extractEntities([record.subject, record.sender, record.snippet, record.bodyText, record.ollamaSummary].filter(Boolean).join('\n'));
  const intelSignals = buildIntelSignals(entities);
  const primaryIntelSignal = getPrimaryIntelSignal(intelSignals);
  const primaryCategory = normalizeCategory(record.primaryCategory);
  const secondaryCategory = record.secondaryCategory ? normalizeCategory(record.secondaryCategory) : '';
  const matchedCategories = toTextArray(record.matchedCategories).map((category) => normalizeCategory(category)).filter((category) => category !== 'Uncategorized');
  const confidence = Number.isFinite(Number(record.confidence)) ? Math.max(0, Math.min(100, Number(record.confidence))) : 0;
  const priority = normalizePriority(record.priority || calculatePriority({ primaryCategory, confidence, bodyText: record.bodyText, entities }));
  const status = normalizeStatus(record.status || (record.needsManualReview || confidence < 60 ? 'UNDER_REVIEW' : 'NEW'));
  const duplicateClusterKey = primaryIntelSignal ? `${primaryIntelSignal.signalType}:${primaryIntelSignal.signalValue}` : null;
  const semanticText = buildSemanticText(record, entities);
  const semanticEmbedding = shouldUseSemanticMatching(primaryCategory) && semanticText ? await (async () => {
    try {
      return normalizeEmbedding(await embedText(semanticText, SEMANTIC_EMBEDDING_MODEL));
    } catch (error) {
      console.warn('Unable to generate semantic complaint embedding:', error && error.message ? error.message : error);
      return [];
    }
  })() : [];
  const semanticMatch = semanticEmbedding.length
    ? await findBestSemanticMatch(db, {
      officerEmail: record.officerEmail,
      semanticEmbedding,
      primaryCategory
    })
    : null;
  const fraudIndicators = buildFraudIndicators({
    entities,
    primaryCategory,
    confidence,
    bodyText: record.bodyText || '',
    subject: record.subject || ''
  });
  const threatIntelCorrelations = buildThreatIntelCorrelations({
    intelSignals,
    semanticMatch,
    duplicateClusterKey
  });
  const complaintPayload = buildComplaintPayload({
    emailId: record.gmailMessageId,
    subject: record.subject,
    sender: record.sender,
    category: primaryCategory,
    confidence,
    entities,
    summary: record.ollamaSummary || '',
    timestamp: record.messageDate || new Date().toISOString()
  });

  if (semanticMatch) {
    complaintPayload.semantic = {
      embeddingModel: semanticMatch.embeddingModel,
      matchType: semanticMatch.matchType,
      matchId: semanticMatch.matchId,
      matchLabel: semanticMatch.matchLabel,
      matchCategory: semanticMatch.matchCategory,
      similarity: semanticMatch.similarity,
      isDuplicate: semanticMatch.isDuplicate,
      patternKey: semanticMatch.patternKey || ''
    };
  }

  complaintPayload.fraudIndicators = fraudIndicators;
  complaintPayload.threatIntelCorrelations = threatIntelCorrelations;

  const params = [
    record.officerEmail,
    record.gmailMessageId,
    record.threadId || null,
    record.subject || '(no subject)',
    record.sender || 'Unknown sender',
    record.messageDate || null,
    record.snippet || '',
    record.bodyText || '',
    primaryCategory,
    secondaryCategory === 'Uncategorized' ? '' : secondaryCategory,
    confidence,
    Boolean(record.needsManualReview),
    status,
    priority,
    JSON.stringify(entities),
    JSON.stringify(complaintPayload),
    matchedCategories,
    record.ollamaSummary || '',
    record.classificationSource || null,
    JSON.stringify(semanticEmbedding),
    semanticMatch?.embeddingModel || null,
    semanticMatch?.matchType || null,
    semanticMatch?.matchId || null,
    semanticMatch?.matchLabel || null,
    semanticMatch?.matchCategory || null,
    semanticMatch?.similarity ?? null,
    Boolean(semanticMatch?.isDuplicate),
    JSON.stringify(fraudIndicators),
    JSON.stringify(threatIntelCorrelations),
    JSON.stringify(intelSignals),
    duplicateClusterKey,
    primaryIntelSignal?.signalType || null,
    primaryIntelSignal?.signalValue || null,
    Boolean(duplicateClusterKey)
  ];

  const { rows } = await db.query(
    `
      INSERT INTO complaints (
        officer_email, gmail_message_id, thread_id, subject, sender, message_date, snippet, body_text,
        primary_category, secondary_category, confidence, needs_manual_review, status, priority,
        entities, complaint_payload, matched_categories, ollama_summary, classification_source,
        semantic_embedding, semantic_embedding_model, semantic_match_type, semantic_match_id, semantic_match_label,
        semantic_match_category, semantic_similarity, semantic_is_duplicate,
        duplicate_signals, duplicate_cluster_key, duplicate_signal_type, duplicate_signal_value, is_duplicate,
        updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14,
        $15::jsonb, $16::jsonb, $17::text[], $18, $19,
        $20::jsonb, $21, $22, $23, $24,
        $25, $26, $27, $28, $29,
        $30::jsonb, $31, $32, $33, $34,
        NOW()
      )
      ON CONFLICT (officer_email, gmail_message_id) DO UPDATE SET
        thread_id = COALESCE(EXCLUDED.thread_id, complaints.thread_id),
        subject = EXCLUDED.subject,
        sender = EXCLUDED.sender,
        message_date = COALESCE(EXCLUDED.message_date, complaints.message_date),
        snippet = EXCLUDED.snippet,
        body_text = CASE WHEN EXCLUDED.body_text <> '' THEN EXCLUDED.body_text ELSE complaints.body_text END,
        primary_category = EXCLUDED.primary_category,
        secondary_category = EXCLUDED.secondary_category,
        confidence = EXCLUDED.confidence,
        needs_manual_review = EXCLUDED.needs_manual_review,
        status = CASE
          WHEN complaints.status = 'NEW' AND EXCLUDED.status <> 'NEW' THEN EXCLUDED.status
          ELSE complaints.status
        END,
        priority = EXCLUDED.priority,
        entities = EXCLUDED.entities,
        complaint_payload = EXCLUDED.complaint_payload,
        matched_categories = EXCLUDED.matched_categories,
        ollama_summary = EXCLUDED.ollama_summary,
        classification_source = EXCLUDED.classification_source,
        semantic_embedding = EXCLUDED.semantic_embedding,
        semantic_embedding_model = EXCLUDED.semantic_embedding_model,
        semantic_match_type = EXCLUDED.semantic_match_type,
        semantic_match_id = EXCLUDED.semantic_match_id,
        semantic_match_label = EXCLUDED.semantic_match_label,
        semantic_match_category = EXCLUDED.semantic_match_category,
        semantic_similarity = EXCLUDED.semantic_similarity,
        semantic_is_duplicate = EXCLUDED.semantic_is_duplicate,
        fraud_indicators = EXCLUDED.fraud_indicators,
        threat_intel_correlations = EXCLUDED.threat_intel_correlations,
        duplicate_signals = EXCLUDED.duplicate_signals,
        duplicate_cluster_key = EXCLUDED.duplicate_cluster_key,
        duplicate_signal_type = EXCLUDED.duplicate_signal_type,
        duplicate_signal_value = EXCLUDED.duplicate_signal_value,
        is_duplicate = EXCLUDED.is_duplicate,
        updated_at = NOW()
      RETURNING *
    `,
    params
  );

  if (duplicateClusterKey) {
    for (const signal of intelSignals) {
      await db.query(
        `
          INSERT INTO complaint_intel_clusters (
            officer_email, signal_type, signal_value, signal_hash, complaint_count, first_seen_at, last_seen_at,
            sample_complaint_id, sample_subject, sample_sender, sample_category, updated_at
          ) VALUES (
            $1, $2, $3, $4, 1, NOW(), NOW(), $5, $6, $7, $8, NOW()
          )
          ON CONFLICT (officer_email, signal_type, signal_hash) DO UPDATE SET
            complaint_count = complaint_intel_clusters.complaint_count + 1,
            last_seen_at = NOW(),
            sample_complaint_id = COALESCE(complaint_intel_clusters.sample_complaint_id, EXCLUDED.sample_complaint_id),
            sample_subject = COALESCE(complaint_intel_clusters.sample_subject, EXCLUDED.sample_subject),
            sample_sender = COALESCE(complaint_intel_clusters.sample_sender, EXCLUDED.sample_sender),
            sample_category = COALESCE(complaint_intel_clusters.sample_category, EXCLUDED.sample_category),
            updated_at = NOW()
        `,
        [
          record.officerEmail,
          signal.signalType,
          signal.signalValue,
          signal.signalHash,
          rows[0]?.id || null,
          record.subject || '(no subject)',
          record.sender || 'Unknown sender',
          primaryCategory
        ]
      );
    }
  }

  if (semanticMatch?.matchType === 'known_pattern' && semanticMatch?.patternKey) {
    await updateSemanticPatternHit(db, {
      patternKey: semanticMatch.patternKey,
      complaintId: rows[0]?.id || null,
      subject: record.subject || '(no subject)',
      sender: record.sender || 'Unknown sender',
      category: primaryCategory
    });
  }

  return rows[0] || null;
}

export async function listComplaints({ officerEmail, status, category, searchTerm, limit = 100 } = {}) {
  const db = getPool();
  if (!db) {
    return [];
  }

  await ensureDatabase();
  const conditions = ['officer_email = $1'];
  const params = [officerEmail];

  if (status) {
    params.push(normalizeStatus(status));
    conditions.push(`status = $${params.length}`);
  }

  if (category) {
    params.push(normalizeCategory(category));
    conditions.push(`primary_category = $${params.length}`);
  }

  if (searchTerm) {
    params.push(`%${String(searchTerm).trim()}%`);
    conditions.push(`(subject ILIKE $${params.length} OR sender ILIKE $${params.length} OR snippet ILIKE $${params.length} OR body_text ILIKE $${params.length})`);
  }

  params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));

  const { rows } = await db.query(
    `
      SELECT *
      FROM complaints
      WHERE ${conditions.join(' AND ')}
      ORDER BY updated_at DESC
      LIMIT $${params.length}
    `,
    params
  );

  return rows;
}

export async function updateComplaintStatus({ officerEmail, complaintId, status, reviewNotes, reviewedBy } = {}) {
  const db = getPool();
  if (!db) {
    return null;
  }

  await ensureDatabase();
  const normalizedStatus = normalizeStatus(status);
  const params = [officerEmail, complaintId, normalizedStatus, reviewNotes || '', reviewedBy || officerEmail || 'analyst'];

  const { rows } = await db.query(
    `
      UPDATE complaints
      SET status = $3,
          review_notes = NULLIF($4, ''),
          reviewed_by = $5,
          reviewed_at = NOW(),
          updated_at = NOW()
      WHERE officer_email = $1 AND id = $2
      RETURNING *
    `,
    params
  );

  return rows[0] || null;
}

export async function getComplaintStats({ officerEmail } = {}) {
  const db = getPool();
  if (!db) {
    return { total: 0, statusCounts: [], categoryCounts: [] };
  }

  await ensureDatabase();
  const [statusCounts, categoryCounts, totalResult] = await Promise.all([
    db.query('SELECT status, COUNT(*)::int AS count FROM complaints WHERE officer_email = $1 GROUP BY status ORDER BY status', [officerEmail]),
    db.query('SELECT primary_category AS category, COUNT(*)::int AS count FROM complaints WHERE officer_email = $1 GROUP BY primary_category ORDER BY count DESC, category', [officerEmail]),
    db.query('SELECT COUNT(*)::int AS count FROM complaints WHERE officer_email = $1', [officerEmail])
  ]);

  return {
    total: totalResult.rows[0]?.count || 0,
    statusCounts: statusCounts.rows,
    categoryCounts: categoryCounts.rows
  };
}

export async function getFraudDashboardAnalytics({ officerEmail, days = 14, limit = 8 } = {}) {
  const db = getPool();
  if (!db) {
    return {
      windowDays: Math.min(Math.max(Number(days) || 14, 1), 90),
      total: 0,
      avgConfidence: 0,
      duplicateCount: 0,
      manualReviewCount: 0,
      escalatedCount: 0,
      statusCounts: [],
      categoryCounts: [],
      dailyTrends: [],
      topFraudIndicators: [],
      topSemanticMatches: [],
      topIntelClusters: [],
      recentHighRisk: []
    };
  }

  await ensureDatabase();

  const safeDays = Math.min(Math.max(Number(days) || 14, 1), 90);
  const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 20);

  const [summaryResult, statusResult, categoryResult, dailyResult, indicatorResult, semanticResult, intelResult, highRiskResult] = await Promise.all([
    db.query(
      `
        SELECT
          COUNT(*)::int AS total,
          ROUND(COALESCE(AVG(confidence), 0)::numeric, 1) AS avg_confidence,
          SUM(CASE WHEN is_duplicate THEN 1 ELSE 0 END)::int AS duplicate_count,
          SUM(CASE WHEN status = 'UNDER_REVIEW' THEN 1 ELSE 0 END)::int AS manual_review_count,
          SUM(CASE WHEN status = 'ESCALATED' THEN 1 ELSE 0 END)::int AS escalated_count
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
      `,
      [officerEmail, safeDays]
    ),
    db.query(
      `
        SELECT status, COUNT(*)::int AS count
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
        GROUP BY status
        ORDER BY count DESC, status
      `,
      [officerEmail, safeDays]
    ),
    db.query(
      `
        SELECT primary_category AS category, COUNT(*)::int AS count
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
        GROUP BY primary_category
        ORDER BY count DESC, category
      `,
      [officerEmail, safeDays]
    ),
    db.query(
      `
        SELECT
          TO_CHAR(COALESCE(message_date, created_at)::date, 'YYYY-MM-DD') AS day,
          COUNT(*)::int AS count
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      [officerEmail, safeDays]
    ),
    db.query(
      `
        SELECT
          indicator ->> 'key' AS indicator,
          COUNT(*)::int AS count
        FROM complaints c
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.fraud_indicators -> 'indicators', '[]'::jsonb)) AS indicator
        WHERE c.officer_email = $1
          AND COALESCE(c.message_date, c.created_at) >= NOW() - ($2 * INTERVAL '1 day')
        GROUP BY 1
        ORDER BY count DESC, indicator
        LIMIT $3
      `,
      [officerEmail, safeDays, safeLimit]
    ),
    db.query(
      `
        SELECT
          COALESCE(NULLIF(semantic_match_label, ''), NULLIF(semantic_match_category, ''), 'Unmatched') AS label,
          COALESCE(NULLIF(semantic_match_category, ''), 'Uncategorized') AS category,
          COUNT(*)::int AS count,
          ROUND(COALESCE(AVG(COALESCE(semantic_similarity, 0)), 0)::numeric, 3) AS avg_similarity,
          SUM(CASE WHEN semantic_is_duplicate THEN 1 ELSE 0 END)::int AS duplicate_count
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
          AND COALESCE(NULLIF(semantic_match_label, ''), NULLIF(semantic_match_category, '')) IS NOT NULL
        GROUP BY 1, 2
        ORDER BY count DESC, label
        LIMIT $3
      `,
      [officerEmail, safeDays, safeLimit]
    ),
    db.query(
      `
        SELECT
          signal_type,
          signal_value,
          complaint_count,
          first_seen_at,
          last_seen_at,
          sample_subject,
          sample_sender,
          sample_category
        FROM complaint_intel_clusters
        WHERE officer_email = $1
        ORDER BY complaint_count DESC, last_seen_at DESC
        LIMIT $2
      `,
      [officerEmail, safeLimit]
    ),
    db.query(
      `
        SELECT
          id,
          subject,
          sender,
          primary_category,
          confidence,
          status,
          semantic_match_label,
          semantic_match_category,
          semantic_similarity,
          fraud_indicators ->> 'severityScore' AS severity_score,
          updated_at
        FROM complaints
        WHERE officer_email = $1
          AND COALESCE(message_date, created_at) >= NOW() - ($2 * INTERVAL '1 day')
        ORDER BY confidence DESC, updated_at DESC
        LIMIT $3
      `,
      [officerEmail, safeDays, safeLimit]
    )
  ]);

  return {
    windowDays: safeDays,
    total: summaryResult.rows[0]?.total || 0,
    avgConfidence: Number(summaryResult.rows[0]?.avg_confidence || 0),
    duplicateCount: summaryResult.rows[0]?.duplicate_count || 0,
    manualReviewCount: summaryResult.rows[0]?.manual_review_count || 0,
    escalatedCount: summaryResult.rows[0]?.escalated_count || 0,
    statusCounts: statusResult.rows,
    categoryCounts: categoryResult.rows,
    dailyTrends: dailyResult.rows,
    topFraudIndicators: indicatorResult.rows,
    topSemanticMatches: semanticResult.rows,
    topIntelClusters: intelResult.rows,
    recentHighRisk: highRiskResult.rows
  };
}

export async function listComplaintIntelligence({ officerEmail, limit = 50 } = {}) {
  const db = getPool();
  if (!db) {
    return [];
  }

  await ensureDatabase();
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const { rows } = await db.query(
    `
      SELECT *
      FROM complaint_intel_clusters
      WHERE officer_email = $1
      ORDER BY complaint_count DESC, last_seen_at DESC
      LIMIT $2
    `,
    [officerEmail, safeLimit]
  );

  return rows;
}

export default {
  ensureDatabase,
  upsertComplaintRecord,
  listComplaints,
  updateComplaintStatus,
  getComplaintStats,
  getFraudDashboardAnalytics,
  listComplaintIntelligence
};

export async function upsertAuthProvider({ userId = null, provider = '', email = '', accessToken = null, refreshToken = null, providerType = '', providerData = {}, lastSync = null } = {}) {
  const db = getPool();
  if (!db) return null;

  await ensureDatabase();

  const params = [userId, provider, email, providerType, accessToken, refreshToken, JSON.stringify(providerData), lastSync];

  const { rows } = await db.query(
    `
      INSERT INTO auth_providers (
        user_id, provider, email, provider_type, access_token, refresh_token, provider_data, last_sync, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7::jsonb, $8, NOW()
      )
      ON CONFLICT (provider, email) DO UPDATE SET
        user_id = COALESCE(EXCLUDED.user_id, auth_providers.user_id),
        provider_type = EXCLUDED.provider_type,
        access_token = COALESCE(EXCLUDED.access_token, auth_providers.access_token),
        refresh_token = COALESCE(EXCLUDED.refresh_token, auth_providers.refresh_token),
        provider_data = EXCLUDED.provider_data,
        last_sync = COALESCE(EXCLUDED.last_sync, auth_providers.last_sync),
        updated_at = NOW()
      RETURNING *
    `,
    params
  );

  return rows[0] || null;
}

export async function findAuthProvider({ provider = '', email = '' } = {}) {
  const db = getPool();
  if (!db) return null;
  await ensureDatabase();
  const { rows } = await db.query('SELECT * FROM auth_providers WHERE provider = $1 AND email = $2 LIMIT 1', [provider, email]);
  return rows[0] || null;
}
