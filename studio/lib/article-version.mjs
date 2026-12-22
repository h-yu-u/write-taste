import { createHash } from 'node:crypto';

// Match exact source text. Do not collapse whitespace: the scorer measures it.
export function articleTextDigest(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
