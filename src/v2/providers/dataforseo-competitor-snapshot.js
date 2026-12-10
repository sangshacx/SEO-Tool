function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function finite(value) {
  return Number.isFinite(value) ? value : null;
}

function positionCounts(buckets, observedTopOne = null) {
  const topOne = buckets ? count(buckets.pos_1) : count(observedTopOne);
  const positionsTwoAndThree = count(buckets?.pos_2_3);
  const positionsFourToTen = count(buckets?.pos_4_10);
  const topThree = topOne === null || positionsTwoAndThree === null ? null : count(topOne + positionsTwoAndThree);
  return {
    top_1: topOne,
    top_3: topThree,
    top_10: topThree === null || positionsFourToTen === null ? null : count(topThree + positionsFourToTen),
  };
}

export function normalizeCompetitorSnapshotResult(result, domain, sampleLimit) {
  const organic = result?.metrics?.organic;
  const buckets = {
    pos_1: count(organic?.pos_1),
    pos_2_3: count(organic?.pos_2_3),
    pos_4_10: count(organic?.pos_4_10),
  };
  const rows = Array.isArray(result?.items) ? result.items : [];
  const topKeywords = rows.map((item) => {
    const data = item?.keyword_data;
    const info = data?.keyword_info;
    const serp = item?.ranked_serp_element?.serp_item;
    return {
      keyword: data?.keyword ?? null,
      position: serp?.rank_group ?? null,
      search_volume: info?.search_volume ?? null,
      keyword_difficulty: data?.keyword_properties?.keyword_difficulty ?? null,
      cpc_usd: info?.cpc ?? null,
      intent: data?.search_intent_info?.main_intent ?? null,
      ranking_url: serp?.url ?? null,
      estimated_traffic: item?.etv ?? serp?.etv ?? null,
    };
  }).filter((item) => item.keyword);
  return {
    domain,
    organic: {
      estimated_monthly_traffic: finite(organic?.etv),
      ranked_keywords: count(organic?.count) ?? count(result?.total_count),
      estimated_paid_traffic_cost_usd: finite(organic?.estimated_paid_traffic_cost),
      position_buckets: buckets,
      positions: positionCounts(buckets),
    },
    top_keywords: topKeywords,
    sample_limit: sampleLimit,
  };
}

export function withVerifiedCompetitorPositions(data) {
  if (!data?.organic) return data;
  const organic = data.organic;
  // Older cache entries keep the direct Top 1 observation but have no evidence for the sums.
  return {
    ...data,
    organic: {
      ...organic,
      positions: positionCounts(organic.position_buckets, organic.positions?.top_1),
    },
  };
}
