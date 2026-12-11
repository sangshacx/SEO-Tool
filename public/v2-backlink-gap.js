function number(value, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

const SORTERS = {
  opportunity: (left, right) => number(right.opportunity?.score) - number(left.opportunity?.score),
  coverage: (left, right) => number(right.metrics?.coverage_count) - number(left.metrics?.coverage_count),
  rank: (left, right) => number(right.metrics?.strongest_rank) - number(left.metrics?.strongest_rank),
  backlinks: (left, right) => number(right.metrics?.total_backlinks) - number(left.metrics?.total_backlinks),
  spam: (left, right) => number(left.metrics?.average_spam_score, 101) - number(right.metrics?.average_spam_score, 101),
  outreach: (left, right) => number(right.outreach?.quality_score, -1) - number(left.outreach?.quality_score, -1),
};

export function visibleBacklinkGapRows(items, { query = "", priority = "all", sort = "opportunity", hideSkip = false } = {}) {
  const normalizedQuery = String(query).trim().toLowerCase();
  const rows = (Array.isArray(items) ? items : []).filter((item) => {
    const score = number(item?.opportunity?.score);
    const coverage = number(item?.metrics?.coverage_count);
    const matchesQuery = !normalizedQuery
      || String(item?.domain ?? "").toLowerCase().includes(normalizedQuery)
      || (item?.competitors ?? []).some((competitor) => String(competitor?.domain ?? "").toLowerCase().includes(normalizedQuery));
    const matchesPriority = priority === "high" ? score >= 80
      : priority === "good" ? score >= 60
        : priority === "multi" ? coverage >= 2
          : true;
    return matchesQuery && matchesPriority && (!hideSkip || item?.outreach?.recommendation !== "skip");
  });
  return rows.sort(SORTERS[sort] ?? SORTERS.opportunity);
}

export function backlinkGapScoreBreakdown(item) {
  const components = item?.opportunity?.components ?? {};
  const show=v=>typeof v==="number"&&Number.isFinite(v)?v:"未知";
  return [
    `Authority ${show(components.authority)} × 35%`,
    `Coverage ${show(components.competitor_coverage)} × 30%`,
    `Evidence ${show(components.evidence)} × 20%`,
    `Quality ${show(components.quality)} × 15%`,
  ].join(" · ");
}

export function createBacklinkGapRequestGate() {
  let inFlight = null;
  return {
    get busy() {
      return inFlight !== null;
    },
    run(task) {
      if (inFlight) return inFlight;
      let operation;
      try {
        operation = Promise.resolve(task());
      } catch (error) {
        operation = Promise.reject(error);
      }
      inFlight = operation.finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}

export function backlinkGapStatusMessage(meta = {}) {
  if (meta.cached) return "外链机会读取成功：缓存命中，本次费用 $0。";
  if (meta.cache_stored === false) {
    return "外链机会读取成功：实际费用已记录，但缓存写入失败；重复查询可能再次计费。";
  }
  return "外链机会读取成功：实际费用已记录，当前页已缓存 7 天。";
}

function quote(value) {
  const text = String(value ?? "");
  const safe = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function backlinkGapCsv(rows) {
  const header = [
    "Referring Domain",
    "Opportunity Score",
    "Opportunity Label",
    "Authority (35%)",
    "Competitor Coverage (30%)",
    "Evidence (20%)",
    "Quality (15%)",
    "Competitor Coverage",
    "Competitors",
    "Strongest Rank",
    "Backlinks",
    "Spam Score",
  ];
  const lines = [header, ...(Array.isArray(rows) ? rows : []).map((item) => [
    item?.domain,
    item?.opportunity?.score,
    item?.opportunity?.label,
    item?.opportunity?.components?.authority,
    item?.opportunity?.components?.competitor_coverage,
    item?.opportunity?.components?.evidence,
    item?.opportunity?.components?.quality,
    item?.metrics?.coverage_count,
    (item?.competitors ?? []).map((competitor) => competitor?.domain).filter(Boolean).join("; "),
    item?.metrics?.strongest_rank,
    item?.metrics?.total_backlinks,
    item?.metrics?.average_spam_score,
  ])];
  return lines.map((row) => row.map(quote).join(",")).join("\n");
}

const PROSPECT_STATUS_LABELS = {
  all: "全部",
  new: "New",
  researching: "Researching",
  outreach: "Outreach Planned",
  contacted: "Contacted",
  won: "Link Won",
  rejected: "Rejected",
};

export function backlinkProspectStatusLabel(status) {
  return PROSPECT_STATUS_LABELS[status] ?? String(status ?? "");
}

export function selectedBacklinkOpportunityItems(items, selectedDomains) {
  const selected = selectedDomains instanceof Set ? selectedDomains : new Set(selectedDomains ?? []);
  return (Array.isArray(items) ? items : [])
    .filter((item) => selected.has(item?.domain))
    .map((item) => {
      const outreach = item.outreach ?? {};
      return {
        referring_domain: item.domain,
        competitor_domains: (item.competitors ?? []).map((competitor) => competitor?.domain).filter(Boolean),
        opportunity_score: item.opportunity?.score ?? null,
        opportunity_label: item.opportunity?.label ?? null,
        ...(outreach.recommendation ? {
          quality_score: outreach.quality_score ?? null,
          relevance_score: outreach.relevance_score ?? null,
          outreach_recommendation: outreach.recommendation,
          outreach_confidence: outreach.confidence ?? null,
          outreach_reasons: outreach.reasons ?? [],
          outreach_risk_types: outreach.risk_types ?? [],
        } : {}),
      };
    });
}

export function selectedRelevanceCheckDomains(items, selectedDomains) {
  const selected = selectedDomains instanceof Set ? selectedDomains : new Set(selectedDomains ?? []);
  return (Array.isArray(items) ? items : []).map((item) => item?.domain).filter((domain) => selected.has(domain)).slice(0, 10);
}

const OUTREACH_LABELS = {
  research_first: "Research First",
  possible: "Possible",
  low_value: "Low Value",
  skip: "Skip",
};

export function backlinkOutreachLabel(value) {
  return OUTREACH_LABELS[value] ?? String(value ?? "");
}

export function mergeBacklinkOutreachResults(items, results) {
  const byDomain = new Map((Array.isArray(results) ? results : []).map((item) => [item?.domain, item?.outreach]));
  return (Array.isArray(items) ? items : []).map((item) => byDomain.has(item?.domain)
    ? { ...item, outreach: structuredClone(byDomain.get(item.domain)) }
    : { ...item });
}

export function backlinkProspectsCsv(rows) {
  const header = [
    "Own Domain",
    "Referring Domain",
    "Competitors",
    "Opportunity Score",
    "Opportunity Label",
    "Status",
    "Notes",
    "Outreach Recommendation",
    "Quality Score",
    "Relevance Score",
    "Confidence",
    "Reasons",
    "First Discovered",
    "Updated At",
  ];
  const lines = [header, ...(Array.isArray(rows) ? rows : []).map((item) => [
    item?.own_domain,
    item?.referring_domain,
    (item?.competitor_domains ?? []).join("; "),
    item?.opportunity_score,
    item?.opportunity_label,
    backlinkProspectStatusLabel(item?.status),
    item?.notes,
    backlinkOutreachLabel(item?.outreach_recommendation),
    item?.quality_score,
    item?.relevance_score,
    item?.outreach_confidence,
    (item?.outreach_reasons ?? []).join("; "),
    item?.first_discovered_at,
    item?.updated_at,
  ])];
  return lines.map((row) => row.map(quote).join(",")).join("\n");
}

if (typeof window !== "undefined") {
  window.BacklinkGapView = {
    visibleBacklinkGapRows,
    backlinkGapScoreBreakdown,
    createBacklinkGapRequestGate,
    backlinkGapStatusMessage,
    backlinkGapCsv,
    backlinkProspectStatusLabel,
    selectedBacklinkOpportunityItems,
    selectedRelevanceCheckDomains,
    backlinkOutreachLabel,
    mergeBacklinkOutreachResults,
    backlinkProspectsCsv,
  };
}
