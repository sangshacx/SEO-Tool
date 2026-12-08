import { words } from './analysis.js';

export const coverageFields = ['title', 'description', 'headings', 'body'];

export function normalizeCoverageUrl(input) {
  let text = input.replace(/[\u200B\u2060\uFEFF]/gu, '').trim();
  if (!text) return '';
  text = text.replace(/^https[:：]?[／/]{2}/iu, 'https://');
  if (!/^[a-z][a-z0-9+.-]*:/iu.test(text) && /^[^/?#:\s]+\.[^/?#:\s]+(?:[/?#]|$)/u.test(text)) {
    text = 'https://' + text;
  }
  if (!/^https:\/\//iu.test(text) || /[\s\\]/u.test(text)) return '';
  try {
    const url = new URL(text);
    if (!url.hostname.includes('.') || url.username || url.password || url.port) return '';
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

export function keywordCoverage(rows, fields) {
  const byLanguage = new Map();
  return rows.map(row => {
    const language = row.language;
    if (!byLanguage.has(language)) {
      byLanguage.set(language, coverageFields.map(field => ({
        field,
        provided: Boolean(fields[field]?.trim()),
        segments: (fields[field] ?? '').split(/\r?\n/u)
          .map(text => ' ' + words(text, language).join(' ') + ' ')
      })));
    }
    const phrase = ' ' + row.tokens.join(' ') + ' ';
    const locations = byLanguage.get(language).map(({ provided, segments }) =>
      provided ? row.tokens.length > 0 && segments.some(text => text.includes(phrase)) : null);
    return { keyword: row.keyword, country: row.country, language, page: row.page,
      ...Object.fromEntries(coverageFields.map((field, index) => [field, locations[index]])) };
  });
}

const reviewOrder = { fetchFailed: 0, coverageGap: 1, reviewTitle: 2, checkEvidence: 3, keepCoverage: 4 };

export function sortChecklists(rows) {
  return rows.sort((a, b) => reviewOrder[a.action] - reviewOrder[b.action]);
}

export function coverageChecklist(rows, fields, { url = '', checkedAt = new Date().toISOString(), failed = false } = {}) {
  return sortChecklists(keywordCoverage(rows, fields).map((row, index) => {
    let action = 'checkEvidence';
    if (row.title || row.headings) action = 'keepCoverage';
    else if (rows[index].tokens.length && row.title === false && row.headings === false) {
      if (row.body || row.description) action = 'reviewTitle';
      else if (row.body === false) action = 'coverageGap';
    }
    return { ...row, action: failed ? 'fetchFailed' : action, url, checkedAt };
  }));
}
