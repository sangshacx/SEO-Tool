export const MAX_ROWS = 5000;
export const columns = ['keyword', 'language', 'country', 'volume', 'cpc', 'kd', 'source', 'date', 'serp', 'page'];
const segmenters = new Map();
const normalize = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
const fold = value => normalize(value).toLowerCase().replaceAll('ς', 'σ').replaceAll('ß', 'ss');

export function words(text, language) {
  const locale = language || 'und';
  if (!segmenters.has(locale)) segmenters.set(locale, new Intl.Segmenter(locale, { granularity: 'word' }));
  return Array.from(segmenters.get(locale).segment(fold(text)))
    .filter(part => part.isWordLike).map(part => part.segment);
}

function dateOnly(value) {
  const text = value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : normalize(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : '';
}

function canonicalUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

function validPage(value) {
  const text = normalize(value);
  if (!text || text.length > 2048) return '';
  return text.startsWith('/') && !text.startsWith('//') && !text.includes('\\') ? text : canonicalUrl(text);
}

export function normalizeRows(input, defaults = {}) {
  if (input.length > MAX_ROWS) throw new Error('ROW_LIMIT');
  const unique = new Map();
  let duplicates = 0;
  let incomplete = 0;
  let skipped = 0;
  for (const raw of input) {
    const keyword = normalize(raw.keyword);
    if (!keyword || keyword.length > 255) { skipped++; continue; }
    const suppliedLanguage = normalize(raw.language || defaults.language).toLowerCase();
    const language = /^(?:[a-z]{2,3})(?:-[a-z]{2,4})?$/.test(suppliedLanguage) ? suppliedLanguage : '';
    const suppliedCountry = normalize(raw.country).toUpperCase();
    const country = /^[A-Z]{2}$/.test(suppliedCountry) ? suppliedCountry : '';
    const source = normalize(raw.source).slice(0, 120);
    const date = dateOnly(raw.date);
    const row = { keyword, language, country, source, date, page: validPage(raw.page) };
    row.serp = [...new Set(String(raw.serp ?? '').slice(0, 24000).split(/[\s|]+/u).map(canonicalUrl).filter(Boolean))].slice(0, 10);
    for (const field of ['volume', 'cpc', 'kd']) {
      const text = normalize(raw[field]);
      const number = /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
      const valid = Number.isFinite(number) && (field !== 'volume' || Number.isSafeInteger(number)) &&
        (field !== 'kd' || number <= 100);
      row[field] = country && source && date && valid ? number : null;
      if (text && row[field] === null) incomplete++;
    }
    const key = JSON.stringify([fold(keyword), language, country]);
    const current = unique.get(key);
    if (current) duplicates++;
    const hasMetrics = item => ['volume', 'kd', 'cpc'].some(field => item[field] !== null);
    if (!current || (hasMetrics(row) && (!hasMetrics(current) || row.date > current.date))) unique.set(key, row);
  }
  return { rows: [...unique.values()], duplicates, incomplete, skipped };
}

const rules = {
  transactional: /(?:\b(?:buy|order|book|purchase|quote|comprar|acheter|kaufen|bestellen|preço|comprar)\b|购买|下单|询价|予約|購入)/iu,
  commercial: /(?:\b(?:best|review|reviews|compare|vs|price|supplier|mejor|comparar|avis|comparatif|vergleich|beste)\b|推荐|对比|哪家|价格|供应商|比較|おすすめ)/iu,
  informational: /(?:\b(?:how|what|why|when|guide|tutorial|definition|cómo|como|qué|pourquoi|comment|was|wie)\b|如何|怎么|什么|教程|指南|とは|方法)/iu,
  navigational: /(?:\b(?:login|sign in|official site|website|connexion|anmelden)\b|登录|官网|ログイン)/iu
};

export function classifyIntent(text) {
  return Object.entries(rules).find(([, rule]) => rule.test(text))?.[0] ?? 'unknown';
}

function groups(rows, field, threshold, prefix) {
  const anchors = [];
  const index = new Map();
  return rows.map(row => {
    const items = new Set(row[field]);
    if (!items.size) return '';
    const scope = JSON.stringify([row.country, row.language]);
    const overlap = new Map();
    for (const item of items) {
      const candidates = index.get(scope + item);
      if (!candidates) continue;
      for (const candidate of candidates) {
        overlap.set(candidate, (overlap.get(candidate) ?? 0) + 1);
      }
    }
    let match = null;
    let best = threshold;
    for (const [candidate, shared] of overlap) {
      const score = shared / (anchors[candidate] + items.size - shared);
      if (score >= best && (match === null || score > best || candidate < match)) {
        best = score;
        match = candidate;
      }
    }
    if (match !== null) return prefix + (match + 1);
    const id = anchors.push(items.size) - 1;
    for (const item of items) {
      const key = scope + item;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(id);
    }
    return prefix + (id + 1);
  });
}

export function analyze(rows) {
  const prepared = rows.map(row => {
    const tokens = words(row.keyword, row.language);
    const intent = classifyIntent(row.keyword);
    return { ...row, tokens, intent, longTail: tokens.length >= 4,
      value: ({ transactional: 'high', commercial: 'medium', navigational: 'medium', informational: 'low' })[intent] ?? 'unknown' };
  });
  const topics = groups(prepared, 'tokens', 0.5, 'T');
  const serp = groups(prepared, 'serp', 0.3, 'S');
  return prepared.map((row, index) => ({ ...row, topic: topics[index], serpGroup: serp[index] }));
}

export function frequency(rows, size) {
  if (!Number.isInteger(size) || size < 1 || size > 5) return [];
  const counts = new Map();
  for (const { tokens } of rows) {
    const seen = new Set();
    for (let i = 0; i <= tokens.length - size; i++) {
      const phrase = tokens.slice(i, i + size).join(' ');
      const row = counts.get(phrase) ?? { phrase, count: 0, keywords: 0 };
      row.count++;
      if (!seen.has(phrase)) row.keywords++;
      seen.add(phrase);
      counts.set(phrase, row);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
}

export { validPage };
