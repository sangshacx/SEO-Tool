const KEYWORD_COLUMNS = [
  "Keyword", "Intent", "Organic Position", "Absolute SERP Change", "Monthly Search Volume",
  "CPC USD", "Estimated Organic Traffic", "Ranking URL", "Keyword Metrics Updated At", "SERP Updated At",
];
const PROVENANCE_COLUMNS = [
  "Target", "Location Code", "Market", "Language Code", "Language", "Source", "Snapshot Captured At",
  "Requested Depth", "Cache Source Depth", "Loaded Rows", "Filtered Rows", "Exported Rows",
  "Provider Total", "Export Scope", "Page",
];

function csvCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const text = typeof value === "string" ? value : "";
  const safeText = /^(?:\s*[=+\-@]|\s*[\t\r\n])/.test(text) ? "'" + text : text;
  return '"' + safeText.replaceAll('"', '""') + '"';
}

export function encodeCsvRows(records) {
  return records.map(record => record.map(csvCell).join(",")).join("\r\n");
}

function reportCsv(rows, columns, valuesFor, {
  target, market, source, capturedAt, depth, cacheDepth, providerTotal,
  scope, page, loadedCount, matchCount,
}, rowMarket = false) {
  const provenance = [
    target, market?.location_code, market?.location_name, market?.language_code, market?.language_name,
    source, capturedAt, depth, cacheDepth, loadedCount, matchCount, rows.length, providerTotal, scope, page,
  ];
  const worldwide = market?.scope === "worldwide";
  const extra = worldwide ? ["Report Scope"] : [];
  if (worldwide && rowMarket) extra.push("Row Location Code", "Row Language Code");
  const records = rows.map(row => [
    ...valuesFor(row), ...provenance,
    ...(worldwide ? ["worldwide"] : []),
    ...(worldwide && rowMarket ? [row.location_code, row.language_code] : []),
  ]);
  return encodeCsvRows([[...columns, ...PROVENANCE_COLUMNS, ...extra], ...records]);
}

export function organicKeywordCsv(rows, metadata) {
  return reportCsv(rows, KEYWORD_COLUMNS, row => [
    row.keyword, row.intent?.primary, row.position, row.movement?.absolute_delta, row.search_volume,
    row.cpc_usd, row.estimated_traffic, row.ranking_url, row.keyword_metrics_updated_at,
    row.serp_last_updated_at,
  ], metadata, true);
}

export function organicPagesCsv(rows, metadata) {
  return reportCsv(rows, [
    "Page URL", "Estimated Organic Traffic", "Ranked Keywords", "Top 3", "Top 10", "Top 20",
    "New", "Improved", "Declined", "Lost", "Sort",
  ], row => [
    row.url, row.organic_traffic, row.organic_keywords, row.positions?.top_3,
    row.positions?.top_10, row.positions?.top_20, row.changes?.new, row.changes?.up,
    row.changes?.down, row.changes?.lost, metadata.sort,
  ], metadata);
}

export function organicChangesCsv(rows, metadata) {
  return reportCsv(rows, [
    "Keyword", "Change", "Organic Position", "Previous Absolute SERP Position", "Absolute SERP Change", "Monthly Search Volume",
    "Keyword Difficulty", "Estimated Organic Traffic", "Ranking URL",
    "Previous Provider Update", "Latest Provider Update", "Sort",
  ], row => [
    row.keyword, row.change?.code, row.position, row.movement?.previous_absolute_position,
    row.movement?.is_lost || row.movement?.is_new ? null : row.movement?.absolute_delta,
    row.search_volume, row.keyword_difficulty, row.estimated_traffic, row.ranking_url,
    metadata.changeWindow?.previous_updated_at, metadata.changeWindow?.last_updated_at, metadata.sort,
  ], metadata, true);
}
