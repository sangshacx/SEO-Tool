import { parseCsv } from '../keywords/csv.js';
import { decodeCsv } from '../keywords/files.js';
import { PAGE_COLUMNS, MAX_PAGES } from './strategy.js';

export async function readStrategyCsv(file) {
  if (!file) return [];
  if (!/\.csv$/iu.test(file.name)) throw new Error('INVALID_FILE');
  if (file.size > 2 * 1024 * 1024) throw new Error('FILE_LIMIT');
  return parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
}

export function pageRecords(matrix) {
  if (!matrix.length) return [];
  const [headers, ...rows] = matrix;
  if (rows.length > MAX_PAGES) throw new Error('PAGE_LIMIT');
  const names = headers.map(value => value.replace(/^\uFEFF/u, '').trim().toLowerCase());
  if (!names.includes('url')) throw new Error('PAGE_HEADER');
  if (PAGE_COLUMNS.some(field => names.indexOf(field) !== names.lastIndexOf(field))) throw new Error('DUPLICATE_HEADER');
  const map = PAGE_COLUMNS.map(field => [field, names.indexOf(field)]);
  return rows.map(row => Object.fromEntries(map.map(([field, index]) => [field, row[index] ?? ''])));
}
