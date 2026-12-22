export const need = (ok, message) => { if (!ok) throw new Error(message); };
export const safeId = value => typeof value === 'string' && /^[a-z][a-z0-9_.-]*$/i.test(value);
export const own = (object, key) => Object.hasOwn(object, key) ? object[key] : undefined;
export const nonempty = value => typeof value === 'string' && value.trim().length > 0;
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isPublicSource = url => typeof url === 'string' && /^https?:\/\/[^\s]+$/i.test(url);
export const dateString = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function checkEvidence(evidence, blocks, label, required = true) {
  need(Array.isArray(evidence) && (!required || evidence.length > 0), label + ': evidence is required');
  for (const item of evidence) {
    need(isObject(item) && nonempty(item.paragraphId) && nonempty(item.quote), label + ': evidence needs paragraphId and quote');
    const p = blocks.find(b => b.id === item.paragraphId);
    need(p && p.text.includes(item.quote), label + ': quote not found in ' + item.paragraphId);
  }
}

export function readGate(id, value, allowed, blocks) {
  if (value == null) return { id, state: 'unknown', reason: 'No assessment supplied.' };
  need(isObject(value) && allowed.has(value.state) && nonempty(value.reason), 'Invalid gate finding: ' + id);
  if (value.evidence !== undefined) checkEvidence(value.evidence, blocks, 'gate ' + id, false);
  return { id, state: value.state, reason: value.reason, evidence: value.evidence ?? [] };
}
