import { brandDomain, canonicalUrl, clean, list, phrasePresent } from './observations.js';

export const EVIDENCE_COLUMNS = ['url', 'title', 'text', 'author', 'updated_at', 'evidence_urls', 'jsonld'];
export const SCORE_VERSION = 'geo-evidence-v1';

function validDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
  const date = new Date(text);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

export function inspectJsonLd(text) {
  if (!text?.trim()) return { status: 'missing', types: [] };
  if (text.length > 64000) return { status: 'limit', types: [] };
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { return { status: 'invalid', types: [] }; }
  if (!parsed || typeof parsed !== 'object') return { status: 'invalid', types: [] };
  const queue = Array.isArray(parsed) ? [...parsed] : [parsed];
  const types = new Set();
  let context = false;
  let count = 0;
  let typedEntities = 0;
  while (queue.length && count < 1000) {
    const item = queue.pop();
    count++;
    if (!item || typeof item !== 'object') continue;
    const declaredTypes = [item['@type'] ?? []].flat().filter(value =>
      typeof value === 'string' && /^[\p{L}][\p{L}\p{N}_.:-]{0,79}$/u.test(value));
    if (declaredTypes.length) typedEntities++;
    declaredTypes.forEach(type => types.add(type));
    const contexts = [item['@context'] ?? []].flat();
    if (contexts.some(value => /^https?:\/\/schema\.org\/?$/iu.test(typeof value === 'string' ? value
      : typeof value?.['@vocab'] === 'string' ? value['@vocab'] : ''))) context = true;
    for (const child of Object.values(item)) {
      if (Array.isArray(child)) queue.push(...child.slice(0, 1001));
      else if (child && typeof child === 'object') queue.push(child);
    }
  }
  const status = queue.length ? 'limit' : types.size && context ? 'recognized' : 'review';
  return { status, types: [...types].slice(0, 40), typedEntities };
}

function relatedHost(url, brand) {
  const host = new URL(url).hostname;
  return host === brand || host.endsWith('.' + brand);
}

export function evidenceReview(input, domain, terms = [], today = new Date().toISOString().slice(0, 10)) {
  if (input.length > 300) throw new Error('PAGE_LIMIT');
  const brand = brandDomain(domain);
  const seen = new Set();
  const pages = [];
  let skipped = 0;
  const expected = [...new Set(terms.map(term => clean(term, 100)).filter(Boolean))].slice(0, 30);
  for (const row of input) {
    const url = canonicalUrl(row.url);
    if (!brand || !url || !relatedHost(url, brand) || seen.has(url)) { skipped++; continue; }
    seen.add(url);
    const title = clean(row.title, 250);
    const text = clean(row.text, 24000);
    const author = clean(row.author, 200);
    const updated = clean(row.updated_at, 40);
    const validUpdate = validDay(updated) && updated <= today;
    const references = [...new Set(list(row.evidence_urls).slice(0, 100).map(canonicalUrl).filter(Boolean))].filter(value => value !== url);
    const external = references.filter(link => !relatedHost(link, brand));
    const structured = inspectJsonLd(String(row.jsonld ?? ''));
    const found = expected.filter(term => phrasePresent(title + ' ' + text, term));
    const checks = [
      { key: 'author', pass: Boolean(author) },
      { key: 'date', pass: validUpdate },
      { key: 'evidence', pass: references.length > 0 },
      { key: 'schema', pass: structured.status === 'recognized' }
    ];
    if (expected.length) checks.push({ key: 'entities', pass: found.length === expected.length });
    pages.push({
      url, title, author, updated, references, external, structured, found,
      missing: expected.filter(term => !found.includes(term)), checks,
      score: Math.round(100 * checks.filter(check => check.pass).length / checks.length),
      scoreVersion: SCORE_VERSION
    });
  }
  return { pages, skipped };
}

export function recommendations(observations, comparison, pages) {
  const known = new Set(pages.map(page => page.url));
  const own = comparison[0];
  const suggestions = [];
  if (!own.answerSamples || !own.citationSamples) suggestions.push({ key: 'sample', evidence: [], kind: 'recommendation' });
  const competitorOnly = observations.filter(row => row.answer && !row.mentions.includes(0) && row.mentions.some(id => id !== 0));
  if (competitorOnly.length) suggestions.push({ key: 'competitor', evidence: competitorOnly.map(row => row.id), kind: 'recommendation' });
  for (const page of pages) {
    const pending = page.checks.filter(check => !check.pass).map(check => check.key);
    if (pending.length) suggestions.push({ key: 'page', url: page.url, evidence: pending, kind: 'recommendation' });
  }
  const unknown = [...new Set(observations.flatMap(row => row.citations
    .filter(citation => citation.brand === 0 && !known.has(citation.url)).map(citation => citation.url)))];
  if (unknown.length) suggestions.push({ key: 'missingPage', evidence: unknown, kind: 'recommendation' });
  return suggestions;
}
