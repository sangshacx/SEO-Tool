import { filterOrganicKeywordRows } from "../public/v2-organic-intelligence.js";
import { organicKeywordCsv } from "../public/v2-organic-keywords-export.js";
import { findLanguage, findLocation } from "../src/v2/markets/catalog.js";

function parseReportCsv(csv) {
  const token = /(?:"((?:""|[^"])*)"|([^,\r\n"]*))(,|\r\n|$)/gy;
  const records = [];
  let row = [];
  while (token.lastIndex < csv.length) {
    const field = token.exec(csv);
    if (!field) return [];
    row.push(field[1]?.replaceAll('""', '"') ?? field[2]);
    if (field[3] !== ",") {
      records.push(row);
      row = [];
    }
  }
  return row.length ? [] : records;
}

const expectedCell = value => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return /^(?:\s*[=+\-@]|\s*[\t\r\n])/.test(value) ? "'" + value : value;
};

export function auditOrganicCsv(snapshot, market, render = organicKeywordCsv) {
  const { data, cachedAt, cachedFromDepth } = snapshot;
  const { locationCode, languageCode } = market;
  const marketLabel = {
    location_code: locationCode,
    location_name: findLocation(locationCode)?.location_name,
    language_code: languageCode,
    language_name: findLanguage(languageCode)?.language_name,
  };
  const filtered = filterOrganicKeywordRows(data.items);
  const firstPage = filtered.slice(0, 50);
  const capturedAt = data.generated_at ?? cachedAt;
  const context = {
    target: data.target, market: marketLabel, source: "dataforseo_cache", capturedAt,
    depth: data.depth, cacheDepth: cachedFromDepth, providerTotal: data.provider_total_count,
    loadedCount: data.items.length, matchCount: filtered.length,
  };
  const check = (items, scope, page) => {
    const [header, ...csvRows] = parseReportCsv(render(items, { ...context, scope, page }));
    const expected = items.map(item => ({
      "Keyword": item.keyword, "Intent": item.intent?.primary, "Organic Position": item.position,
      "Absolute SERP Change": item.movement?.absolute_delta, "Monthly Search Volume": item.search_volume,
      "CPC USD": item.cpc_usd, "Estimated Organic Traffic": item.estimated_traffic, "Ranking URL": item.ranking_url,
      "Keyword Metrics Updated At": item.keyword_metrics_updated_at, "SERP Updated At": item.serp_last_updated_at,
      "Target": data.target, "Location Code": locationCode, "Market": marketLabel.location_name,
      "Language Code": languageCode, "Language": marketLabel.language_name, "Source": context.source,
      "Snapshot Captured At": capturedAt, "Requested Depth": data.depth, "Cache Source Depth": cachedFromDepth,
      "Loaded Rows": data.items.length, "Filtered Rows": filtered.length, "Exported Rows": items.length,
      "Provider Total": data.provider_total_count, "Export Scope": scope, "Page": page,
    }));
    return Boolean(header) && header.length === 25 && new Set(header).size === header.length &&
      csvRows.length === expected.length && csvRows.every((row, index) =>
        row.length === header.length && row.every((value, column) => Object.hasOwn(expected[index], header[column]) &&
          value === expectedCell(expected[index][header[column]])));
  };
  return {
    all_loaded_rows: filtered.length,
    first_page_rows: firstPage.length,
    blank_cpc_cells: filtered.filter(row => expectedCell(row.cpc_usd) === "").length,
    all_loaded_matches: check(filtered, "all_loaded_matches", null),
    current_page: check(firstPage, "current_page", 1),
  };
}
