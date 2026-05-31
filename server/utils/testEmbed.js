import ollamaClient from './ollamaClient.js';

async function run() {
  try {
    const sample = 'Test embedding vector for email analyzer. This is a sample text.';
    console.log('Calling embedText()...');
    const vec = await ollamaClient.embedText(sample);
    if (!Array.isArray(vec)) {
      console.error('embedText did not return an array:', vec);
      process.exit(2);
    }
    console.log('Vector length:', vec.length);
    console.log('First 5 values:', vec.slice(0, 5));
    process.exit(0);
  } catch (e) {
    console.error('embedText failed:', e && e.message ? e.message : e);
    process.exit(1);
  }
}

run();
