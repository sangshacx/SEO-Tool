const intents = new Set(["informational", "commercial", "transactional", "navigational"]);
const DAY_MS = 86_400_000;

export function exactPage(raw) {
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port || url.href.length > 2048) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export function ownPage(raw, domain, sub = false) {
  const value = exactPage(raw);
  if (!value) return null;
  const host = new URL(value).hostname;
  return host === domain || host === "www." + domain || (sub && host.endsWith("." + domain)) ? value : null;
}

function timestamp(value, sqliteUtc = false) {
  if (typeof value !== "string") return null;
  if (sqliteUtc && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    value = value.replace(" ", "T") + "Z"; // SQLite CURRENT_TIMESTAMP is UTC.
  }
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function pageEvidence(snapshot, now) {
  const date = timestamp(snapshot?.fetched_at, true);
  const observedAt = timestamp(snapshot?.checked_at);
  const nowMs = now.getTime();
  const cachedAge = nowMs - Date.parse(date);
  const observedAge = nowMs - Date.parse(observedAt);
  const observed_at = observedAge >= 0 ? observedAt : null;
  const clocks = { date, observed_at };
  if (!snapshot) return { ...clocks, status: "missing", reason: "cache_missing", urls: [] };
  if (!Number.isFinite(cachedAge) || cachedAge < 0 || cachedAge > 7 * DAY_MS) {
    return { ...clocks, status: "stale", reason: "cache_time_unusable", urls: [] };
  }
  if (observedAge > 7 * DAY_MS) {
    return { ...clocks, status: "stale", reason: "observation_stale", urls: [] };
  }
  const items = Array.isArray(snapshot.items) ? snapshot.items : [];
  const urls = [...new Set(items.filter((row) => {
    const position = Number(row?.position);
    return Number.isInteger(position) && position >= 1 && position <= 10;
  }).map((row) => exactPage(row.url)).filter(Boolean))].slice(0, 10);
  if (urls.length < 5) return { ...clocks, status: "insufficient", reason: "sample_too_small", urls };
  return { ...clocks, status: "available", reason: observed_at ? null : "observation_time_unknown", urls };
}

export function compareMapping(a, b) {
  if (a.status !== "available" || b.status !== "available") {
    return { decision: "evidence_missing", reason: "sample_unavailable", shared_count: null, overlap_pct: null };
  }
  const shared = a.urls.filter((url) => b.urls.includes(url));
  const pct = Math.round(100 * shared.length / Math.max(a.urls.length, b.urls.length));
  const evidence = { shared_count: shared.length, overlap_pct: pct, shared_urls: shared.slice(0, 5) };
  if (!a.observed_at || !b.observed_at) return { ...evidence, decision: "manual_review", reason: "observation_time_unknown" };
  if (Math.abs(Date.parse(a.observed_at) - Date.parse(b.observed_at)) > 3 * DAY_MS) {
    return { ...evidence, decision: "manual_review", reason: "observations_too_far_apart" };
  }
  if (shared.length >= 3 && pct >= 50) {
    if (!a.intent || !b.intent) return { ...evidence, decision: "manual_review", reason: "intent_unknown" };
    if (a.intent !== b.intent) return { ...evidence, decision: "manual_review", reason: "intent_differs" };
    return { ...evidence, decision: "same_page_candidate", reason: "high_overlap_same_intent" };
  }
  if (shared.length <= 1 && pct <= 20) return { ...evidence, decision: "separate_page_review", reason: "low_overlap" };
  return { ...evidence, decision: "manual_review", reason: "overlap_inconclusive" };
}

export function buildMapping({ domain, sub = false, rows, snapshots, now = new Date() }) {
  const items = rows.map((row, index) => {
    const evidence = pageEvidence(snapshots[index], now);
    return {
      keyword: row.keyword,
      intent: intents.has(row.intent) ? row.intent : null,
      ...evidence,
      observed_own_urls: evidence.urls.filter((url) => ownPage(url, domain, sub)),
      target_url: ownPage(row.target_url, domain, sub),
    };
  });
  const pairs = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const first = items[i], second = items[j];
      const comparison = compareMapping(first, second);
      const sameAssignment = first.target_url === second.target_url;
      const conflict = (sameAssignment && comparison.decision === "separate_page_review")
        || (!sameAssignment && comparison.decision === "same_page_candidate");
      pairs.push({
        first: first.keyword, second: second.keyword, ...comparison,
        assignment_conflict: Boolean(first.target_url && second.target_url && conflict),
      });
    }
  }
  const available = items.filter((item) => item.status === "available").length;
  return {
    version: "page-mapping-v0.2",
    items: items.map(({ urls, ...item }) => ({ ...item, result_count: urls.length })),
    pairs,
    coverage: {
      keywords: items.length, available, missing: items.length - available,
      observation_time_known: items.filter((item) => item.status === "available" && item.observed_at).length,
    },
    note: "仅用缓存的桌面自然搜索结果，完整匹配 URL。阈值为项目复核规则。不会自动合并或建页；人工目标尚未验证，样本未观察到页面不代表未收录。",
  };
}
