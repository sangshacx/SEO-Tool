const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 16 * 1024 * 1024;
const MAX_WORKSHEET_ROWS = 1000;
const MAX_PLAN_KEYWORDS = 100;

const HEADERS = new Map([
  ["keyword", "keyword"], ["关键词", "keyword"], ["market scope", "market"],
  ["location code", "location"], ["language code", "language"],
]);
const keywordKey = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function prepareContentXlsxImport(matrix, scope, existing) {
  const [header, ...rows] = matrix;
  if (rows.length > MAX_WORKSHEET_ROWS) throw new Error("ROW_LIMIT");
  const indexes = new Map();
  for (const [index, value] of (header ?? []).entries()) {
    const field = HEADERS.get(keywordKey(value).replaceAll("_", " "));
    if (!field) continue;
    if (indexes.has(field)) throw new Error("DUPLICATE_HEADER");
    indexes.set(field, index);
  }
  if (!indexes.has("keyword")) throw new Error("MISSING_HEADER");
  const result = { keywords: [], duplicates: 0, mismatched: 0, invalid: 0 };
  const known = new Set(existing.map(item => keywordKey(item.keyword)));
  for (const row of rows) {
    if (!row.some(value => value != null && value !== "")) continue;
    const field = name => row[indexes.get(name)];
    const market = keywordKey(field("market"));
    const location = keywordKey(field("location"));
    const language = keywordKey(field("language"));
    if ((market && market !== scope.key) || (location && location !== String(scope.location_code)) ||
        (language && language !== scope.language_code)) {
      result.mismatched++;
      continue;
    }
    const value = field("keyword");
    const keyword = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (!keyword || keyword.length > 80) {
      result.invalid++;
      continue;
    }
    const key = keywordKey(keyword);
    if (known.has(key)) {
      result.duplicates++;
      continue;
    }
    known.add(key);
    result.keywords.push(keyword);
  }
  if (result.keywords.length && existing.length + result.keywords.length > MAX_PLAN_KEYWORDS) {
    throw new Error("PLAN_LIMIT");
  }
  return result;
}

// Adapted from the V2 keyword workbench. Validate archive bounds before handing
// a workbook to the local reader.
export function validateContentWorkbook(bytes) {
  const view = new DataView(bytes);
  const invalid = () => { throw new Error("INVALID_WORKBOOK"); };
  const lowerBound = Math.max(0, view.byteLength - 65557);
  let end = view.byteLength - 22;
  for (; end >= lowerBound; end--) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
  }
  if (end < lowerBound) invalid();
  const count = view.getUint16(end + 10, true);
  const directory = view.getUint32(end + 16, true);
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) ||
      view.getUint16(end + 8, true) !== count || !count || count > 300 ||
      directory + view.getUint32(end + 12, true) !== end) invalid();
  let offset = directory;
  let expanded = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) invalid();
    const method = view.getUint16(offset + 10, true);
    const packedSize = view.getUint32(offset + 20, true);
    const unpackedSize = view.getUint32(offset + 24, true);
    const local = view.getUint32(offset + 42, true);
    if ((view.getUint16(offset + 8, true) & 1) || view.getUint16(offset + 34, true) ||
        (method !== 0 && method !== 8) || local + 30 > directory ||
        view.getUint32(local, true) !== 0x04034b50 || view.getUint16(local + 8, true) !== method) invalid();
    const dataOffset = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (dataOffset + packedSize > directory || (method === 0 && packedSize !== unpackedSize)) invalid();
    expanded += unpackedSize;
    if (expanded > MAX_UNPACKED_BYTES) throw new Error("FILE_LIMIT");
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  if (offset !== end) invalid();
}

export async function readContentWorkbook(file, sheet, scope, existing) {
  if (!/\.xlsx$/i.test(file?.name ?? "")) throw new Error("INVALID_FILE");
  if (file.size > MAX_FILE_BYTES) throw new Error("FILE_LIMIT");
  if (!Number.isInteger(sheet) || sheet < 1 || sheet > 255) throw new Error("INVALID_SHEET");
  const bytes = await file.arrayBuffer();
  validateContentWorkbook(bytes);
  const worker = new Worker(new URL("./v2-content-xlsx-worker.js", import.meta.url), { type: "module" });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("WORKBOOK_TIMEOUT")), 12000);
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.result);
      worker.onerror = () => reject(new Error("INVALID_WORKBOOK"));
      worker.postMessage({ bytes, sheet, scope, existing: existing.map(({ keyword }) => ({ keyword })) }, [bytes]);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
