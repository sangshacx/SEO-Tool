import { encodeCsvRows } from "./v2-organic-keywords-export.js";

export function referringDomainsProviderTotal(pagination = {}) {
  const count = Object.hasOwn(pagination, "provider_total_count")
    ? pagination.provider_total_count
    : pagination.total_count > 0 ? pagination.total_count : null;
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

export function filterReferringDomains(items, { query = "", risk = "" } = {}) {
  const term = query.trim().toLowerCase();
  return (Array.isArray(items) ? items : []).filter(item => typeof item?.domain === "string" &&
    (!term || item.domain.toLowerCase().includes(term)) && (!risk || item.quality?.code === risk));
}

export function referringDomainsCsv(rows, data, meta, filters) {
  const columns = [
    "Referring Domain", "Quality Score", "Quality Label", "Rank", "Backlinks to Target", "Spam Score",
    "Broken Backlinks", "Referring Pages", "First Seen", "Target", "Domain Scope", "Source", "Snapshot At",
    "Provider Sort", "Page", "Page Limit", "Provider Total", "Loaded Page Rows", "Exported Rows", "Domain Filter", "Quality Filter",
  ];
  const pagination = data.pagination ?? {};
  const source = meta.cached === true ? "DataForSEO cache" : meta.cached === false ? "DataForSEO live" : null;
  const provenance = [
    data.target, data.scope, source, data.generated_at, data.sort, pagination.page, pagination.limit,
    referringDomainsProviderTotal(pagination), data.items?.length, rows.length, filters.query, filters.risk,
  ];
  return encodeCsvRows([columns, ...rows.map(item => [
    item.domain, item.quality?.score, item.quality?.label, item.rank, item.backlinks, item.spam_score,
    item.broken_backlinks, item.referring_pages, item.first_seen, ...provenance,
  ])]);
}
