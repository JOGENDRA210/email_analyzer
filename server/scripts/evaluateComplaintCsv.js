import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../loadEnv.js';
import { classifyText } from '../utils/ollamaClient.js';
import { getRankedCategoryScores, normalizeCategory } from '../utils/keywords.js';
import { loadComplaintTrainingExamples } from '../utils/complaintTrainingData.js';

const workspaceRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const logDir = path.join(workspaceRoot, 'server', 'logs');
const reportPath = path.join(logDir, 'complaint-eval-report.json');
const maxSamples = Number.isFinite(Number(process.env.OLLAMA_EVAL_LIMIT))
  ? Math.max(1, Number(process.env.OLLAMA_EVAL_LIMIT))
  : Number.POSITIVE_INFINITY;

function normalizeLabel(label = '') {
  const normalized = normalizeCategory(label);
  return normalized === 'Uncategorized' ? 'Non Complaint' : normalized;
}

function buildBaselinePrediction(example) {
  const combined = `${example.subject || ''} ${example.body || ''}`.trim();
  const ranked = getRankedCategoryScores(combined, 3);
  const topCategory = ranked[0]?.category ? normalizeLabel(ranked[0].category) : 'Non Complaint';
  return {
    category: topCategory,
    confidence: ranked[0]?.score || 0
  };
}

function incrementCount(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function safeDiv(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : 0;
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

async function main() {
  const examples = (await loadComplaintTrainingExamples()).slice(0, maxSamples);
  if (!examples.length) {
    console.log('No complaint CSV rows were found to evaluate.');
    return;
  }

  const labels = new Set();
  const confusion = new Map();
  const perLabel = new Map();
  const rows = [];

  let baselineCorrect = 0;
  let ollamaCorrect = 0;
  let ollamaAvailableSamples = 0;
  let ollamaUnavailableSamples = 0;

  for (const example of examples) {
    const actual = normalizeLabel(example.label);
    labels.add(actual);

    const baseline = buildBaselinePrediction(example);
    const ollama = await classifyText(example.body || '', example.subject || '(no subject)');
    const ollamaPrediction = normalizeLabel(ollama.primaryCategory || ollama.category || 'Non Complaint');
    const usedOllama = ollama.inferenceSource === 'ollama';

    if (baseline.category === actual) baselineCorrect += 1;
    if (usedOllama) {
      ollamaAvailableSamples += 1;
      if (ollamaPrediction === actual) ollamaCorrect += 1;
    } else {
      ollamaUnavailableSamples += 1;
    }

    const rowKey = `${actual} -> ${ollamaPrediction}`;
    incrementCount(confusion, rowKey);

    if (!perLabel.has(actual)) {
      perLabel.set(actual, { total: 0, baselineCorrect: 0, ollamaCorrect: 0 });
    }
    const labelStats = perLabel.get(actual);
    labelStats.total += 1;
    if (baseline.category === actual) labelStats.baselineCorrect += 1;
    if (usedOllama && ollamaPrediction === actual) labelStats.ollamaCorrect += 1;

    rows.push({
      id: example.id,
      subject: example.subject,
      actual,
      baseline: baseline.category,
      ollama: ollamaPrediction,
      inferenceSource: ollama.inferenceSource || 'keyword-fallback',
      confidence: ollama.confidence || 0,
      source: example.source || ''
    });
  }

  const total = rows.length;
  const baselineAccuracy = safeDiv(baselineCorrect, total);
  const ollamaAccuracy = ollamaAvailableSamples > 0 ? safeDiv(ollamaCorrect, ollamaAvailableSamples) : null;

  const report = {
    generatedAt: new Date().toISOString(),
    csv: 'cyber_complaints_demo.csv',
    totalSamples: total,
    labels: Array.from(labels).sort(),
    baselineAccuracy,
    ollamaAccuracy,
    deltaAccuracy: ollamaAccuracy === null ? null : ollamaAccuracy - baselineAccuracy,
    baselineCorrect,
    ollamaCorrect,
    ollamaAvailableSamples,
    ollamaUnavailableSamples,
    ollamaAvailabilityRate: safeDiv(ollamaAvailableSamples, total),
    perLabel: Array.from(perLabel.entries()).map(([label, stats]) => ({
      label,
      total: stats.total,
      baselineAccuracy: safeDiv(stats.baselineCorrect, stats.total),
      ollamaAccuracy: ollamaAvailableSamples > 0 ? safeDiv(stats.ollamaCorrect, stats.total) : null
    })).sort((left, right) => left.label.localeCompare(right.label)),
    confusion: Array.from(confusion.entries())
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 20)
      .map(([pair, count]) => ({ pair, count })),
    samples: rows
  };

  await mkdir(logDir, { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`Evaluated ${total} labeled complaint emails from cyber_complaints_demo.csv`);
  console.log(`Keyword baseline accuracy: ${formatPercent(baselineAccuracy)}`);
  if (ollamaAccuracy === null) {
    console.log(`Ollama endpoint unavailable for all ${total} samples; benchmark fell back to keyword classification.`);
  } else {
    console.log(`Ollama + CSV few-shot accuracy: ${formatPercent(ollamaAccuracy)}`);
    console.log(`Delta: ${formatPercent(report.deltaAccuracy)}`);
  }
  console.log(`Report written to ${path.relative(workspaceRoot, reportPath)}`);
}

main().catch((error) => {
  console.error('Complaint CSV evaluation failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
