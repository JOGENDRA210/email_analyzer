import axios from 'axios';
import { weightedHybridClassification } from '../utils/classificationWorker.js';
import { normalizeCategory } from '../utils/keywords.js';
import { filterEmailsByQuery, stripHtml, toFinalEmailObject } from './providerUtils.js';

function getMicrosoftAccessToken(session) {
  return String(session?.microsoftOAuth?.tokens?.access_token || session?.microsoftOAuth?.accessToken || '').trim();
}

function getMicrosoftBaseUrl(pageToken) {
  if (pageToken && String(pageToken).startsWith('https://')) {
    return String(pageToken);
  }

  return 'https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages';
}

function getGraphHeaders(session) {
  const accessToken = getMicrosoftAccessToken(session);
  if (!accessToken) {
    const error = new Error('Microsoft access token is missing. Sign in again.');
    error.statusCode = 401;
    throw error;
  }

  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json'
  };
}

function extractMicrosoftBody(message = {}) {
  const content = String(message.body?.content || '').trim();
  const preview = String(message.bodyPreview || '').trim();
  const bodyText = content ? stripHtml(content) : preview;
  return {
    bodyHtml: content,
    bodyText: bodyText || preview,
    snippet: preview || bodyText || ''
  };
}

async function classifyMicrosoftMessage(message) {
  const subject = message.subject || '(no subject)';
  const sender = message.from?.emailAddress?.name || message.from?.emailAddress?.address || 'Unknown sender';
  const date = message.receivedDateTime || new Date().toISOString();
  const threadId = message.conversationId || message.id;
  const { bodyHtml, bodyText, snippet } = extractMicrosoftBody(message);
  const classification = await weightedHybridClassification({
    subject,
    snippet,
    bodyText,
    bodyHtml
  });

  return toFinalEmailObject({
    id: message.id,
    threadId,
    subject,
    from: sender,
    sender,
    date,
    snippet,
    bodyHtml,
    bodyText,
    matchedKeywords: classification.entities ? Object.values(classification.entities).flatMap((value) => (Array.isArray(value) ? value : [])).filter((value) => typeof value === 'string') : [],
    matchedCategories: [classification.primaryCategory, classification.secondaryCategory].filter(Boolean),
    primaryCategory: classification.primaryCategory,
    secondaryCategory: classification.secondaryCategory,
    confidence: classification.confidence,
    needsManualReview: classification.needsManualReview,
    ollamaSummary: classification.summary || '',
    summary: classification.summary || ''
  }, normalizeCategory);
}

export function createMicrosoftProvider(session) {
  return {
    name: 'microsoft',
    async fetchEmails({ limit = 200, pageToken, category, searchTerm } = {}) {
      const requestedLimit = Math.min(Number(limit) || 50, 50);
      const headers = getGraphHeaders(session);
      const url = getMicrosoftBaseUrl(pageToken);
      const params = url.startsWith('https://')
        ? undefined
        : {
            $top: requestedLimit,
            $orderby: 'receivedDateTime desc',
            $select: 'id,subject,from,bodyPreview,body,receivedDateTime,conversationId'
          };

      const response = await axios.get(url, { headers, params, timeout: 30000 });
      const messages = Array.isArray(response.data?.value) ? response.data.value : [];
      const emails = await Promise.all(messages.map((message) => classifyMicrosoftMessage(message)));
      const filteredEmails = filterEmailsByQuery(emails, { category, searchTerm, normalizeCategory });

      return {
        emails: filteredEmails.slice(0, requestedLimit),
        nextPageToken: response.data?.['@odata.nextLink'] || null,
        source: 'microsoft'
      };
    },
    async fetchEmail(messageId) {
      const headers = getGraphHeaders(session);
      const response = await axios.get(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(messageId)}`, {
        headers,
        params: {
          $select: 'id,subject,from,bodyPreview,body,receivedDateTime,conversationId'
        },
        timeout: 30000
      });
      return classifyMicrosoftMessage(response.data || { id: messageId });
    }
  };
}

export default { createMicrosoftProvider };