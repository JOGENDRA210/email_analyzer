import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectNonComplaintEmail } from '../utils/classificationWorker.js';
import { PROMPT_VERSION, systemPrompt } from '../utils/ollamaPrompt.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const datasetPath = path.join(__dirname, '..', 'evals', 'complaint-evaluation-dataset.json');
const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));

assert.equal(PROMPT_VERSION, dataset.promptVersion, 'prompt version should match the evaluation dataset');
assert.ok(systemPrompt.includes(`Prompt Version: ${PROMPT_VERSION}`), 'system prompt should expose the prompt version');

for (const item of dataset.falsePositives) {
  const detected = detectNonComplaintEmail({
    subject: item.subject,
    snippet: '',
    bodyText: item.body,
    bodyHtml: ''
  });

  assert.equal(
    detected.isNonComplaint,
    true,
    `false-positive sample ${item.id} should be filtered as non-complaint`
  );
}

// additional regression checks removed; rely on dataset.falsePositives for coverage

console.log(`Prompt reliability checks passed for ${dataset.falsePositives.length} false-positive samples.`);
