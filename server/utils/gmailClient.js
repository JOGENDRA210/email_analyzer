import sanitizeHtml from 'sanitize-html';
import { collectKeywordHits, getRankedCategoryScores, normalizeCategory } from './keywords.js';
import { detectNonComplaintEmail, enqueueClassification, weightedHybridClassification } from './classificationWorker.js';
import { upsertComplaintRecord } from './postgres.js';
import { connection as redisConnection } from '../queues/classificationQueue.js';
import { createOAuthGmailClient } from './googleOAuthClient.js';
import { PROMPT_VERSION } from './ollamaPrompt.js';
import { loadDemoEmailById, loadDemoInboxEmails } from './demoInbox.js';

function decodeBase64Url(data = '') {
  if (!data) {
    return '';
  }

  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function findBodyPart(payload) {
  if (!payload) {
    return null;
  }

  if (payload.body?.data) {
    return payload;
  }

  const parts = payload.parts || [];
  for (const part of parts) {
    const found = findBodyPart(part);
    if (found) {
      return found;
    }
  }

  return null;
}

function isAttachmentMimePart(part = {}) {
  const disposition = String(part.headers?.find((header) => header.name?.toLowerCase() === 'content-disposition')?.value || '').toLowerCase();
  const contentType = String(part.mimeType || '').toLowerCase();
  const filename = String(part.filename || '').trim();

  return Boolean(filename) || disposition.includes('attachment') || contentType.startsWith('application/') || contentType.startsWith('image/') || contentType.startsWith('audio/') || contentType.startsWith('video/') || contentType === 'application/pdf';
}

function findTextBodyPart(payload) {
  if (!payload) {
    return null;
  }

  if (payload.body?.data && (payload.mimeType === 'text/plain' || payload.mimeType === 'text/html')) {
    return payload;
  }

  const parts = payload.parts || [];
  for (const part of parts) {
    if (isAttachmentMimePart(part)) {
      continue;
    }

    const found = findTextBodyPart(part);
    if (found) {
      return found;
    }
  }

  return null;
}

function extractHeaders(headers = []) {
  return headers.reduce((accumulator, header) => {
    accumulator[header.name.toLowerCase()] = header.value;
    return accumulator;
  }, {});
}

function getInboxCache(session) {
  if (!session.gmailInboxCache) {
    session.gmailInboxCache = {
      emails: [],
      nextPageToken: null,
      historyId: null,
      syncedAt: null
    };
  }

  return session.gmailInboxCache;
}

async function buildGmailService(session) {
  if (session?.googleOAuth?.tokens) {
    return createOAuthGmailClient(session.googleOAuth.tokens);
  }

  return null;
}

function normalizeMatchedKeywords(matchedKeywords = []) {
  return [
    ...new Set(
      (Array.isArray(matchedKeywords) ? matchedKeywords : [])
        .map((item) => (typeof item === 'string' ? item : item?.keyword))
        .map((item) => String(item || '').trim())
        .filter(Boolean)
    )
  ];
}

function normalizeCategoryList(categories = []) {
  return [
    ...new Set(
      (Array.isArray(categories) ? categories : [])
        .map((category) => normalizeCategory(category))
        .filter((category) => category !== 'Uncategorized')
    )
  ];
}

function toFinalEmailObject(email = {}) {
  const body = email.body ?? email.bodyText ?? email.snippet ?? '';
  const sender = email.sender ?? email.from ?? 'Unknown sender';
  const category = normalizeCategory(email.category || email.primaryCategory || email.matchedCategories?.[0]);
  const secondaryCategory = email.secondaryCategory ? normalizeCategory(email.secondaryCategory) : '';
  const confidenceRaw = email.confidence ?? email.classificationConfidence ?? 0;
  const confidence = Number.isFinite(Number(confidenceRaw)) ? Math.max(0, Math.min(100, Number(confidenceRaw))) : 0;
  const summary = email.summary ?? email.ollamaSummary ?? '';
  const matchedKeywords = normalizeMatchedKeywords(email.matchedKeywords);
  const matchedCategories = normalizeCategoryList([category, secondaryCategory, ...(email.matchedCategories || [])]);

  return {
    id: email.id,
    subject: email.subject || '(no subject)',
    body,
    sender,
    category,
    secondaryCategory: secondaryCategory === 'Uncategorized' ? '' : secondaryCategory,
    confidence,
    summary,
    matchedKeywords,
    threadId: email.threadId,
    from: sender,
    date: email.date,
    snippet: email.snippet ?? body,
    bodyHtml: email.bodyHtml || '',
    bodyText: body,
    matchedCategories,
    primaryCategory: category,
    classificationConfidence: confidence,
    needsManualReview: Boolean(email.needsManualReview),
    ollamaSummary: summary,
    classificationPending: Boolean(email.classificationPending)
  };
}

function mapListEmail(message) {
  const headers = extractHeaders(message.payload?.headers || []);
  const subject = headers.subject || '(no subject)';
  const from = headers.from || 'Unknown sender';
  const date = headers.date || message.internalDate || new Date().toISOString();
  const snippet = message.snippet || '';
  const bodyText = snippet;

  const scoreCandidates = getRankedCategoryScores(`${subject} ${snippet} ${bodyText}`, 3);
  const keywordHits = collectKeywordHits({ subject, snippet, bodyText });
  const matchedKeywords = keywordHits.map((hit) => hit.keyword);
  const matchedCategories = normalizeCategoryList([...(scoreCandidates || []).map((item) => item.category), ...keywordHits.map((hit) => hit.category)]);

  return toFinalEmailObject({
    id: message.id,
    threadId: message.threadId,
    subject,
    from,
    date,
    snippet,
    bodyText,
    matchedKeywords,
    matchedCategories,
    primaryCategory: matchedCategories[0] || 'Uncategorized'
  });
}

async function fetchMessageMetadata(gmail, messageId) {
  const response = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'metadata',
    metadataHeaders: ['Subject', 'From', 'Date']
  });

  return mapListEmail(response.data);
}

async function fetchInboxPage(session, gmail, { limit, pageToken } = {}) {
  const requestedLimit = Math.min(Number(limit) || 50, 50);
  const results = [];
  let nextPage = pageToken || null;

  while (results.length < requestedLimit) {
    const pageSize = Math.min(25, requestedLimit - results.length);
    const response = await gmail.users.messages.list({
      userId: 'me',
      labelIds: ['INBOX'],
      maxResults: pageSize,
      pageToken: nextPage || undefined
    });

    const messages = response.data.messages || [];
    if (messages.length === 0) {
      nextPage = response.data.nextPageToken || null;
      break;
    }

    const detailedMessages = [];
    for (const message of messages) {
      // Use metadata fetch for fast listing, and always enqueue background classification.
      const meta = await fetchMessageMetadata(gmail, message.id);
      // mark as pending and enqueue a background job to fetch full body and classify
      meta.classificationPending = true;
      try {
        enqueueClassification({ session, gmail, messageId: message.id });
      } catch (e) {
        console.warn('Failed to enqueue classification for', message.id, e && e.message ? e.message : e);
      }

      // try to attach any existing classification result from Redis
      try {
        const key = `classification:${meta.id}`;
        const stored = await redisConnection.get(key);
        if (stored) {
          const parsed = JSON.parse(stored);
          const cacheVersionMatches = parsed.classificationVersion === PROMPT_VERSION;

          if (!cacheVersionMatches) {
            try {
              await redisConnection.del(key);
            } catch (cacheError) {
              // Ignore cache cleanup failures; stale entries will simply be bypassed.
            }
          }

          if (cacheVersionMatches) {
            meta.matchedCategories = normalizeCategoryList(Array.isArray(parsed.categories) ? parsed.categories : meta.matchedCategories);
            meta.primaryCategory = normalizeCategory(parsed.category || parsed.primaryCategory || meta.matchedCategories[0] || meta.primaryCategory);
            meta.category = meta.primaryCategory;
            meta.secondaryCategory = parsed.secondaryCategory ? normalizeCategory(parsed.secondaryCategory) : meta.secondaryCategory || '';
            meta.classificationConfidence = Number.isFinite(Number(parsed.confidence)) ? Number(parsed.confidence) : meta.classificationConfidence;
            meta.confidence = meta.classificationConfidence;
            meta.needsManualReview = Boolean(parsed.needsManualReview);
            meta.ollamaSummary = parsed.summary || meta.ollamaSummary || '';
            meta.summary = meta.ollamaSummary;
            meta.matchedKeywords = normalizeMatchedKeywords([...(meta.matchedKeywords || []), ...(parsed.matchedKeywords || [])]);
            meta.classificationPending = false;

            if (session?.officer?.email && meta.primaryCategory !== 'NON_COMPLAINT') {
              await upsertComplaintRecord({
                officerEmail: session.officer.email,
                gmailMessageId: meta.id,
                threadId: meta.threadId,
                subject: meta.subject,
                sender: meta.from,
                messageDate: meta.date,
                snippet: meta.snippet,
                bodyText: '',
                primaryCategory: meta.primaryCategory,
                secondaryCategory: meta.secondaryCategory,
                confidence: meta.classificationConfidence,
                needsManualReview: meta.needsManualReview,
                matchedCategories: meta.matchedCategories,
                ollamaSummary: meta.ollamaSummary,
                classificationSource: 'redis-cache',
                status: meta.needsManualReview ? 'UNDER_REVIEW' : 'NEW'
              });
            }
          }
        }
      } catch (e) {
        // ignore redis errors
      }

      detailedMessages.push(meta);
    }

    results.push(...detailedMessages);
    nextPage = response.data.nextPageToken || null;

    if (!nextPage) {
      break;
    }
  }

  return {
    emails: results.slice(0, requestedLimit),
    nextPageToken: nextPage
  };
}

async function getMailboxHistoryId(gmail) {
  const profile = await gmail.users.getProfile({
    userId: 'me'
  });

  return profile.data.historyId ? String(profile.data.historyId) : null;
}

function mergeEmails(currentEmails, incomingEmails, { prepend = false } = {}) {
  const combined = prepend ? [...incomingEmails, ...currentEmails] : [...currentEmails, ...incomingEmails];
  const seenIds = new Set();

  return combined.filter((email) => {
    if (seenIds.has(email.id)) {
      return false;
    }

    seenIds.add(email.id);
    return true;
  });
}

async function syncInboxDelta(session, gmail) {
  const cache = getInboxCache(session);

  if (!cache.historyId || cache.emails.length === 0) {
    return cache;
  }

  let pageToken = null;
  const addedMessageIds = new Set();

  try {
    do {
      const response = await gmail.users.history.list({
        userId: 'me',
        startHistoryId: cache.historyId,
        labelId: 'INBOX',
        pageToken: pageToken || undefined
      });

      for (const historyItem of response.data.history || []) {
        for (const added of historyItem.messagesAdded || []) {
          if (added.message?.id) {
            addedMessageIds.add(added.message.id);
          }
        }
      }

      pageToken = response.data.nextPageToken || null;
      cache.historyId = response.data.historyId ? String(response.data.historyId) : cache.historyId;
    } while (pageToken);
  } catch (error) {
    if (error.response?.status === 404 || error.code === 404) {
      cache.emails = [];
      cache.nextPageToken = null;
      cache.historyId = null;
      cache.syncedAt = null;
      return cache;
    }

    throw error;
  }

  if (addedMessageIds.size > 0) {
    const newEmails = [];
    for (const messageId of addedMessageIds) {
      newEmails.push(await fetchMessageMetadata(gmail, messageId));
    }

    cache.emails = mergeEmails(cache.emails, newEmails, { prepend: true });
  }

  if (!cache.historyId) {
    cache.historyId = await getMailboxHistoryId(gmail);
  }

  cache.syncedAt = new Date().toISOString();
  return cache;
}

export async function createGmailService(session) {
  return buildGmailService(session);
}

export async function listInboxMessages(session, { limit = 200, pageToken, category, searchTerm } = {}) {
  const gmail = await createGmailService(session);
  const requestedLimit = Math.min(Number(limit) || 50, 50);
  const cache = getInboxCache(session);

  if (!gmail) {
    const mailboxKey = session?.loginEmail || session?.officer?.email || '';
    const emails = await loadDemoInboxEmails(mailboxKey);
    const warning = emails.length === 0 ? 'No inbox data is available for this account yet. Sign in with Google and grant Gmail access to load your inbox.' : '';
    const filteredEmails = emails.filter((email) => {
      const activeCategory = category ? normalizeCategory(category).toLowerCase() : '';
      const query = String(searchTerm || '').trim().toLowerCase();
      const emailCategories = [email.category, email.primaryCategory, ...(email.matchedCategories || [])]
        .map((item) => String(item || '').trim().toLowerCase())
        .filter(Boolean);
      const categoryMatch = !activeCategory || emailCategories.includes(activeCategory);
      const searchTarget = `${email.subject || ''} ${email.sender || email.from || ''} ${email.snippet || ''} ${email.body || email.bodyText || ''}`.toLowerCase();
      const searchMatch = !query || searchTarget.includes(query);
      return categoryMatch && searchMatch;
    });

    const offset = Number.parseInt(String(pageToken || '0'), 10);
    const safeOffset = Number.isFinite(offset) && offset > 0 ? offset : 0;
    const page = filteredEmails.slice(safeOffset, safeOffset + requestedLimit);
    const nextOffset = safeOffset + page.length;

    return {
      emails: page.map((email) => toFinalEmailObject(email)),
      nextPageToken: nextOffset < filteredEmails.length ? String(nextOffset) : null,
      source: 'demo',
      warning
    };
  }

  if (pageToken) {
    const page = await fetchInboxPage(session, gmail, { limit: requestedLimit, pageToken });
    cache.emails = mergeEmails(cache.emails, page.emails);
    cache.nextPageToken = page.nextPageToken;
    cache.syncedAt = new Date().toISOString();

    if (!cache.historyId) {
      cache.historyId = await getMailboxHistoryId(gmail);
    }

    return {
      ...page,
      emails: page.emails.map((email) => toFinalEmailObject(email))
    };
  }

  if (cache.emails.length === 0) {
    const page = await fetchInboxPage(session, gmail, { limit: requestedLimit });
    cache.emails = page.emails;
    cache.nextPageToken = page.nextPageToken;
    cache.historyId = await getMailboxHistoryId(gmail);
    cache.syncedAt = new Date().toISOString();

    return {
      ...page,
      emails: page.emails.map((email) => toFinalEmailObject(email))
    };
  }

  await syncInboxDelta(session, gmail);

  return {
    emails: cache.emails.slice(0, requestedLimit).map((email) => toFinalEmailObject(email)),
    nextPageToken: cache.nextPageToken
  };
}

export async function getFullEmail(session, messageId) {
  const gmail = await createGmailService(session);
  if (!gmail) {
    const mailboxKey = session?.loginEmail || session?.officer?.email || '';
    const demoEmail = await loadDemoEmailById(messageId, mailboxKey);
    if (!demoEmail) {
      throw Object.assign(new Error('Email not found'), { statusCode: 404 });
    }

    return toFinalEmailObject({
      ...demoEmail,
      bodyHtml: '',
      bodyText: demoEmail.bodyText || demoEmail.snippet || '',
      matchedKeywords: demoEmail.matchedKeywords || [],
      matchedCategories: demoEmail.matchedCategories || [],
      primaryCategory: demoEmail.primaryCategory || 'Uncategorized',
      secondaryCategory: demoEmail.secondaryCategory || '',
      classificationConfidence: demoEmail.classificationConfidence || 0,
      needsManualReview: Boolean(demoEmail.needsManualReview),
      ollamaSummary: demoEmail.ollamaSummary || ''
    });
  }

  const response = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'full'
  });

  const message = response.data;
  const headers = extractHeaders(message.payload?.headers || []);
  const bodyPart = findTextBodyPart(message.payload);
  const rawHtml = bodyPart?.mimeType === 'text/html' ? decodeBase64Url(bodyPart.body?.data) : '';
  const rawText = bodyPart?.mimeType === 'text/plain' ? decodeBase64Url(bodyPart.body?.data) : '';
  const sanitizedHtml = rawHtml ? sanitizeHtml(rawHtml, { allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img']) }) : '';
  const bodyText = rawText || (sanitizedHtml ? sanitizedHtml.replace(/<[^>]*>/g, ' ') : '');
  const scoringText = `${headers.subject || '(no subject)'}\n\n${message.snippet || ''}\n\n${bodyText}`;
  const scoreCandidates = getRankedCategoryScores(scoringText, 3);
  const keywordHits = collectKeywordHits({ subject: headers.subject || '(no subject)', snippet: message.snippet || '', bodyText });
  let matchedKeywords = keywordHits.map((hit) => hit.keyword);
  let matchedCategories = normalizeCategoryList([...(scoreCandidates || []).map((item) => item.category), ...keywordHits.map((hit) => hit.category)]);
  let primaryCategory = matchedCategories[0] || 'Uncategorized';
  let classificationConfidence = 0;
  let needsManualReview = false;
  let secondaryCategory = '';
  let ollamaSummary = '';

  // Optionally classify full body using Weighted Hybrid Classification
  if (process.env.USE_OLLAMA_FILTERING === 'true') {
    try {
      const ollamaRes = await weightedHybridClassification({
        subject: headers.subject || '(no subject)',
        snippet: message.snippet || '',
        bodyText,
        bodyHtml: sanitizedHtml,
        messageId
      });
      const parsedCats = normalizeCategoryList(Array.isArray(ollamaRes.categories) ? ollamaRes.categories : []);
      primaryCategory = ollamaRes.primaryCategory || primaryCategory;
      matchedCategories = normalizeCategoryList([primaryCategory, ...parsedCats, ...matchedCategories]);
      secondaryCategory = ollamaRes.secondaryCategory ? normalizeCategory(ollamaRes.secondaryCategory) : '';
      classificationConfidence = Number.isFinite(Number(ollamaRes.confidence)) ? Number(ollamaRes.confidence) : 0;
      needsManualReview = Boolean(ollamaRes.needsManualReview);
      ollamaSummary = ollamaRes.summary || '';

      if (session?.officer?.email && primaryCategory !== 'NON_COMPLAINT') {
        await upsertComplaintRecord({
          officerEmail: session.officer.email,
          gmailMessageId: message.id,
          threadId: message.threadId,
          subject: headers.subject || '(no subject)',
          sender: headers.from || 'Unknown sender',
          messageDate: headers.date || message.internalDate || new Date().toISOString(),
          snippet: message.snippet || '',
          bodyText,
          primaryCategory,
          secondaryCategory,
          confidence: ollamaRes.confidence || 0,
          needsManualReview: Boolean(ollamaRes.needsManualReview),
          matchedCategories: parsedCats,
          ollamaSummary: ollamaRes.summary || '',
          classificationSource: 'detail-view',
          status: ollamaRes.needsManualReview ? 'UNDER_REVIEW' : 'NEW',
          entities: ollamaRes.entities
        });
      }
    } catch (e) {
      console.warn('Weighted Hybrid classification failed for full email', messageId, e && e.message ? e.message : e);
    }
  }

  return toFinalEmailObject({
    id: message.id,
    threadId: message.threadId,
    subject: headers.subject || '(no subject)',
    from: headers.from || 'Unknown sender',
    date: headers.date || message.internalDate || new Date().toISOString(),
    snippet: message.snippet || '',
    bodyHtml: sanitizedHtml,
    bodyText,
    matchedKeywords,
    matchedCategories,
    primaryCategory,
    category: primaryCategory,
    secondaryCategory,
    classificationConfidence,
    confidence: classificationConfidence,
    needsManualReview,
    ollamaSummary,
    summary: ollamaSummary
  });
}

export function normalizeGmailError(error) {
  const status = error.response?.status || error.code || 500;
  const message = error.response?.data?.error?.message || error.response?.data?.error || error.message || 'Internal server error';
  const lowered = String(message).toLowerCase();
  const isScopeError = lowered.includes('insufficient authentication scopes') || lowered.includes('insufficient permissions') || lowered.includes('request had insufficient authentication scopes');

  return {
    status,
    message,
    isQuotaError: lowered.includes('quota') || lowered.includes('rate limit') || status === 429,
    isScopeError
  };
}
