import { parseCsv, records } from './csv.js';
import { MAX_ROWS } from './analysis.js';

const MAX_FILE = 2 * 1024 * 1024;
const MAX_UNPACKED = 16 * 1024 * 1024;

export function decodeCsv(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be', { fatal: true }).decode(bytes);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function checkWorkbook(buffer) {
  const view = new DataView(buffer);
  const fail = () => { throw new Error('INVALID_XLSX'); };
  // Reject ZIP64, split archives and excessive declared expansion before parsing.
  let end = view.byteLength - 22;
  for (; end >= Math.max(0, view.byteLength - 65557); end--) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
  }
  if (end < Math.max(0, view.byteLength - 65557)) fail();
  const count = view.getUint16(end + 10, true);
  const endDisk = view.getUint16(end + 4, true) || view.getUint16(end + 6, true);
  let offset = view.getUint32(end + 16, true);
  if (endDisk || !count || count > 300 || offset + view.getUint32(end + 12, true) !== end) fail();
  let size = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) fail();
    size += view.getUint32(offset + 24, true);
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
    if (size > MAX_UNPACKED) throw new Error('FILE_LIMIT');
  }
  if (offset !== end) fail();
}

export async function importFile(file) {
  if (file.size > MAX_FILE) throw new Error('FILE_LIMIT');
  if (/\.csv$/i.test(file.name)) {
    const text = decodeCsv(new Uint8Array(await file.arrayBuffer()));
    return records(parseCsv(text, MAX_ROWS));
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('INVALID_FILE');
  const bytes = await file.arrayBuffer();
  checkWorkbook(bytes);
  const worker = new Worker(new URL('./xlsx-worker.js', import.meta.url), { type: 'module' });
  try {
    const matrix = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('INVALID_XLSX')), 12000);
      worker.onmessage = ({ data }) => {
        clearTimeout(timer);
        if (data.error) reject(new Error(data.error));
        else resolve(data.matrix);
      };
      worker.onerror = () => {
        clearTimeout(timer);
        reject(new Error('INVALID_XLSX'));
      };
      worker.postMessage({ bytes, maxRows: MAX_ROWS + 1 }, [bytes]);
    });
    return records(matrix);
  } finally { worker.terminate(); }
}

export async function makeXlsx(matrix) {
  const { writeSheet } = await import('../vendor/keyword-xlsx.js');
  const cells = matrix.map(row => row.map(value => {
    if (value == null || value === '') return null;
    return { type: typeof value === 'number' ? Number : String, value };
  }));
  return writeSheet(cells).toBlob();
}
