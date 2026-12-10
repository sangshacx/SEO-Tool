import { encodeCsvRows } from "./v2-organic-keywords-export.js";

const metrics = ["Clicks", "Impressions", "CTR Fraction", "Position", "Clicks Change Percent"];
const action = ["Action", "Action Reason"];
const provenance = [
  "Source", "Storage", "Site Domain", "View", "Country Scope", "Search Language", "Latest Stored Date",
  "Current Start", "Current End", "Comparison Start", "Comparison End", "Stored Current Days", "Stored Comparison Days",
  "Requested Days", "Exported Rows", "Requested Row Limit", "Limitations",
];

const viewColumns = {
  queries: ["Query", ...metrics, ...action],
  pages: ["Page", ...metrics, ...action],
  query_page: ["Query", "Page Filter", ...metrics, ...action],
  cannibalization: [
    "Query", "Candidate Impressions", "Primary Page", "Primary Position", "Primary Impression Share Fraction",
    "Competing Page", "Competing Position", "Competing Impression Share Fraction", "Severity", ...action,
  ],
};

export function gscReportCsv(data, { pageUrl, limit }) {
  const { rows, view, window, coverage } = data;
  const metadata = [
    "Google Search Console", "D1", data.site_domain, view, "all countries", "not available", data.latest_date,
    window?.current_start, window?.current_end, window?.previous_start, window?.previous_end,
    coverage?.current_days, coverage?.previous_days, coverage?.requested_days, rows.length, limit, data.disclaimer,
  ];
  const record = row => view === "cannibalization"
    ? [
        row.query, row.total_impressions, row.primary_page?.page_url, row.primary_page?.position,
        row.primary_page?.impression_share, row.competing_page?.page_url, row.competing_page?.position,
        row.competing_page?.impression_share, row.severity,
      ]
    : [
        row.primary_key, ...(view === "query_page" ? [pageUrl] : []), row.clicks, row.impressions, row.ctr,
        row.position, row.change?.clicks_percent,
      ];
  return encodeCsvRows([
    [...viewColumns[view], ...provenance],
    ...rows.map(row => [...record(row), row.action?.label, row.action?.reason, ...metadata]),
  ]);
}
