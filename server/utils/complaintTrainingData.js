import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRankedCategoryScores, normalizeCategory } from './keywords.js';

const workspaceRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const defaultCsvFiles = [
  process.env.COMPLAINT_TRAINING_CSV,
  path.join(workspaceRoot, 'cyber_complaints_demo.csv')
].filter(Boolean);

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

function normalizeWhitespace(value = '') {
  return String(value).replace(/\s+/g, ' ').trim();
}

function tokenize(value = '') {
  return normalizeWhitespace(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((token) => token.trim())
    .filter((token) => token.length > 2);
}

function renderOutputLabel(category = '') {
  const normalized = normalizeCategory(category);
  return normalized === 'Uncategorized' ? 'Non Complaint' : normalized;
}

function toComplaintExample(row) {
  const subject = normalizeWhitespace(row.subject || '');
  const body = normalizeWhitespace(row.body || row.snippet || '');
  const label = renderOutputLabel(row.category || row.matchedCategory || '');

  if (!subject && !body) {
    return null;
  }

  return {
    id: row.id || `${label}:${subject.slice(0, 24)}`,
    date: row.date || '',
    time: row.time || '',
    subject,
    sender: normalizeWhitespace(row.sender || row.from || ''),
    body,
    label,
    source: row.source || ''
  };
}

async function readComplaintCsv(filePath) {
  if (!filePath || !existsSync(filePath)) {
    return [];
  }

  const content = await readFile(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) {
    return [];
  }

  const header = parseCsvRow(lines[0]).map((column) => column.toLowerCase());
  const columnIndex = {
    id: header.indexOf('id'),
    date: header.indexOf('date'),
    time: header.indexOf('time'),
    category: header.indexOf('category'),
    subject: header.indexOf('subject'),
    sender: header.indexOf('sender'),
    body: header.indexOf('body')
  };

  return lines.slice(1).map((line) => {
    const values = parseCsvRow(line);
    return toComplaintExample({
      id: columnIndex.id >= 0 ? values[columnIndex.id] : '',
      date: columnIndex.date >= 0 ? values[columnIndex.date] : '',
      time: columnIndex.time >= 0 ? values[columnIndex.time] : '',
      category: columnIndex.category >= 0 ? values[columnIndex.category] : '',
      subject: columnIndex.subject >= 0 ? values[columnIndex.subject] : '',
      sender: columnIndex.sender >= 0 ? values[columnIndex.sender] : '',
      body: columnIndex.body >= 0 ? values[columnIndex.body] : '',
      source: path.basename(filePath)
    });
  }).filter(Boolean);
}

let cachedComplaintExamples = null;

export async function loadComplaintTrainingExamples() {
  if (cachedComplaintExamples) {
    return cachedComplaintExamples;
  }

  const filePaths = process.env.COMPLAINT_TRAINING_CSVS
    ? process.env.COMPLAINT_TRAINING_CSVS.split(path.delimiter).map((entry) => entry.trim()).filter(Boolean)
    : defaultCsvFiles;

  const batches = await Promise.all(filePaths.map((filePath) => readComplaintCsv(filePath)));
  cachedComplaintExamples = batches.flat();
  return cachedComplaintExamples;
}

function scoreExample(queryTokens, inferredCategories, example) {
  const exampleTokens = new Set(tokenize(`${example.subject} ${example.body}`));
  let overlap = 0;

  for (const token of queryTokens) {
    if (exampleTokens.has(token)) {
      overlap += 1;
    }
  }

  const normalizedLabel = normalizeCategory(example.label);
  const sameCategoryBoost = inferredCategories.includes(normalizedLabel) ? 18 : 0;
  const exactSubjectBoost = queryTokens.length > 0 && example.subject.toLowerCase().includes(queryTokens[0]) ? 6 : 0;
  const bodyLengthPenalty = example.body.length > 650 ? -2 : 0;

  return (overlap * 8) + sameCategoryBoost + exactSubjectBoost + bodyLengthPenalty;
}

export async function selectComplaintFewShotExamples({ subject = '', bodyText = '', limit = 3 } = {}) {
  const examples = await loadComplaintTrainingExamples();
  if (!examples.length || limit <= 0) {
    return [];
  }

  const queryText = normalizeWhitespace(`${subject} ${bodyText}`);
  const queryTokens = tokenize(queryText);
  const inferredCategories = getRankedCategoryScores(queryText, 3).map((item) => item.category).filter(Boolean);

  return examples
    .map((example) => ({
      ...example,
      score: scoreExample(queryTokens, inferredCategories, example)
    }))
    .sort((left, right) => right.score - left.score || left.label.localeCompare(right.label) || left.subject.localeCompare(right.subject))
    .slice(0, limit)
    .map((example) => ({
      subject: example.subject,
      body: example.body,
      label: example.label,
      score: example.score,
      source: example.source
    }));
}
