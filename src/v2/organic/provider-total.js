import { rankCount } from "../providers/dataforseo-position-counts.js";

export function readCachedProviderTotal(data) {
  if (!data) return null;
  if (Object.hasOwn(data, "provider_total_count")) return rankCount(data.provider_total_count);

  // Older snapshots used their sample size if DataForSEO omitted total_count.
  const total = rankCount(data.total_count);
  const loaded = Math.max(rankCount(data.returned_count) ?? 0, data.items?.length ?? 0);
  return total !== null && total > loaded ? total : null;
}
