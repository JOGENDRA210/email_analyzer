/**
 * loadEnv.js — Import this as the FIRST import in server.js.
 * ES Module imports are hoisted, so dotenv must be configured in its own
 * module that is imported before any other module that reads process.env.
 *
 * Priority order (last wins):
 *   1. .env            – base defaults (committed, no secrets)
 *   2. .env.local      – local secrets (git-ignored, NEVER commit)
 *   3. .env.development – dev overrides (committed)
 *   4. .env.development.local – local dev secrets (git-ignored)
 */
import dotenv from 'dotenv';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadFile(filename) {
  const filePath = resolve(__dirname, filename);
  if (existsSync(filePath)) {
    dotenv.config({ path: filePath, override: true });
  }
}

// 1. Base defaults
loadFile('.env');
// 2. Local secrets – NEVER commit to git
loadFile('.env.local');
// 3. Dev overrides
if (process.env.NODE_ENV !== 'production') {
  loadFile('.env.development');
  // 4. Local dev secrets – NEVER commit to git
  loadFile('.env.development.local');
}
