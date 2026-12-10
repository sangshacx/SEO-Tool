export const PROVIDER_POSITION_COUNT_METHOD = "complete_provider_buckets_v1";

const BUCKETS = [
  [1, "pos_1"], [3, "pos_2_3"], [10, "pos_4_10"], [20, "pos_11_20"],
  [30, "pos_21_30"], [40, "pos_31_40"], [50, "pos_41_50"],
  [60, "pos_51_60"], [70, "pos_61_70"], [80, "pos_71_80"],
  [90, "pos_81_90"], [100, "pos_91_100"],
];
const DEFAULT_RANGES = [1, 3, 10, 20, 50, 100];

export function rankCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function normalizePositionCounts(metrics, ranges = DEFAULT_RANGES) {
  const positions = {};
  let sum = 0;
  const lastRank = Math.max(...ranges);
  for (const [rank, field] of BUCKETS) {
    const count = rankCount(metrics?.[field]);
    sum = sum === null || count === null ? null : rankCount(sum + count);
    if (ranges.includes(rank)) positions["top_" + rank] = sum;
    if (rank === lastRank) break;
  }
  return positions;
}

export function readCachedPositionCounts(positions, method) {
  if (!positions || method === PROVIDER_POSITION_COUNT_METHOD) return positions;
  // The old normalizer used zero for a missing bucket. Only a positive direct
  // Top 1 observation remains distinguishable in those caches.
  return Object.fromEntries(Object.entries(positions).map(([key, value]) => [
    key,
    key === "top_1" && rankCount(value) > 0 ? value : null,
  ]));
}
