#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { normalizeObservationBatch, planArticleFetches } from './hot-articles/prepare-observations.mjs';

export { normalizeObservationBatch, planArticleFetches };

function runCLI([mode, file, ...extra]) {
  if (extra.length || !file || !['plan', 'normalize'].includes(mode))
    throw new Error('Usage: node scripts/prepare-hot-observations.mjs <plan|normalize> <input.json|->');
  const value = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  return mode === 'plan' ? planArticleFetches(value) : normalizeObservationBatch(value);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(runCLI(process.argv.slice(2)), null, 2) + '\n'); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
