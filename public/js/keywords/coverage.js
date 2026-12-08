import { words } from './analysis.js';

export const coverageFields = ['title', 'description', 'headings', 'body'];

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
