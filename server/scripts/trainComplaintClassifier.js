import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../loadEnv.js';
import { loadComplaintTrainingExamples } from '../utils/complaintTrainingData.js';
import { normalizeCategory } from '../utils/keywords.js';

const workspaceRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const logDir = path.join(workspaceRoot, 'server', 'logs');
const reportPath = path.join(logDir, 'complaint-train-test-report.json');
const splitSeed = String(process.env.COMPLAINT_SPLIT_SEED || '2026-05-31');
const trainRatio = Math.min(0.95, Math.max(0.05, Number(process.env.COMPLAINT_TRAIN_RATIO || 0.7)));

const LABELS = [
  'Frozen Account',
  'Fraud / Scam',
  'Phishing',
  'Unauthorized Transaction',
  'Identity Theft',
  'Threatening / Extortion',
  'OTP Misuse',
  'Mobile SIM Block',
  'Non Complaint'
];

function normalizeLabel(label = '') {
  const normalized = normalizeCategory(label);
  return normalized === 'Uncategorized' ? 'Non Complaint' : normalized;
}

function hashString(value = '') {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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

function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/g)
    .map((token) => token.trim())
    .filter((token) => token.length > 2);
}

function buildText(example) {
  return `${example.subject || ''} ${example.body || ''}`.trim();
}

function splitByLabel(items, ratio = 0.7, seed = '') {
  const grouped = new Map();

  for (const item of items) {
    const label = normalizeLabel(item.label);
    if (!grouped.has(label)) {
      grouped.set(label, []);
    }
    grouped.get(label).push(item);
  }

  const train = [];
  const test = [];

  for (const [label, labelItems] of grouped.entries()) {
    const ordered = shuffleWithSeed(labelItems, `${seed}:${label}`);
    if (ordered.length === 1) {
      train.push(ordered[0]);
      continue;
    }

    const trainCount = Math.max(1, Math.min(ordered.length - 1, Math.round(ordered.length * ratio)));
    train.push(...ordered.slice(0, trainCount));
    test.push(...ordered.slice(trainCount));
  }

  return { train, test };
}

function trainNaiveBayes(trainItems) {
  const vocabulary = new Set();
  const classDocs = new Map();
  const classTokenCounts = new Map();
  const classDocCounts = new Map();
  const classTotalTokens = new Map();

  for (const label of LABELS) {
    classDocs.set(label, []);
    classTokenCounts.set(label, new Map());
    classDocCounts.set(label, 0);
    classTotalTokens.set(label, 0);
  }

  for (const item of trainItems) {
    const label = normalizeLabel(item.label);
    const tokens = tokenize(buildText(item));
    classDocCounts.set(label, (classDocCounts.get(label) || 0) + 1);
    classDocs.get(label)?.push(item);

    const tokenCounts = classTokenCounts.get(label) || new Map();
    for (const token of tokens) {
      vocabulary.add(token);
      tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
      classTotalTokens.set(label, (classTotalTokens.get(label) || 0) + 1);
    }
    classTokenCounts.set(label, tokenCounts);
  }

  const totalDocs = trainItems.length;

  return {
    vocabulary,
    classTokenCounts,
    classDocCounts,
    classTotalTokens,
    totalDocs,
    labels: LABELS
  };
}

function scoreDocument(model, text) {
  const tokens = tokenize(text);
  const tokenCounts = new Map();

  for (const token of tokens) {
    tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
  }

  const vocabSize = Math.max(1, model.vocabulary.size);
  const scores = [];

  for (const label of model.labels) {
    const docCount = model.classDocCounts.get(label) || 0;
    if (docCount === 0) {
      scores.push({ label, score: Number.NEGATIVE_INFINITY });
      continue;
    }

    const prior = Math.log(docCount / model.totalDocs);
    const tokenCountsForLabel = model.classTokenCounts.get(label) || new Map();
    const totalTokens = model.classTotalTokens.get(label) || 0;
    let score = prior;

    for (const [token, count] of tokenCounts.entries()) {
      const tokenFrequency = tokenCountsForLabel.get(token) || 0;
      const probability = (tokenFrequency + 1) / (totalTokens + vocabSize);
      score += count * Math.log(probability);
    }

    scores.push({ label, score });
  }

  scores.sort((left, right) => right.score - left.score || left.label.localeCompare(right.label));
  return scores[0]?.label || 'Non Complaint';
}

function buildConfusionMatrix(labels) {
  const matrix = new Map();
  for (const actual of labels) {
    matrix.set(actual, new Map());
  }
  return matrix;
}

function updateConfusionMatrix(matrix, actual, predicted) {
  const actualRow = matrix.get(actual) || new Map();
  actualRow.set(predicted, (actualRow.get(predicted) || 0) + 1);
  matrix.set(actual, actualRow);
}

function computeMetrics(testItems, predictions, labels) {
  const confusion = buildConfusionMatrix(labels);
  let correct = 0;

  const perLabel = new Map(labels.map((label) => [label, { tp: 0, fp: 0, fn: 0, support: 0 }]));

  for (let index = 0; index < testItems.length; index += 1) {
    const actual = normalizeLabel(testItems[index].label);
    const predicted = normalizeLabel(predictions[index]);
    updateConfusionMatrix(confusion, actual, predicted);

    if (actual === predicted) {
      correct += 1;
    }

    const actualStats = perLabel.get(actual) || { tp: 0, fp: 0, fn: 0, support: 0 };
    actualStats.support += 1;
    if (actual === predicted) {
      actualStats.tp += 1;
    } else {
      actualStats.fn += 1;
    }
    perLabel.set(actual, actualStats);

    if (actual !== predicted) {
      const predictedStats = perLabel.get(predicted) || { tp: 0, fp: 0, fn: 0, support: 0 };
      predictedStats.fp += 1;
      perLabel.set(predicted, predictedStats);
    }
  }

  const accuracy = testItems.length > 0 ? correct / testItems.length : 0;

  let macroPrecisionSum = 0;
  let weightedPrecisionSum = 0;
  let weightedSupport = 0;

  const perLabelMetrics = [];

  for (const label of labels) {
    const stats = perLabel.get(label) || { tp: 0, fp: 0, fn: 0, support: 0 };
    const precision = (stats.tp + stats.fp) > 0 ? stats.tp / (stats.tp + stats.fp) : 0;
    const recall = (stats.tp + stats.fn) > 0 ? stats.tp / (stats.tp + stats.fn) : 0;
    const f1 = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    macroPrecisionSum += precision;
    weightedPrecisionSum += precision * stats.support;
    weightedSupport += stats.support;

    perLabelMetrics.push({
      label,
      support: stats.support,
      precision,
      recall,
      f1
    });
  }

  return {
    accuracy,
    macroPrecision: labels.length > 0 ? macroPrecisionSum / labels.length : 0,
    weightedPrecision: weightedSupport > 0 ? weightedPrecisionSum / weightedSupport : 0,
    perLabelMetrics,
    confusion
  };
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

async function main() {
  const examples = await loadComplaintTrainingExamples();
  if (!examples.length) {
    console.log('No complaint CSV rows were found to train on.');
    return;
  }

  const usableExamples = examples.map((example) => ({
    ...example,
    label: normalizeLabel(example.label)
  }));

  const { train, test } = splitByLabel(usableExamples, trainRatio, splitSeed);
  if (!train.length || !test.length) {
    console.log('Not enough data to create a valid 70/30 split.');
    return;
  }

  const model = trainNaiveBayes(train);
  const predictions = test.map((example) => scoreDocument(model, buildText(example)));
  const metrics = computeMetrics(test, predictions, LABELS);

  const report = {
    generatedAt: new Date().toISOString(),
    csv: 'cyber_complaints_demo.csv',
    splitSeed,
    trainRatio,
    trainSamples: train.length,
    testSamples: test.length,
    accuracy: metrics.accuracy,
    precision: metrics.macroPrecision,
    weightedPrecision: metrics.weightedPrecision,
    perLabelMetrics: metrics.perLabelMetrics,
    samples: test.map((example, index) => ({
      id: example.id,
      subject: example.subject,
      actual: example.label,
      predicted: predictions[index],
      source: example.source || ''
    })),
    confusion: Array.from(metrics.confusion.entries()).map(([actual, predictedMap]) => ({
      actual,
      predictions: Array.from(predictedMap.entries()).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    }))
  };

  await mkdir(logDir, { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`Trained on ${train.length} complaints and tested on ${test.length} complaints from cyber_complaints_demo.csv`);
  console.log(`Accuracy: ${formatPercent(metrics.accuracy)}`);
  console.log(`Precision: ${formatPercent(metrics.macroPrecision)}`);
  console.log(`Weighted Precision: ${formatPercent(metrics.weightedPrecision)}`);
  console.log(`Report written to ${path.relative(workspaceRoot, reportPath)}`);
}

main().catch((error) => {
  console.error('Complaint train/test evaluation failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
