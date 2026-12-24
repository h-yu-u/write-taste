#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
  VERSION, VERDICTS, REVIEW_STATES, GATE_STATES, RUBRIC, REQUIRED_GATES, PLATFORMS,
  GROUPS, REFERENCE_POINTS, REFERENCE_FEATURE_LIMIT, HINT_LIMIT, NEEDS_WORK_LIMIT, SHORT_QUOTE, REUSED_QUOTE,
  RULE_SOURCE_STATUSES, CODE_POINT_MEASUREMENT, ASSESSMENT, AGENT_INSTRUCTIONS
} from './scoring/policy.mjs';
import { need, safeId, own, nonempty, isObject, isPublicSource, dateString, notInFuture, checkEvidence, evidenceWarnings, readGate } from './scoring/validation.mjs';
import { paragraphs, countCodePoints } from './scoring/text.mjs';

export { VERSION, paragraphs };

const round = n => Math.round(n * 100) / 100;

export function prepare(input) {
  need(isObject(input) && isObject(input.article), 'article is required');
  const { article, reference, referenceFeatures, platformRules = [] } = input;
  need(PLATFORMS.has(article.platform), 'article.platform is not supported');
  need(nonempty(article.id), 'article.id is required');
  need(nonempty(article.format) && nonempty(article.audience), 'article.format and article.audience are required');
  need(Array.isArray(platformRules), 'platformRules must be an array');
  const blocks = paragraphs(article.text);
  need(reference === null || reference === undefined ||
    (isObject(reference) && nonempty(reference.id) && nonempty(reference.text)), 'reference must be one object with id and text, or null');
  const activeReference = reference != null;
  const features = referenceFeatures ?? [];
  need(Array.isArray(features), 'referenceFeatures must be an array');
  need(activeReference ? features.length >= 1 && features.length <= REFERENCE_FEATURE_LIMIT : features.length === 0,
    'Use 1-3 frozen features from exactly one reference; without a reference use none');
  const refBlocks = activeReference ? paragraphs(reference.text) : [];
  const criteria = RUBRIC.map(([id, group, max, title, terms]) => ({
    id, group, max, title,
    hints: blocks.filter(b => terms.some(term => b.text.includes(term))).slice(0, HINT_LIMIT).map(b => b.id)
  }));
  const seen = new Set();
  features.forEach((feature, index) => {
    need(isObject(feature) && safeId(feature.id) && nonempty(feature.behavior), 'Reference features need id and behavior');
    need(!seen.has(feature.id), 'Duplicate reference feature: ' + feature.id);
    seen.add(feature.id);
    checkEvidence([feature.sourceEvidence], refBlocks, 'reference feature ' + feature.id);
    criteria.push({ id: 'ref.' + feature.id, group: 'reference', max: Math.floor(REFERENCE_POINTS / features.length) +
      (index < REFERENCE_POINTS % features.length ? 1 : 0), title: feature.behavior, hints: [], sourceEvidence: feature.sourceEvidence });
  });
  const ruleIds = new Set();
  for (const rule of platformRules) {
    need(isObject(rule) && safeId(rule.id) && nonempty(rule.description), 'Platform rules need id and description');
    need(!ruleIds.has(rule.id), 'Duplicate platform rule: ' + rule.id);
    ruleIds.add(rule.id);
    need(RULE_SOURCE_STATUSES.includes(rule.sourceStatus), 'Invalid rule sourceStatus: ' + rule.id);
    if (rule.sourceStatus === 'official') {
      need(isPublicSource(rule.sourceUrl) && dateString(rule.checkedAt), 'Official rules need sourceUrl and checkedAt: ' + rule.id);
      need(notInFuture(rule.checkedAt), 'checkedAt is in the future: ' + rule.id);
    }
    if (rule.measurement != null) {
      need(rule.measurement === CODE_POINT_MEASUREMENT && Number.isSafeInteger(rule.limit) && rule.limit >= 1,
        'Invalid measurement or limit: ' + rule.id);
    }
  }
  return {
    version: VERSION,
    article: { id: article.id, platform: article.platform, format: article.format, audience: article.audience, blocks },
    reference: activeReference ? { id: reference.id, blocks: refBlocks } : null,
    criteria, platformRules, requiredGates: REQUIRED_GATES.slice(),
    soul: nonempty(input.soul) ? input.soul : null,
    agentInstructions: AGENT_INSTRUCTIONS.slice()
  };
}

export function score(input) {
  const job = prepare(input);
  const { judgments = {}, gateFindings = {}, platformFindings = {} } = input;
  for (const [name, value] of Object.entries({ judgments, gateFindings, platformFindings })) {
    need(isObject(value), name + ' must be an object');
  }
  const rejectExtra = (findings, ids, type) => {
    const allowed = new Set(ids);
    for (const id of Object.keys(findings)) need(allowed.has(id), 'Unexpected ' + type + ' ID: ' + id);
  };
  rejectExtra(judgments, job.criteria.map(x => x.id), 'criterion');
  rejectExtra(gateFindings, REQUIRED_GATES, 'gate');
  rejectExtra(platformFindings, job.platformRules.map(x => x.id), 'platform rule');
  const items = job.criteria.map(c => {
    const finding = Object.hasOwn(judgments, c.id) ? judgments[c.id] : { verdict: 'unknown', reason: 'No assessment supplied.' };
    need(isObject(finding) && Object.hasOwn(VERDICTS, finding.verdict) && nonempty(finding.reason), 'Invalid judgment: ' + c.id);
    const requiresEvidence = finding.verdict === 'met' || finding.verdict === 'partial';
    const evidence = finding.evidence ?? [];
    checkEvidence(evidence, job.article.blocks, c.id, requiresEvidence);
    const factor = VERDICTS[finding.verdict];
    return { id: c.id, group: c.group, max: c.max, verdict: finding.verdict, points: factor === null ? null : round(factor * c.max),
      reason: finding.reason, evidence };
  });
  const blockers = REQUIRED_GATES.map(id => readGate(id, own(gateFindings, id), REVIEW_STATES, job.article.blocks));
  const ruleResults = job.platformRules.map(rule => {
    if (rule.sourceStatus !== 'official') return { id: rule.id, state: 'unknown', reason: 'Rule source not verified.' };
    if (rule.measurement === CODE_POINT_MEASUREMENT) {
      const count = countCodePoints(input.article.text);
      return { id: rule.id, state: count > rule.limit ? 'fail' : 'pass', reason: 'Measured ' + count + ' Unicode code points; limit ' + rule.limit + '.',
        measured: count, limit: rule.limit, sourceUrl: rule.sourceUrl, checkedAt: rule.checkedAt };
    }
    return { ...readGate(rule.id, own(platformFindings, rule.id), GATE_STATES, job.article.blocks),
      sourceUrl: rule.sourceUrl, checkedAt: rule.checkedAt };
  });
  const groupTotals = Object.fromEntries(GROUPS.map(group => {
    const lines = items.filter(x => x.group === group);
    if (!lines.length) return [group, { status: 'not_applicable', max: 0, earned: null, unresolvedMax: 0 }];
    const max = lines.reduce((sum, x) => sum + x.max, 0);
    const earned = round(lines.reduce((sum, x) => sum + (x.points ?? 0), 0));
    const unresolvedMax = lines.filter(x => x.points === null).reduce((sum, x) => sum + x.max, 0);
    return [group, { status: unresolvedMax ? 'provisional' : 'scored', max, earned, unresolvedMax }];
  }));
  const max = items.reduce((sum, x) => sum + x.max, 0);
  const earned = round(items.reduce((sum, x) => sum + (x.points ?? 0), 0));
  const unresolvedMax = items.filter(x => x.points === null).reduce((sum, x) => sum + x.max, 0);
  const states = [...blockers, ...ruleResults].map(x => x.state);
  const scoredApplicableRules = ruleResults.some(x => x.state === 'pass' || x.state === 'fail');
  const publication = states.includes('fail') ? 'blocked' :
    (!scoredApplicableRules || states.includes('unknown')) ? 'needs_review' : 'passes_checked_rules';
  return { version: VERSION, articleId: job.article.id, platform: job.article.platform, referenceId: job.reference?.id ?? null,
    assessment: { ...ASSESSMENT },
    quality: { status: unresolvedMax ? 'provisional' : 'scored', earned, max, unresolvedMax, groups: groupTotals },
    publication, blockers, platformRules: ruleResults, items,
    evidenceWarnings: evidenceWarnings(items, { short: SHORT_QUOTE, reused: REUSED_QUOTE }),
    styleReview: job.soul ? readGate('soul', input.styleReview, REVIEW_STATES, job.article.blocks) : null,
    needsWork: items.filter(x => x.verdict === 'missing' || x.verdict === 'partial')
      .sort((a, b) => (b.max - b.points) - (a.max - a.points)).slice(0, NEEDS_WORK_LIMIT).map(x => x.id) };
}

export function aggregate(reports) {
  const byPlatformAndMax = new Map();
  for (const row of reports) {
    const key = row.platform + '/' + row.quality.max;
    const bucket = byPlatformAndMax.get(key) ?? { platform: row.platform, max: row.quality.max, count: 0,
      scored: 0, provisional: 0, blocked: 0, needsReview: 0, sum: 0 };
    bucket.count++;
    if (row.publication === 'blocked') bucket.blocked++;
    if (row.publication === 'needs_review') bucket.needsReview++;
    if (row.quality.status === 'scored') { bucket.scored++; bucket.sum += row.quality.earned; }
    else bucket.provisional++;
    byPlatformAndMax.set(key, bucket);
  }
  return [...byPlatformAndMax.values()].map(({ sum, ...bucket }) => ({
    ...bucket, meanScored: bucket.scored ? round(sum / bucket.scored) : null
  }));
}

export function runCLI(args) {
  const [mode, file] = args;
  need(args.length === 2 && ['prepare', 'score', 'batch'].includes(mode),
    'Usage: node scripts/score-article.mjs <prepare|score|batch> <input.json|->');
  const value = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  if (mode === 'prepare') return prepare(value);
  if (mode === 'score') return score(value);
  need(Array.isArray(value), 'Batch input must be a JSON array');
  const reports = value.map((row, index) => {
    try { return score(row); } catch (error) { throw new Error('Batch row ' + (index + 1) + ': ' + error.message); }
  });
  return { reports, summary: aggregate(reports) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(runCLI(process.argv.slice(2)), null, 2) + '\n'); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
