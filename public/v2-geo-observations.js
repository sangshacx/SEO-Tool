export const GEO_COLUMNS = ["engine", "prompt", "market", "language", "observed_at", "answer", "citations", "citations_status", "source"];
const MAX_ROWS = 1500;
export const MAX_GEO_FILE = 2 * 1024 * 1024;

// Adapted from the CSV reader and GEO observation rules in PR #5.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
  };
  const endRow = () => {
    endCell();
    if (row.some(value => value.trim())) rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS + 1) throw new Error("ROW_LIMIT");
  };
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') cell += character;
      else if (text[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (character === ",") {
      endCell();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index++;
      endRow();
    } else if (character === '"' && !cell && !closed) {
      quoted = true;
    } else {
      if (closed || character === '"') throw new Error("INVALID_CSV");
      cell += character;
    }
  }
  if (quoted) throw new Error("INVALID_CSV");
  endRow();
  return rows;
}

function observedDate(value) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/u.exec(value);
  if (!match) return false;
  const day = new Date(match[1]);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === match[1] &&
    Number.isFinite(Date.parse(value));
}

function citationUrl(value) {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export function parseManualGeoCsv(text) {
  const [header = [], ...values] = parseCsv(text.replace(/^\uFEFF/u, ""));
  const fields = header.map(value => value.trim().toLowerCase());
  if (GEO_COLUMNS.slice(0, 5).some(field => !fields.includes(field))) throw new Error("SAMPLE_HEADER");
  if (GEO_COLUMNS.some(field => fields.indexOf(field) !== fields.lastIndexOf(field))) throw new Error("DUPLICATE_HEADER");
  const indexes = GEO_COLUMNS.map(field => fields.indexOf(field));
  const rows = [];
  const seen = new Set();
  let duplicates = 0;
  let skipped = 0;
  let ignoredUrls = 0;
  for (const row of values) {
    const [engine, prompt, rawMarket, rawLanguage, observedAt, answer, rawUrls, rawCoverage, source] =
      indexes.map(index => row[index]?.trim() ?? "");
    const market = rawMarket.toUpperCase();
    const language = rawLanguage.toLowerCase();
    if (!engine || !prompt || !observedDate(observedAt) || !/^[A-Z]{2}$/u.test(market) ||
      !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/u.test(language)) {
      skipped++;
      continue;
    }
    const supplied = rawUrls.split(/[|\r\n]+/u).map(url => url.trim()).filter(Boolean);
    const valid = supplied.slice(0, 100).map(citationUrl).filter(Boolean);
    ignoredUrls += supplied.length - valid.length;
    const citations = [...new Set(valid)].sort();
    const capture = rawCoverage.toLowerCase();
    const citationCoverage = capture === "partial" || valid.length < supplied.length ? "partial"
      : capture === "captured" ? "captured" : citations.length ? "partial" : "unknown";
    if (!answer && !citations.length && citationCoverage !== "captured") {
      skipped++;
      continue;
    }
    const key = JSON.stringify([engine.toLowerCase(), prompt, market, language, observedAt, answer, citations, citationCoverage]);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    rows.push({ engine, prompt, market, language, observedAt, answer, citations, citationCoverage, source });
  }
  return { rows, duplicates, skipped, ignoredUrls };
}

const fold = value => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
const noSpaces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const letterOrNumber = /[\p{L}\p{N}\p{M}]/u;

function brandMatch(brand) {
  const term = fold(brand);
  if (!term) return () => false;
  const characters = [...term];
  const needsBoundary = character => letterOrNumber.test(character) && !noSpaces.test(character);
  const left = needsBoundary(characters[0]) ? "(?<![\\p{L}\\p{N}\\p{M}])" : "";
  const right = needsBoundary(characters.at(-1)) ? "(?![\\p{L}\\p{N}\\p{M}])" : "";
  const escaped = term.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  const pattern = new RegExp(left + escaped + right, "u");
  return answer => pattern.test(fold(answer));
}

export function summarizeManualGeo(rows, domain, brand) {
  const matchBrand = brandMatch(brand);
  const groups = new Map();
  for (const row of rows) {
    const { engine, market, language } = row;
    const key = JSON.stringify([engine.toLowerCase(), market, language]);
    if (!groups.has(key)) {
      groups.set(key, {
        engine, market, language, rows: [],
        answerSamples: 0, mentions: 0, citationSamples: 0, citationHits: 0, observedCitationHits: 0,
      });
    }
    const group = groups.get(key);
    const mentioned = matchBrand(row.answer);
    const cited = row.citations.some(link => {
      const host = new URL(link).hostname;
      return host === domain || host.endsWith("." + domain);
    });
    group.answerSamples += Number(Boolean(row.answer));
    group.mentions += Number(mentioned);
    group.citationSamples += Number(row.citationCoverage === "captured");
    group.citationHits += Number(cited && row.citationCoverage === "captured");
    group.observedCitationHits += Number(cited);
    group.rows.push({ ...row, mentioned, cited });
  }
  return [...groups.values()];
}
