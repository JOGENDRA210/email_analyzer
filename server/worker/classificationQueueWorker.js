import '../loadEnv.js';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { createOAuthGmailClient } from '../utils/googleOAuthClient.js';
import { weightedHybridClassification } from '../utils/classificationWorker.js';
import { collectKeywordHits, normalizeCategory } from '../utils/keywords.js';
import { ensureDatabase, upsertComplaintRecord } from '../utils/postgres.js';
import { PROMPT_VERSION } from '../utils/ollamaPrompt.js';

const connection = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
const workerConcurrency = Math.max(1, Number(process.env.CLASSIFICATION_WORKER_CONCURRENCY || 2));

await ensureDatabase();

async function processJob(job) {
  const data = job.data || {};
  const { messageId, googleOAuthTokens, officerEmail } = data;
  if (!messageId) return;

  // Build gmail client via stored OAuth tokens
  let gmail = null;
  try {
    if (!googleOAuthTokens) {
      return;
    }
    gmail = createOAuthGmailClient(googleOAuthTokens);

    const msgResp = await gmail.users.messages.get({ userId: 'me', id: messageId, format: 'full' });
    const messageData = msgResp.data;

    // extract body
    function isAttachmentMimePart(part = {}) {
      const disposition = String(part.headers?.find((header) => header.name?.toLowerCase() === 'content-disposition')?.value || '').toLowerCase();
      const contentType = String(part.mimeType || '').toLowerCase();
      const filename = String(part.filename || '').trim();

      return Boolean(filename) || disposition.includes('attachment') || contentType.startsWith('application/') || contentType.startsWith('image/') || contentType.startsWith('audio/') || contentType.startsWith('video/') || contentType === 'application/pdf';
    }

    function findTextBodyPart(payload) {
      if (!payload) return null;
      if (payload.body?.data && (payload.mimeType === 'text/plain' || payload.mimeType === 'text/html')) return payload;
      const parts = payload.parts || [];
      for (const part of parts) {
        if (isAttachmentMimePart(part)) {
          continue;
        }
        const found = findTextBodyPart(part);
        if (found) return found;
      }
      return null;
    }
    function decodeBase64Url(data = '') {
      if (!data) return '';
      const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
      return Buffer.from(normalized, 'base64').toString('utf8');
    }

    const bodyPart = findTextBodyPart(messageData.payload);
    const rawHtml = bodyPart?.mimeType === 'text/html' ? decodeBase64Url(bodyPart.body?.data) : '';
    const rawText = bodyPart?.mimeType === 'text/plain' ? decodeBase64Url(bodyPart.body?.data) : '';
    const bodyText = rawText || (rawHtml ? rawHtml.replace(/<[^>]*>/g, ' ') : '');

    const subject = messageData.payload?.headers?.find((header) => header.name?.toLowerCase() === 'subject')?.value || '';
    const ollamaRes = await weightedHybridClassification({
      subject,
      snippet: messageData.snippet || '',
      bodyText,
      bodyHtml: rawHtml,
      messageId
    });
    const finalCategory = ollamaRes.primaryCategory;
    const secondaryCategory = ollamaRes.secondaryCategory ? normalizeCategory(ollamaRes.secondaryCategory) : '';
    const keywordHits = collectKeywordHits({
      subject,
      snippet: messageData.snippet || '',
      bodyText
    });
    const matchedKeywords = [...new Set(keywordHits.map((hit) => hit.keyword).filter(Boolean))];
    const normalizedCategories = [
      ...new Set(
        [finalCategory, secondaryCategory, ...(ollamaRes.categories || []), ...keywordHits.map((hit) => hit.category)]
          .map((category) => normalizeCategory(category))
          .filter((category) => category !== 'Uncategorized')
      )
    ];
    console.log('FINAL CATEGORY (HYBRID):', finalCategory, 'MANUAL_REVIEW:', Boolean(ollamaRes.needsManualReview));

    // store result in Redis for fast lookup
    const key = `classification:${messageId}`;
    await connection.set(key, JSON.stringify({
      category: finalCategory,
      categories: normalizedCategories,
      primaryCategory: finalCategory,
      secondaryCategory,
      confidence: Number.isFinite(Number(ollamaRes.confidence)) ? Number(ollamaRes.confidence) : 0,
      needsManualReview: Boolean(ollamaRes.needsManualReview),
      summary: ollamaRes.summary || '',
      matchedKeywords,
      classificationVersion: PROMPT_VERSION,
      updatedAt: new Date().toISOString()
    }));
    // set a TTL (30 days)
    await connection.expire(key, 60 * 60 * 24 * 30);

    if (officerEmail && finalCategory !== 'NON_COMPLAINT') {
      await upsertComplaintRecord({
        officerEmail,
        gmailMessageId: messageId,
        threadId: messageData.threadId,
        subject: subject || messageData.snippet || '(no subject)',
        sender: messageData.payload?.headers?.find((header) => header.name?.toLowerCase() === 'from')?.value || 'Unknown sender',
        messageDate: messageData.internalDate,
        snippet: messageData.snippet || '',
        bodyText,
        primaryCategory: finalCategory,
        secondaryCategory,
        confidence: ollamaRes.confidence || 0,
        needsManualReview: Boolean(ollamaRes.needsManualReview),
        matchedCategories: normalizedCategories,
        ollamaSummary: ollamaRes.summary || '',
        classificationSource: 'worker',
        status: ollamaRes.needsManualReview ? 'UNDER_REVIEW' : 'NEW',
        entities: ollamaRes.entities
      });
    }
  } catch (e) {
    console.error('Classification worker job failed', e && e.message ? e.message : e);
    throw e;
  }
}

const worker = new Worker('classification', async (job) => processJob(job), { connection, concurrency: workerConcurrency });

worker.on('completed', (job) => {
  console.log('Job completed', job.id);
});

worker.on('failed', (job, err) => {
  console.error('Job failed', job.id, err && err.message ? err.message : err);
});

console.log('Classification worker started');
