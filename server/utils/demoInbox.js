import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { collectKeywordHits, getRankedCategoryScores, normalizeCategory } from './keywords.js';

const workspaceRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const demoInboxFiles = [
  'filtered-emails (2).csv',
  'filtered-emails (3).csv',
  'filtered-emails (4).csv',
  'filtered-emails (5).csv'
].map((fileName) => path.join(workspaceRoot, fileName));

const fallbackDemoEmails = [];

function hashString(value = '') {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function resolveDemoFiles(mailboxKey = '') {
  if (!mailboxKey) {
    return demoInboxFiles;
  }

  const selectedIndex = hashString(mailboxKey) % demoInboxFiles.length;
  return [demoInboxFiles[selectedIndex]];
}

function shuffleWithSeed(items, seedValue = '') {
  const shuffled = [...items];
  let seed = hashString(seedValue) || 1;

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const swapIndex = seed % (index + 1);
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

function parseCsvRow(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (character === ',' && !inQuotes) {
      values.push(current);
      current = '';
      continue;
    }

    current += character;
  }

  values.push(current);
  return values.map((value) => value.trim());
}

async function readDemoFile(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }

  const content = await readFile(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) {
    return [];
  }

  return lines.slice(1).map((line, index) => {
    const [subject = '', from = '', date = '', snippet = '', matchedCategory = 'Uncategorized'] = parseCsvRow(line);
    const id = `${path.basename(filePath, '.csv')}:${index + 1}`;
    const bodyText = snippet;
    const scoreCandidates = getRankedCategoryScores(`${subject} ${snippet} ${bodyText}`, 3);
    const keywordHits = collectKeywordHits({ subject, snippet, bodyText });
    const matchedCategories = [...new Set([...(scoreCandidates || []).map((item) => item.category), ...keywordHits.map((hit) => hit.category)])].filter(Boolean);
    const primaryCategory = matchedCategories[0] || normalizeCategory(matchedCategory);

    return {
      id,
      threadId: id,
      subject,
      sender: from,
      body: bodyText,
      category: primaryCategory,
      confidence: 0,
      summary: '',
      from,
      date,
      snippet,
      bodyText,
      bodyHtml: '',
      matchedKeywords: keywordHits.map((hit) => hit.keyword),
      matchedCategories,
      primaryCategory,
      secondaryCategory: '',
      classificationConfidence: 0,
      needsManualReview: false,
      ollamaSummary: '',
      classificationPending: false
    };
  });
}

export async function loadDemoInboxEmails(mailboxKey = '') {
  const batches = await Promise.all(demoInboxFiles.map((filePath) => readDemoFile(filePath)));
  const combined = batches.flat();
  if (combined.length > 0) {
    return shuffleWithSeed(combined, mailboxKey);
  }

  if (process.env.DEMO_SAMPLE_INBOX === 'true') {
    return shuffleWithSeed(fallbackDemoEmails, mailboxKey);
  }

  return [];
}

export async function loadDemoEmailById(messageId, mailboxKey = '') {
  const emails = await loadDemoInboxEmails(mailboxKey);
  return emails.find((email) => email.id === messageId) || null;
}
