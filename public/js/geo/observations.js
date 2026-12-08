export const OBSERVATION_COLUMNS = ['engine','prompt','market','language','observed_at','answer','citations','citations_status','source'];
export const MAX_OBSERVATIONS = 1500;
export const clean = (value, max) => String(value ?? '').normalize('NFKC').trim().slice(0, max);
const fold = value => clean(value, 24000).toLowerCase().replace(/\s+/gu, ' ');
export const list = value => String(value ?? '').split(/[|\r\n]+/u).map(value => value.trim()).filter(Boolean);
const NUMBER_OR_LETTER = /\p{L}|\p{N}/u;
const NO_SPACES = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const END_WITHOUT_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]$/u;

export function canonicalUrl(value) {
  if (String(value ?? '').length > 2048) return '';
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

export function brandDomain(input) {
  const raw = clean(input, 255).toLowerCase();
  if (!raw || /[\s/@:#?\\]/u.test(raw)) return '';
  const url = canonicalUrl('https://' + raw.replace(/\.$/u, ''));
  const host = url ? new URL(url).hostname.replace(/^www\./u, '') : '';
  return /\.[a-z]{2,}$|\.[a-z0-9-]+$/u.test(host) && !/^[\d.]+$/u.test(host) ? host : '';
}

function hostMatches(host, domain) { return host === domain || host.endsWith('.' + domain); }

export function brandProfiles(primary, competitors = []) {
  if (competitors.length > 10) throw new Error('BRAND_LIMIT');
  const rows = [primary, ...competitors].map((brand, index) => {
    const name = clean(brand.name, 100);
    const domain = brandDomain(brand.domain);
    if (!name || !domain) throw new Error('INVALID_BRAND');
    return { id: index, name, domain, aliases: [...new Set([name, ...list(brand.aliases).slice(0, 12)].map(fold))]
      .filter(alias => alias && alias.length <= 100) };
  });
  const names = new Set();
  for (const [index, row] of rows.entries()) {
    if (row.aliases.some(alias => names.has(alias)) ||
        rows.slice(0, index).some(other => hostMatches(row.domain, other.domain) || hostMatches(other.domain, row.domain))) {
      throw new Error('DUPLICATE_BRAND');
    }
    for (const alias of row.aliases) names.add(alias);
  }
  return rows;
}

export function phrasePresent(text, phrase) {
  return termPresent(fold(text), fold(phrase));
}

function termPresent(normalized, term) {
  if (!term) return false;
  const leftBoundary = !NO_SPACES.test(term) && NUMBER_OR_LETTER.test(term[0]);
  const rightBoundary = !END_WITHOUT_SPACES.test(term) && NUMBER_OR_LETTER.test(term.at(-1));
  let start = normalized.indexOf(term);
  while (start !== -1) {
    if ((!leftBoundary || !NUMBER_OR_LETTER.test(normalized[start - 1] ?? '')) &&
        (!rightBoundary || !NUMBER_OR_LETTER.test(normalized[start + term.length] ?? ''))) return true;
    start = normalized.indexOf(term, start + term.length);
  }
  return false;
}

function observedDate(value) {
  const raw = clean(value, 40);
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/u.exec(raw);
  if (!match) return '';
  const day = new Date(match[1]);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1] ||
      !Number.isFinite(Date.parse(raw))) return '';
  return raw;
}

export function normalizeObservations(input) {
  if (input.length > MAX_OBSERVATIONS) throw new Error('ROW_LIMIT');
  const rows = [];
  const seen = new Set();
  let skipped = 0;
  let duplicates = 0;
  let ignoredUrls = 0;
  for (const row of input) {
    const engine = clean(row.engine, 80);
    const prompt = clean(row.prompt, 2000);
    const market = clean(row.market, 16).toUpperCase();
    const language = clean(row.language, 20).toLowerCase();
    const observedAt = observedDate(row.observed_at);
    const answer = clean(row.answer, 24000);
    const source = clean(row.source, 250);
    const suppliedCitations = list(row.citations);
    const rawCitations = suppliedCitations.slice(0, 100);
    const urls = rawCitations.map(canonicalUrl).filter(Boolean);
    ignoredUrls += rawCitations.length - urls.length;
    const citations = [...new Set(urls)];
    const capture = clean(row.citations_status, 20).toLowerCase();
    if (!engine || !prompt || !observedAt || !/^[A-Z]{2}$/u.test(market) || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/u.test(language) ||
        (!answer && !citations.length && capture !== 'captured')) { skipped++; continue; }
    const citationCoverage = capture === 'partial' || suppliedCitations.length > rawCitations.length || urls.length < rawCitations.length ? 'partial'
      : capture === 'captured' ? 'captured' : citations.length ? 'partial' : 'unknown';
    const key = JSON.stringify([fold(engine), prompt, market, language, observedAt, answer, citations.slice().sort(), citationCoverage]);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    rows.push({ id: 'S' + (rows.length + 1), engine, prompt, market, language, observedAt, answer, source, citations, citationCoverage });
  }
  return { rows, skipped, duplicates, ignoredUrls };
}

export function annotateObservations(rows, brands, entities = []) {
  const terms = [...new Set(entities.map(value => clean(value, 100)).filter(Boolean))].slice(0, 30);
  const normalizedTerms = terms.map(term => [term, fold(term)]);
  return rows.map(row => {
    const answer = fold(row.answer);
    return {
      ...row,
      mentions: answer ? brands.filter(brand => brand.aliases.some(alias => termPresent(answer, alias))).map(brand => brand.id) : [],
      entities: answer ? normalizedTerms.filter(([, key]) => termPresent(answer, key)).map(([term]) => term) : [],
      citations: row.citations.map(url => {
        const domain = new URL(url).hostname.replace(/^www\./u, '');
        return { url, domain, brand: brands.find(brand => hostMatches(domain, brand.domain))?.id ?? null };
      })
    };
  });
}

export function summarize(rows, brands) {
  const answerSamples = rows.filter(row => row.answer).length;
  const citationSamples = rows.filter(row => row.citationCoverage === 'captured').length;
  const citationSources = new Map();
  for (const row of rows) for (const citation of row.citations) {
    if (!citationSources.has(citation.url)) citationSources.set(citation.url, { ...citation, samples: new Set() });
    citationSources.get(citation.url).samples.add(row.id);
  }
  const comparison = brands.map(brand => {
    const mentions = rows.filter(row => row.mentions.includes(brand.id)).length;
    const citations = rows.filter(row => row.citations.some(citation => citation.brand === brand.id));
    const captured = citations.filter(row => row.citationCoverage === 'captured').length;
    return { id: brand.id, brand: brand.name, mentions, answerSamples, citationSamples,
      citationObservations: citations.length, capturedCitationHits: captured,
      mentionRate: answerSamples ? mentions / answerSamples : null,
      citationRate: citationSamples ? captured / citationSamples : null };
  });
  const sources = [...citationSources.values()].map(({ samples, ...source }) => ({ ...source, samples: [...samples] }))
    .sort((a, b) => b.samples.length - a.samples.length || a.url.localeCompare(b.url));
  return { samples: rows.length, answerSamples, citationSamples, comparison, sources };
}
