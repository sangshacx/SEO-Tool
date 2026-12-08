import { parseCsv } from '../keywords/csv.js';
import { decodeCsv } from '../keywords/files.js';
import { OBSERVATION_COLUMNS } from './observations.js';
import { EVIDENCE_COLUMNS } from './evidence.js';

export async function geoCsv(file, kind) {
  if (!file) return [];
  if (!/\.csv$/iu.test(file.name)) throw new Error('INVALID_FILE');
  if (file.size > 2 * 1024 * 1024) throw new Error('FILE_LIMIT');
  const [head, ...rows] = parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
  const columns = kind === 'samples' ? OBSERVATION_COLUMNS : EVIDENCE_COLUMNS;
  const required = kind === 'samples' ? OBSERVATION_COLUMNS.slice(0, 5) : ['url'];
  const fields = (head ?? []).map(value => value.replace(/^\uFEFF/u, '').trim().toLowerCase());
  if (required.some(field => !fields.includes(field))) throw new Error(kind === 'samples' ? 'SAMPLE_HEADER' : 'PAGE_HEADER');
  if (columns.some(field => fields.indexOf(field) !== fields.lastIndexOf(field))) throw new Error('DUPLICATE_HEADER');
  const indexes = columns.map(field => [field, fields.indexOf(field)]);
  return rows.map(row => Object.fromEntries(indexes.map(([field, index]) => [field, row[index] ?? ''])));
}
