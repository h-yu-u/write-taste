import { need, nonempty } from './validation.mjs';

const normalizeNewlines = text => text.replace(/\r\n/g, '\n');

export function paragraphs(text) {
  need(nonempty(text), 'article.text must not be empty');
  return normalizeNewlines(text).trim().split(/\n\s*\n/).map((value, i) => ({ id: 'p' + (i + 1), text: value.trim() }));
}

export function countCodePoints(text) {
  return [...normalizeNewlines(text)].length;
}
