import { normalizeRelevanceProfile, relevanceConfigured, classifyRelevance, RELEVANCE_VERSION } from "./site-relevance.js";
import { ctrBand, wilsonBounds } from "./historical-ctr.js";
export const ORGANIC_OPPORTUNITY_VERSION = "organic-opportunity-v0.7";

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function canonicalUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function volumeBandPoints(volume) {
  const value = finite(volume) ?? 0;
  if (value >= 1000) return 5;
  if (value >= 300) return 4;
  if (value >= 100) return 3;
  if (value >= 30) return 2;
  if (value > 0) return 1;
  return 0;
}

function kdMultiplier(kd) {
  const value = finite(kd);
  if (value === null) return 1;
  if (value <= 30) return 1.15;
  if (value <= 50) return 1;
  if (value <= 70) return 0.85;
  return 0.65;
}

export function keywordQuickWinPoints(row = {}) {
  const position = finite(row.position);
  if (position === null || position < 4 || position > 20) return 0;
  const rankMultiplier = position <= 10 ? 1.2 : 0.8;
  return Math.round(volumeBandPoints(row.search_volume) * rankMultiplier * kdMultiplier(row.keyword_difficulty) * 300) / 100;
}

function trafficPoints(traffic) {
  const value = finite(traffic) ?? 0;
  if (value >= 1000) return 20;
  if (value >= 300) return 16;
  if (value >= 100) return 12;
  if (value >= 30) return 8;
  if (value > 0) return 4;
  return 0;
}

function percentChange(current, previous) {
  const now = finite(current);
  const before = finite(previous);
  if (now === null || before === null || before === 0) return null;
  return Math.round(((now - before) / Math.abs(before)) * 10000) / 100;
}

// Provisional screening floors, not industry benchmarks. Wilson is a sample-size guard.
export function ctrScreen(row = {}, baseline = null) {
  const position = finite(row.position), impressions = finite(row.impressions), clicks = finite(row.clicks);
  if (position === null || position < 1 || position > 10 || impressions === null ||
      impressions < 100 || clicks === null || clicks < 0 || clicks > impressions) return null;
  const band = ctrBand(position);
  const learned = baseline?.scope === "property_global" && baseline?.dimension === "query_page" ? baseline.bands?.[band] : null;
  const useHistorical = learned?.eligible === true && Number.isFinite(learned.floor);
  const floor = useHistorical ? learned.floor : position <= 2 ? 0.10 : position <= 4 ? 0.05 : position <= 7 ? 0.03 : 0.015;
  const ctr = clicks / impressions, upper = wilsonBounds(clicks, impressions).upper;
  return { method: useHistorical ? "historical-query-page-v1" : "provisional-position-floor-wilson-v1", scope:"property_global",band,floor,ctr,upper,flag:upper<floor,
    ...(useHistorical?{baseline_ctr:learned.ctr,baseline_impressions:learned.impressions,baseline_pairs:learned.pairs,baseline_start:baseline.start,baseline_end:baseline.end}: {}) };
}
function clickChange(row = {}) {
  if (!row) return null;
  if (row.change && Object.hasOwn(row.change, "clicks_percent")) return finite(row.change.clicks_percent);
  return percentChange(row.clicks, row.previous_clicks);
}
function gscRealityPoints(row = {}, baseline = null) {
  if (!row) return 0;
  const impressions = finite(row.impressions) ?? 0;
  const position = finite(row.position);
  const clicks = finite(row.clicks) ?? 0;
  const ctr = impressions > 0 ? clicks / impressions : finite(row.ctr) ?? 0;
  const clicksChange = clickChange(row);

  let points = impressions >= 1000 ? 8 : impressions >= 300 ? 6 : impressions >= 100 ? 4 : impressions >= 30 ? 2 : 0;
  if (position !== null && position >= 4 && position <= 15) points += 6;
  else if (position !== null && position > 15 && position <= 30) points += 3;
  if (ctrScreen(row, baseline)?.flag === true) points += 4;
  if (clicksChange !== null && clicksChange <= -20 && impressions >= 50) points += 7;
  else if (clicksChange !== null && clicksChange >= 20 && impressions >= 50) points += 2;
  return Math.min(20, Math.round(points * 100) / 100);
}

function buildGscPageEvidence(rows = []) {
  const map = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const url = canonicalUrl(row?.primary_key ?? row?.page_url ?? row?.url);
    if (!url) continue;
    map.set(url, { ...row, url });
  }
  return map;
}

function isGscQueryOpportunity(row = {}, baseline = null) {
  const impressions = finite(row.impressions) ?? 0;
  const clicks = finite(row.clicks) ?? 0;
  const position = finite(row.position);
  const ctr = impressions > 0 ? clicks / impressions : finite(row.ctr) ?? 0;
  const clicksChange = clickChange(row);
  return Boolean(
    impressions >= 30 &&
    (
      (position !== null && position >= 4 && position <= 20) ||
      (ctrScreen(row, baseline)?.flag === true) ||
      (clicksChange !== null && clicksChange <= -20 && impressions >= 50)
    )
  );
}

function buildGscQueryPageEvidence(rows = [], keywordEvidence = new Map(), profile, baseline = null) {
  const grouped = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const url = canonicalUrl(row?.secondary_key ?? row?.page_url ?? row?.url);
    const query = String(row?.primary_key ?? row?.query ?? "").trim();
    if (!url || !query || !isGscQueryOpportunity(row, baseline)) continue;
    const keyword = keywordEvidence.get(url);
    const provider = keyword?.keyword_lookup?.get(query.toLowerCase()) ?? null;
    const impressions = finite(row.impressions) ?? 0;
    const clicks = finite(row.clicks) ?? 0;
    const current = grouped.get(url) ?? [];
    current.push({
      keyword: query,
      relevance: classifyRelevance(query, profile),
      clicks,
      impressions,
      ctr: impressions > 0 ? clicks / impressions : finite(row.ctr),
      position: finite(row.position),
      clicks_change_percent: clickChange(row),
      action: row.action ?? null,
      gsc_points: gscRealityPoints(row, baseline),
      ctr_screen: ctrScreen(row, baseline),
      search_volume: finite(provider?.search_volume),
      keyword_difficulty: finite(provider?.keyword_difficulty),
      provider_position: finite(provider?.position),
      intent: provider?.intent?.primary ?? provider?.intent ?? null,
      cpc_usd: finite(provider?.cpc_usd),
      provider_match: Boolean(provider),
    });
    grouped.set(url, current);
  }

  for (const [url, rowsForPage] of grouped) {
    rowsForPage.sort((a, b) =>
      (b.gsc_points ?? 0) - (a.gsc_points ?? 0) ||
      (b.impressions ?? 0) - (a.impressions ?? 0) ||
      (a.position ?? 999) - (b.position ?? 999)
    );
    grouped.set(url, rowsForPage.slice(0, 8));
  }
  return grouped;
}

function businessIntent(row) {
  return ["commercial", "transactional"].includes(String(row?.intent?.primary ?? "").toLowerCase());
}

function buildKeywordEvidence(keywordRows = [], profile) {
  const grouped = new Map();
  for (const row of keywordRows) {
    const url = canonicalUrl(row?.ranking_url);
    if (!url) continue;
    const current = grouped.get(url) ?? {
      url,
      sampled_keywords: 0,
      sampled_traffic: 0,
      quick_win_points_raw: 0,
      quick_win_keywords: [],
      commercial_quick_wins: 0,
      keyword_lookup: new Map(),
    };
    current.sampled_keywords += 1;
    current.sampled_traffic += finite(row.estimated_traffic) ?? 0;
    const normalizedKeyword = String(row.keyword ?? "").trim().toLowerCase();
    if (normalizedKeyword) current.keyword_lookup.set(normalizedKeyword, row);
    const relevance = classifyRelevance(row.keyword, profile);
    const quickWin = keywordQuickWinPoints(row);
    if (quickWin > 0) {
      current.quick_win_points_raw += quickWin;
      current.quick_win_keywords.push({
        keyword: row.keyword ?? null,
        relevance,
        position: finite(row.position),
        search_volume: finite(row.search_volume),
        keyword_difficulty: finite(row.keyword_difficulty),
        estimated_traffic: finite(row.estimated_traffic),
        intent: row.intent?.primary ?? null,
        points: quickWin,
      });
      if (businessIntent(row) && (!profile.product_terms.length || relevance.status === "matched")) current.commercial_quick_wins += 1;
    }
    grouped.set(url, current);
  }
  for (const value of grouped.values()) {
    value.quick_win_keywords.sort((a, b) =>
      (b.points ?? 0) - (a.points ?? 0) ||
      (b.search_volume ?? 0) - (a.search_volume ?? 0)
    );
    value.quick_win_keywords = value.quick_win_keywords.slice(0, 8);
  }
  return grouped;
}

function actionFor({ lost, down, up, quickWinCount, top10, keywords, traffic, gsc, gscQueryOpportunityCount, gscQueryRecoveryCount, gscQueryCtrOpportunityCount }) {
  if (lost > 0) return { code: "reclaim", label: "Reclaim", reason: "The page lost ranked keywords in the latest provider comparison." };
  if (down >= Math.max(3, Math.ceil(keywords * 0.2))) return { code: "recover", label: "Recover", reason: "Declining rankings are material relative to the page's keyword footprint." };

  const gscImpressions = finite(gsc?.impressions) ?? 0;
  const gscClicks = finite(gsc?.clicks) ?? 0;
  const gscPosition = finite(gsc?.position);
  const gscCtr = gscImpressions > 0 ? gscClicks / gscImpressions : finite(gsc?.ctr) ?? 0;
  const gscClicksChange = clickChange(gsc);
  if (gscClicksChange !== null && gscClicksChange <= -20 && gscImpressions >= 50) {
    return { code: "recover", label: "Recover", reason: "Stored GSC clicks are down at least 20% while the page still has meaningful impressions." };
  }
  if (gscQueryRecoveryCount > 0) {
    return { code: "recover", label: "Recover", reason: "At least one high-impression Query+Page combination has a meaningful stored GSC click decline." };
  }
  if (
    (ctrScreen(gsc ?? {})?.flag === true) ||
    gscQueryCtrOpportunityCount > 0
  ) {
    return { code: "ctr_opportunity", label: "Improve CTR", reason: gscQueryCtrOpportunityCount > 0 ? "At least one Query+Page CTR is below a position-specific screening floor after a sample-size guard (historical when eligible, provisional otherwise); review SERP and intent." : "Stored page-level CTR is below a provisional position-specific screening floor after a sample-size guard; review individual queries." };
  }
  if (quickWinCount > 0 || gscQueryOpportunityCount > 0 || (gscPosition !== null && gscPosition >= 4 && gscPosition <= 15 && gscImpressions >= 50)) {
    return { code: "optimize", label: "Optimize", reason: quickWinCount > 0 ? "The page has cached keywords already ranking in positions 4–20." : "Real GSC impressions show the page is already within striking distance at positions 4–15." };
  }
  if (up >= Math.max(3, down + 2) || (gscClicksChange !== null && gscClicksChange >= 20 && gscImpressions >= 50)) {
    return { code: "scale", label: "Scale", reason: "The page is gaining provider rankings or real GSC clicks and can be reviewed for adjacent expansion." };
  }
  if ((top10 !== null && keywords > 0 && top10 / keywords >= 0.5 && traffic > 0) || (gscPosition !== null && gscPosition <= 3 && gscClicks > 0)) {
    return { code: "protect", label: "Protect", reason: "The page already has strong first-page evidence and real organic value." };
  }
  return { code: "monitor", label: "Monitor", reason: "No strong cached risk or upside signal is present." };
}

function nextBestActionFor({ url, action, gscQueries = [], quickWinKeywords = [], score }) {
  const recoveryQuery = gscQueries.find((row) =>
    (finite(row?.clicks_change_percent) ?? 0) <= -20 &&
    (finite(row?.impressions) ?? 0) >= 50
  );
  const ctrQuery = gscQueries.find((row) => row.ctr_screen?.flag === true);
  const gscQuery = action?.code === "recover" ? recoveryQuery ?? null : action?.code === "ctr_opportunity" ? ctrQuery ?? null : action?.code === "optimize" ? gscQueries.find((row) => row.position >= 4 && row.position <= 20) ?? null : null;
  const providerQuery = action?.code === "optimize" ? quickWinKeywords[0] ?? null : null;
  const selected = gscQuery ?? providerQuery ?? null;
  const source = gscQuery ? "gsc_query_page" : providerQuery ? "dataforseo_cache" : null;

  const evidence = selected ? {
    position: finite(selected.position),
    impressions: finite(selected.impressions),
    clicks: finite(selected.clicks),
    clicks_change_percent: finite(selected.clicks_change_percent),
    search_volume: finite(selected.search_volume),
    keyword_difficulty: finite(selected.keyword_difficulty),
    intent: selected.intent ?? null,
    provider_match: selected.provider_match ?? null,
    ctr_screen: selected.ctr_screen ?? null,
    relevance: selected.relevance ?? null,
  } : null;

  const evidenceParts = [];
  if (evidence?.relevance?.status === "matched") evidenceParts.push("Configured product match: " + evidence.relevance.product_matches.join(", "));
  else if (selected) evidenceParts.push("Business relevance unverified");
  if (evidence?.relevance?.buyer_matches?.length) evidenceParts.push("Buyer phrase match: " + evidence.relevance.buyer_matches.join(", "));
  if(evidence?.ctr_screen) evidenceParts.push("CTR screen: "+evidence.ctr_screen.method+"; floor "+(evidence.ctr_screen.floor*100).toFixed(2)+"%");
  if (evidence?.impressions !== null && evidence?.impressions !== undefined) evidenceParts.push("GSC impressions " + evidence.impressions);
  if (evidence?.position !== null && evidence?.position !== undefined) evidenceParts.push("position " + evidence.position);
  if (evidence?.clicks_change_percent !== null && evidence?.clicks_change_percent !== undefined) evidenceParts.push("clicks change " + evidence.clicks_change_percent + "%");
  if (evidence?.search_volume !== null && evidence?.search_volume !== undefined) evidenceParts.push("volume " + evidence.search_volume);
  if (evidence?.keyword_difficulty !== null && evidence?.keyword_difficulty !== undefined) evidenceParts.push("KD " + evidence.keyword_difficulty);

  return {
    page: url,
    action: action?.code ?? "monitor",
    action_label: action?.label ?? "Monitor",
    priority_score: finite(score),
    query: selected?.keyword ?? null,
    query_source: source,
    why_now: [action?.reason, evidenceParts.length ? evidenceParts.join(" · ") : null].filter(Boolean).join(" · "),
    evidence,
  };
}

function workstreamFor(actionCode) {
  if (["reclaim", "recover"].includes(actionCode)) return "recovery";
  if (actionCode === "ctr_opportunity") return "ctr";
  if (actionCode === "optimize") return "growth";
  if (actionCode === "scale") return "expansion";
  if (actionCode === "protect") return "defense";
  return "monitor";
}

function buildActionQueue(opportunities = [], limit = 5) {
  return opportunities
    .filter((item) => item?.action?.code && item.action.code !== "monitor")
    .slice(0, Math.max(0, Number(limit) || 0))
    .map((item, index) => ({
      rank: index + 1,
      workstream: workstreamFor(item.action.code),
      page: item.url,
      action: item.action.code,
      action_label: item.action.label,
      priority_score: item.priority_score,
      confidence: item.confidence,
      confidence_reason: item.confidence_reason,
      query: item.next_best_action?.query ?? null,
      query_source: item.next_best_action?.query_source ?? null,
      why_now: item.next_best_action?.why_now ?? item.action.reason ?? "",
      evidence: item.next_best_action?.evidence ?? null,
      scoring_inputs: item.evidence,
    }));
}

export function buildOrganicOpportunities({
  keywordRows = [],
  pageRows = [],
  gscPageRows = [],
  gscQueryPageRows = [],
  target,
  sources = {},
  relevanceProfile = null,
  ctrBaseline = null,
} = {}) {
  const profile = normalizeRelevanceProfile(relevanceProfile);
  const configured = relevanceConfigured(profile);
  const exclusions = { dataforseo_rows: 0, gsc_query_page_rows: 0, examples: [] };
  const excluded = (query, source) => {
    const result = classifyRelevance(query, profile);
    if (result.status !== "excluded") return false;
    exclusions[source] += 1;
    if (exclusions.examples.length < 20) exclusions.examples.push({query, source, matched_terms: result.exclusion_matches});
    return true;
  };
  const keptKeywords = (Array.isArray(keywordRows) ? keywordRows : []).filter(row => !excluded(row?.keyword, "dataforseo_rows"));
  const keptGscQueries = (Array.isArray(gscQueryPageRows) ? gscQueryPageRows : []).filter(row => !excluded(row?.primary_key ?? row?.query, "gsc_query_page_rows"));
  const keywordEvidence = buildKeywordEvidence(keptKeywords, profile);
  const gscPageEvidence = buildGscPageEvidence(gscPageRows);
  const gscQueryPageEvidence = buildGscQueryPageEvidence(keptGscQueries, keywordEvidence, profile, ctrBaseline);
  const pageMap = new Map();
  const providerPageUrls = new Set();

  for (const page of Array.isArray(pageRows) ? pageRows : []) {
    const url = canonicalUrl(page?.url);
    if (!url) continue;
    pageMap.set(url, { ...page, url });
    providerPageUrls.add(url);
  }
  for (const [url] of keywordEvidence) {
    if (!pageMap.has(url)) pageMap.set(url, { url, relative_url: null });
  }
  for (const [url] of gscPageEvidence) {
    if (!pageMap.has(url)) pageMap.set(url, { url, relative_url: null });
  }
  for (const [url] of gscQueryPageEvidence) {
    if (!pageMap.has(url)) pageMap.set(url, { url, relative_url: null });
  }

  const opportunities = [];
  for (const [url, page] of pageMap) {
    const keyword = keywordEvidence.get(url) ?? {
      sampled_keywords: 0,
      sampled_traffic: 0,
      quick_win_points_raw: 0,
      quick_win_keywords: [],
      commercial_quick_wins: 0,
      keyword_lookup: new Map(),
    };
    const changes = page.changes ?? {};
    const positions = page.positions ?? {};
    const lost = finite(changes.lost) ?? 0;
    const down = finite(changes.down) ?? 0;
    const up = finite(changes.up) ?? 0;
    const pageKeywords = finite(page.organic_keywords);
    const keywords = pageKeywords ?? keyword.sampled_keywords;
    const traffic = finite(page.organic_traffic) ?? keyword.sampled_traffic;
    const gsc = gscPageEvidence.get(url) ?? null;
    const gscQueries = gscQueryPageEvidence.get(url) ?? [];
    const risk = Math.min(35, Math.round((lost * 10 + down * 2) * 100) / 100);
    const quickWin = Math.min(35, Math.round(keyword.quick_win_points_raw * 100) / 100);
    const trafficScore = trafficPoints(traffic);
    const business = Math.min(10, keyword.commercial_quick_wins * 2.5);
    const baseScore = Math.min(100, Math.round((risk + quickWin + trafficScore + business) * 100) / 100);
    const gscPageReality = gscRealityPoints(gsc);
    const gscQueryReality = gscQueries.reduce((max, row) => Math.max(max, finite(row.gsc_points) ?? 0), 0);
    const gscReality = Math.max(gscPageReality, gscQueryReality);
    const score = Math.min(100, Math.round((baseScore + gscReality) * 100) / 100);
    const gscQueryRecoveryCount = gscQueries.filter((row) => (finite(row.clicks_change_percent) ?? 0) <= -20 && (finite(row.impressions) ?? 0) >= 50).length;
    const gscQueryCtrOpportunityCount = gscQueries.filter((row) => {
      const impressions = finite(row.impressions) ?? 0;
      const position = finite(row.position);
      const ctr = finite(row.ctr);
      return row.ctr_screen?.flag === true;
    }).length;
    const action = actionFor({
      lost,
      down,
      up,
      quickWinCount: keyword.quick_win_keywords.length,
      top10: finite(positions.top_10),
      keywords,
      traffic,
      gsc,
      gscQueryOpportunityCount: gscQueries.length,
      gscQueryRecoveryCount,
      gscQueryCtrOpportunityCount,
    });
    const pageEvidence = {
      top_pages: Boolean(sources.top_pages && providerPageUrls.has(url)),
      organic_keywords: Boolean(sources.organic_keywords && keyword.sampled_keywords),
      gsc_pages: Boolean(sources.gsc_pages && (gsc || gscQueries.length)),
      gsc_page_aggregate: Boolean(sources.gsc_pages && gsc),
      gsc_query_page: Boolean(sources.gsc_pages && gscQueries.length),
    };
    // Two provider endpoints are not independent; GSC and DFS have different market scopes.
    const confidence = pageEvidence.gsc_pages || pageEvidence.top_pages ||
      (pageEvidence.organic_keywords && keyword.sampled_keywords >= 3) ? "medium" : "low";
    const confidenceReason = confidence === "medium"
      ? "Page-specific evidence exists; market scope and business relevance are unverified."
      : "Limited page-specific evidence; validate before acting.";

    const nextBestAction = nextBestActionFor({
      url,
      action,
      gscQueries,
      quickWinKeywords: keyword.quick_win_keywords,
      score,
    });

    opportunities.push({
      url,
      relative_url: page.relative_url ?? null,
      action,
      priority_score: score,
      confidence,
      confidence_reason: confidenceReason,
      next_best_action: nextBestAction,
      components: {
        risk_points: risk,
        quick_win_points: quickWin,
        traffic_points: trafficScore,
        business_intent_points: business,
        gsc_reality_points: gscReality,
        base_score: baseScore,
      },
      metrics: {
        organic_traffic: finite(page.organic_traffic) ?? Math.round(keyword.sampled_traffic * 100) / 100,
        organic_keywords: pageKeywords,
        sampled_keywords: keyword.sampled_keywords,
        top_10: finite(positions.top_10),
        declining_keywords: down,
        lost_keywords: lost,
        gaining_keywords: up,
        quick_win_keywords: keyword.quick_win_keywords.length,
        commercial_quick_wins: keyword.commercial_quick_wins,
        gsc_clicks: finite(gsc?.clicks),
        gsc_impressions: finite(gsc?.impressions),
        gsc_ctr: gsc ? ((finite(gsc.impressions) ?? 0) > 0 ? (finite(gsc.clicks) ?? 0) / finite(gsc.impressions) : finite(gsc.ctr)) : null,
        gsc_position: finite(gsc?.position),
        gsc_clicks_change_percent: clickChange(gsc),
        gsc_query_opportunities: gscQueries.length,
        gsc_query_recoveries: gscQueryRecoveryCount,
        gsc_query_ctr_opportunities: gscQueryCtrOpportunityCount,
      },
      quick_win_keywords: keyword.quick_win_keywords,
      gsc_query_opportunities: gscQueries,
      evidence: pageEvidence,
      ctr_screen: ctrScreen(gsc ?? {}),
    });
  }

  opportunities.sort((a, b) =>
    (b.priority_score ?? 0) - (a.priority_score ?? 0) ||
    (b.metrics.organic_traffic ?? 0) - (a.metrics.organic_traffic ?? 0) ||
    a.url.localeCompare(b.url)
  );

  const counts = {};
  for (const item of opportunities) counts[item.action.code] = (counts[item.action.code] ?? 0) + 1;
  const actionQueue = buildActionQueue(opportunities, 25);
  const fallbackNextBestAction = opportunities[0]?.next_best_action ?? null;

  return {
    target,
    ready: Boolean(sources.organic_keywords || sources.top_pages || sources.gsc_pages),
    sources,
    ctr_baseline: ctrBaseline,
    relevance: {version: RELEVANCE_VERSION, configured, profile, exclusions, note: "Explicit excluded query rows are omitted; page aggregates remain unchanged. Unknown is not irrelevant. Matches are not conversion evidence."},
    formula: {
      version: ORGANIC_OPPORTUNITY_VERSION,
      priority_score: "base_score + gsc_reality_points, capped at 100; without GSC, score remains the v0.1 base score",
      risk_points: "min(35, lost_keywords*10 + declining_keywords*2)",
      quick_win_points: "sum(position 4-20 keyword demand points × rank weight × KD modifier), capped at 35",
      traffic_points: "0-20 from current estimated page traffic bands",
      business_intent_points: "2.5 per commercial/transactional quick win, capped at 10; if product terms are configured, only matched queries qualify",
      gsc_reality_points: "0-20 from strongest GSC signal; provisional position-aware CTR screening and comparable click change",
      ctr_screen: "Query+Page: historical property-global prior 28-day position band when eligible; floor = 70% of baseline Wilson lower bound. Otherwise provisional floors 10/5/3/1.5%; page-level always provisional. Current >=100 impressions and Wilson upper bound below floor. Not an industry benchmark.",
      confidence: "Page-specific evidence coverage, not probability; scope and business relevance unverified.",
    },
    summary: {
      total_pages: opportunities.length,
      action_counts: counts,
      top_priority_score: opportunities[0]?.priority_score ?? null,
    },
    next_best_action: actionQueue[0] ?? fallbackNextBestAction,
    action_queue: actionQueue,
    opportunities,
    generated_at: new Date().toISOString(),
    disclaimer: "Opportunity priority is a transparent rule-based workflow score from cached DataForSEO evidence plus stored GSC evidence when available. GSC is property-global and DataForSEO is selected-market data. Scores and CTR floors are uncalibrated triage rules, not ranking probabilities, causal diagnoses or revenue forecasts.",
  };
}
