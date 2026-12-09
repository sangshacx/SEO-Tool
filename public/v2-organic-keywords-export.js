const COLUMNS = [
  "Keyword", "Intent", "Organic Position", "Absolute SERP Change", "Monthly Search Volume",
  "CPC USD", "Estimated Organic Traffic", "Ranking URL", "Keyword Metrics Updated At", "SERP Updated At",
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

export function organicKeywordCsv(rows, {
  target, market, source, capturedAt, depth, cacheDepth, providerTotal,
  scope, page, loadedCount, matchCount,
}) {
  const provenance = [
    target, market?.location_code, market?.location_name, market?.language_code, market?.language_name,
    source, capturedAt, depth, cacheDepth, loadedCount, matchCount, rows.length, providerTotal, scope, page,
  ];
  const records = rows.map((row) => [
    row.keyword, row.intent?.primary, row.position, row.movement?.absolute_delta, row.search_volume,
    row.cpc_usd, row.estimated_traffic, row.ranking_url, row.keyword_metrics_updated_at,
    row.serp_last_updated_at, ...provenance,
  ]);
  return [COLUMNS, ...records].map((record) => record.map(csvCell).join(",")).join("\r\n");
}
