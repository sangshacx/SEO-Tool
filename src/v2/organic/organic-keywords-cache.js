import { normalizeRankedKeywordsTarget, RANKED_KEYWORD_DEPTHS } from "../providers/dataforseo-ranked-keywords.js";
import { readCachedPositionCounts } from "../providers/dataforseo-position-counts.js";
import { readCachedProviderTotal } from "./provider-total.js";

function encode(value) {
  return encodeURIComponent(String(value));
}

export function buildOrganicKeywordsCacheKey({
  target,
  locationCode,
  languageCode,
  historicalSerpMode = "live",
  depth = 500,
}) {
  const normalized = normalizeRankedKeywordsTarget(target);
  if (!normalized) throw new TypeError("Invalid organic keywords target.");
  return [
    "v2",
    "organic-keywords",
    "v1",
    normalized.target_type,
    encode(normalized.target),
    Number(locationCode),
    String(languageCode).toLowerCase(),
    historicalSerpMode,
    Number(depth),
  ].join(":");
}

export function organicKeywordsCacheCandidates(input) {
  const requested = Number(input?.depth ?? 500);
  if (!RANKED_KEYWORD_DEPTHS.includes(requested)) throw new TypeError("Invalid organic keywords depth.");
  return [...RANKED_KEYWORD_DEPTHS]
    .filter((depth) => depth >= requested)
    .sort((a, b) => b - a)
    .map((depth) => ({
      depth,
      key: buildOrganicKeywordsCacheKey({ ...input, depth }),
    }));
}

export function projectOrganicKeywordsDepth(data, depth) {
  const limit = Number(depth);
  const items = Array.isArray(data?.items) ? data.items.slice(0, limit) : [];
  return {
    ...data,
    ...(data?.organic?.positions ? { organic: {
      ...data.organic, positions: readCachedPositionCounts(data.organic.positions, data.position_count_method),
    } } : {}),
    depth: limit,
    provider_total_count: readCachedProviderTotal(data),
    returned_count: items.length,
    items,
  };
}

export async function readOrganicKeywordsCache(cache, input) {
  const normalized = normalizeRankedKeywordsTarget(input.target);
  const candidates = organicKeywordsCacheCandidates(input);
  for (const { key, depth } of candidates) {
    const keys = [key];
    if (normalized.target_type === "url") {
      const oldKey = buildOrganicKeywordsCacheKey({ ...input, target: normalized.target.toLowerCase(), depth });
      if (oldKey !== key) keys.push(oldKey);
    }
    for (const candidate of keys) {
      const entry = await cache.get(candidate, "json");
      const data = entry && Object.hasOwn(entry, "data") ? entry.data : entry;
      if (!Array.isArray(data?.items)) continue;
      // Older page caches folded the entire URL to lowercase. Verify the stored URL even
      // for a lowercase request, since another page may have populated that key.
      if (normalized.target_type === "url" && data.target !== normalized.target) continue;
      return {
        data: projectOrganicKeywordsDepth(data, input.depth),
        cachedAt: entry?.cached_at ?? data.generated_at ?? null,
        cachedFromDepth: depth,
      };
    }
  }
  return null;
}
