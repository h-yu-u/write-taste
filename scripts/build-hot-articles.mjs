#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildHotArticles } from './hot-articles/index.mjs';

export { buildHotArticles };

export function runCLI(args) {
  if (args.length !== 1) throw new Error('Usage: node scripts/build-hot-articles.mjs <input.json|->');
  const input = JSON.parse(readFileSync(args[0] === '-' ? 0 : args[0], 'utf8'));
  return buildHotArticles(input);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(runCLI(process.argv.slice(2)), null, 2) + '\n'); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
