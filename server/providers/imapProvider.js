import Imap from 'imap';
import { decryptText } from '../utils/crypto.js';
import { findAuthProvider } from '../utils/postgres.js';
import { weightedHybridClassification } from '../utils/classificationWorker.js';
import { normalizeCategory } from '../utils/keywords.js';
import { extractHeaders, filterEmailsByQuery, stripHtml, toFinalEmailObject } from './providerUtils.js';

const MAX_RAW_EMAIL_BYTES = 2_000_000;

function getHeaderValue(headerBlock = '', headerName = '') {
  const pattern = new RegExp(`^${headerName}:\\s*(.+)$`, 'imim');
  const match = String(headerBlock || '').match(pattern);
  return match ? String(match[1] || '').trim() : '';
}

function getBoundary(headerBlock = '') {
  const contentType = getHeaderValue(headerBlock, 'Content-Type');
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  return boundaryMatch ? String(boundaryMatch[1] || boundaryMatch[2] || '').trim() : '';
}

function isAttachmentPart(partHeaderBlock = '') {
  const contentDisposition = getHeaderValue(partHeaderBlock, 'Content-Disposition').toLowerCase();
  const contentType = getHeaderValue(partHeaderBlock, 'Content-Type').toLowerCase();
  return contentDisposition.includes('attachment') || /name=|filename=/.test(contentDisposition) || /application\//.test(contentType) || /image\//.test(contentType) || /audio\//.test(contentType) || /video\//.test(contentType) || /application\/pdf/.test(contentType);
}

function extractTextFromMultipartBody(headerBlock = '', bodyBlock = '') {
  const boundary = getBoundary(headerBlock);
  if (!boundary) {
    return bodyBlock;
  }

  const parts = String(bodyBlock || '').split(`--${boundary}`);
  const collected = [];

  for (const part of parts) {
    const trimmedPart = String(part || '').trim();
    if (!trimmedPart || trimmedPart === '--') {
      continue;
    }

    const partSplitIndex = trimmedPart.indexOf('\n\n');
    const partHeaderBlock = partSplitIndex >= 0 ? trimmedPart.slice(0, partSplitIndex) : trimmedPart;
    const partBody = partSplitIndex >= 0 ? trimmedPart.slice(partSplitIndex + 2) : '';
    if (isAttachmentPart(partHeaderBlock)) {
      continue;
    }

    const partContentType = getHeaderValue(partHeaderBlock, 'Content-Type').toLowerCase();
    if (partContentType.includes('text/plain') || partContentType.includes('text/html')) {
      collected.push(partBody.trim());
    }
  }

  return collected.join('\n\n').trim() || bodyBlock;
}

function getImapSessionEmail(session) {
  return String(session?.imapProvider?.email || session?.officer?.email || session?.loginEmail || '').trim();
}

function getImapConfig(session, providerRow) {
  const providerData = providerRow?.provider_data || providerRow?.providerData || {};
  const sessionData = session?.imapProvider || {};
  const encryptedPassword = String(providerData.encryptedPassword || sessionData.encryptedPassword || '').trim();
  const password = encryptedPassword ? decryptText(encryptedPassword) : '';
  const host = String(providerData.host || sessionData.host || '').trim();
  const port = Number(providerData.port || sessionData.port || 993) || 993;
  const tls = providerData.tls ?? sessionData.tls ?? true;
  const email = getImapSessionEmail(session);

  if (!email || !host || !password) {
    const error = new Error('IMAP credentials are missing. Sign in again.');
    error.statusCode = 401;
    throw error;
  }

  return {
    user: email,
    password,
    host,
    port,
    tls: Boolean(tls),
    tlsOptions: {
      rejectUnauthorized: process.env.NODE_ENV === 'production'
    }
  };
}

function openConnection(config) {
  return new Promise((resolve, reject) => {
    const imap = new Imap(config);
    imap.once('ready', () => resolve(imap));
    imap.once('error', (error) => reject(error));
    imap.connect();
  });
}

function openBox(imap, boxName = 'INBOX') {
  return new Promise((resolve, reject) => {
    imap.openBox(boxName, true, (error, box) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(box);
    });
  });
}

function searchAllUids(imap) {
  return new Promise((resolve, reject) => {
    imap.search(['ALL'], (error, uids) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(Array.isArray(uids) ? uids : []);
    });
  });
}

function fetchRawMessage(imap, uid) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    const fetcher = imap.fetch(uid, { bodies: '', struct: false, markSeen: false });

    fetcher.on('message', (message) => {
      message.on('body', (stream) => {
        stream.on('data', (chunk) => {
          if (totalBytes >= MAX_RAW_EMAIL_BYTES) {
            return;
          }

          const buffer = Buffer.from(chunk);
          const remainingBytes = MAX_RAW_EMAIL_BYTES - totalBytes;
          const slice = buffer.length > remainingBytes ? buffer.slice(0, remainingBytes) : buffer;
          chunks.push(slice);
          totalBytes += slice.length;
        });
        stream.once('end', () => {
          resolve(Buffer.concat(chunks, Math.min(totalBytes, MAX_RAW_EMAIL_BYTES)).toString('utf8'));
        });
      });
    });

    fetcher.once('error', (error) => reject(error));
    fetcher.once('end', () => {
      if (chunks.length === 0) {
        resolve('');
      }
    });
  });
}

function parseRawEmail(raw = '', uid = '') {
  const normalized = String(raw || '').replace(/\r\n/g, '\n');
  const splitIndex = normalized.indexOf('\n\n');
  const headerBlock = splitIndex >= 0 ? normalized.slice(0, splitIndex) : normalized;
  const bodyBlock = splitIndex >= 0 ? normalized.slice(splitIndex + 2) : '';

  const headers = {};
  let currentHeader = '';
  for (const line of headerBlock.split('\n')) {
    if (/^\s/.test(line) && currentHeader) {
      headers[currentHeader] = `${headers[currentHeader]} ${line.trim()}`.trim();
      continue;
    }

    const separatorIndex = line.indexOf(':');
    if (separatorIndex === -1) {
      continue;
    }

    currentHeader = line.slice(0, separatorIndex).trim().toLowerCase();
    headers[currentHeader] = line.slice(separatorIndex + 1).trim();
  }

  const subject = headers.subject || '(no subject)';
  const from = headers.from || 'Unknown sender';
  const date = headers.date || new Date().toISOString();
  const contentType = String(headers['content-type'] || '').toLowerCase();
  const extractedBody = contentType.includes('multipart/') ? extractTextFromMultipartBody(headerBlock, bodyBlock) : bodyBlock;
  const bodyHtml = contentType.includes('text/html') ? extractedBody : '';
  const bodyText = contentType.includes('text/plain') ? extractedBody : (bodyHtml ? stripHtml(bodyHtml) : extractedBody);
  const snippet = bodyText.slice(0, 280);

  return {
    id: String(uid),
    threadId: headers['message-id'] || String(uid),
    subject,
    from,
    sender: from,
    date,
    snippet,
    bodyHtml,
    bodyText,
    raw
  };
}

async function classifyImapMessage(message) {
  const classification = await weightedHybridClassification({
    subject: message.subject,
    snippet: message.snippet,
    bodyText: message.bodyText,
    bodyHtml: message.bodyHtml
  });

  return toFinalEmailObject({
    ...message,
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

async function fetchEmailObjects(imap, uids) {
  const emails = [];
  for (const uid of uids) {
    const raw = await fetchRawMessage(imap, uid);
    emails.push(await classifyImapMessage(parseRawEmail(raw, uid)));
  }
  return emails;
}

export function createImapProvider(session) {
  return {
    name: 'imap',
    async fetchEmails({ limit = 200, pageToken, category, searchTerm } = {}) {
      const requestedLimit = Math.min(Number(limit) || 50, 50);
      const email = getImapSessionEmail(session);
      const providerRow = await findAuthProvider({ provider: 'imap', email });
      const config = getImapConfig(session, providerRow);
      const imap = await openConnection(config);

      try {
        await openBox(imap, 'INBOX');
        const uids = (await searchAllUids(imap)).sort((left, right) => right - left);
        const offset = Number.parseInt(String(pageToken || '0'), 10);
        const safeOffset = Number.isFinite(offset) && offset > 0 ? offset : 0;
        const pageUids = uids.slice(safeOffset, safeOffset + requestedLimit);
        const emails = await fetchEmailObjects(imap, pageUids);
        const filteredEmails = filterEmailsByQuery(emails, { category, searchTerm, normalizeCategory });
        const nextOffset = safeOffset + pageUids.length;

        return {
          emails: filteredEmails.slice(0, requestedLimit),
          nextPageToken: nextOffset < uids.length ? String(nextOffset) : null,
          source: 'imap'
        };
      } finally {
        imap.end();
      }
    },
    async fetchEmail(messageId) {
      const email = getImapSessionEmail(session);
      const providerRow = await findAuthProvider({ provider: 'imap', email });
      const config = getImapConfig(session, providerRow);
      const imap = await openConnection(config);

      try {
        await openBox(imap, 'INBOX');
        const raw = await fetchRawMessage(imap, String(messageId));
        return classifyImapMessage(parseRawEmail(raw, messageId));
      } finally {
        imap.end();
      }
    }
  };
}

export default { createImapProvider };