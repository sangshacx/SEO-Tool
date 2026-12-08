import { columns, MAX_ROWS } from './analysis.js';

export function parseCsv(text, maxRows = 1500) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const finish = () => {
    row.push(cell);
    cell = '';
    closed = false;
    if (row.some(value => value.trim())) rows.push(row);
    row = [];
    if (rows.length > maxRows + 1) throw new Error('ROW_LIMIT');
  };
  for (let i = 0; i < text.length; i++) {
    const value = text[i];
    if (quoted) {
      if (value !== '"') cell += value;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (value === ',') {
      row.push(cell);
      cell = '';
      closed = false;
    } else if (value === '\n' || value === '\r') {
      if (value === '\r' && text[i + 1] === '\n') i++;
      finish();
    } else if (value === '"' && !cell && !closed) {
      quoted = true;
    } else {
      if (closed || value === '"') throw new Error('INVALID_CSV');
      cell += value;
    }
  }
  if (quoted) throw new Error('INVALID_CSV');
  finish();
  return rows;
}

const aliases = {
  '关键词': 'keyword', '语言': 'language', '国家': 'country', '市场': 'country', '搜索量': 'volume',
  '难度': 'kd', '来源': 'source', '查询日期': 'date', '日期': 'date', '页面': 'page',
  'search volume': 'volume', 'search_volume': 'volume', 'keyword difficulty': 'kd',
  'keyword_difficulty': 'kd', 'target_page': 'page', 'queried_at': 'date', 'market': 'country'
};

export function records(matrix) {
  const [header, ...rows] = matrix;
  if (!header) throw new Error('EMPTY');
  if (rows.length > MAX_ROWS) throw new Error('ROW_LIMIT');
  const fields = header.map(value => {
    const key = String(value ?? '').replace(/^\uFEFF/u, '').normalize('NFKC').trim().toLowerCase();
    return Object.hasOwn(aliases, key) ? aliases[key] : key;
  });
  if (!fields.includes('keyword')) throw new Error('MISSING_HEADER');
  const indexes = columns.map(field => [field, fields.indexOf(field)]);
  if (indexes.some(([field, index]) => index !== fields.lastIndexOf(field))) throw new Error('DUPLICATE_HEADER');
  return rows.filter(row => row.some(value => value != null && value !== '')).map(row =>
    Object.fromEntries(indexes.map(([field, index]) => [field, row[index]])));
}
