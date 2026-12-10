export function contentScope(market){
 const domain=String(market?.domain??"").toLowerCase().trim(),location=Number(market?.location_code),language=String(market?.language_code??"").toLowerCase().trim();
 if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)||!Number.isSafeInteger(location)||location<=0||!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(language))return null;
 return {domain,location_code:location,language_code:language,key:[domain,location,language].join(":")};
}
export function readScopedPlan(storage,scope){
 if(!scope)return {items:[],clusters:null};
 try{const v=JSON.parse(storage.getItem("seo-pro-v2-content-workspace:"+scope.key)||"null");return {items:Array.isArray(v?.items)?v.items:[],clusters:v?.clusters??null};}catch{return {items:[],clusters:null};}
}
export function writeScopedPlan(storage,scope,items,clusters){
 if(!scope)throw Error("Choose a site and market first.");
 storage.setItem("seo-pro-v2-content-workspace:"+scope.key,JSON.stringify({items,clusters}));
}

const KNOWN_INTENTS = new Set(["informational", "commercial", "transactional", "navigational"]);
const topicKey = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export function topicCandidateIntent(keyword, items) {
  // Older saved clusters used "informational" when intent was absent. Consult the plan input.
  const value = items.find((item) => topicKey(item.keyword) === topicKey(keyword))?.intent;
  return KNOWN_INTENTS.has(value) ? value : null;
}

function contentCsv(headers, rows) {
  const cell = (value) => {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    const text = String(value ?? "");
    const safe = /^(?:\s*[=+\-@]|\s*[\t\r\n])/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

export function contentPlanCsv(items, scope) {
  const headers = [
    "Keyword", "Page Type", "Funnel", "Priority", "Content Direction", "Status", "Brief Ready",
    "Working Title", "Slug", "Primary CTA", "Cluster ID", "Cluster Role", "Manual Target URL",
    "Market Scope", "Input Source",
  ];
  const rows = items.map(item => [
    item.keyword, item.page_type, item.funnel, item.priority, item.angle, item.status,
    item.brief ? "Yes" : "No", item.brief?.working_title, item.brief?.slug, item.brief?.primary_cta,
    item.cluster_id, item.cluster_role, item.target_url, scope.key, item.source,
  ]);
  return contentCsv(headers, rows);
}

export function topicCandidateCsv(plan, items, scope) {
  const headers = [
    "Cluster", "Cluster ID", "Candidate Role", "Keyword", "Recorded Intent", "Priority",
    "Draft Page Type", "Draft Slug", "Pillar Topic Candidate", "Related Topic Candidate",
    "Evidence Status", "Page Verification", "Domain", "Location Code", "Language Code",
    "Rule Version", "Generated At",
  ];
  const rows = plan.clusters.flatMap((cluster) => cluster.pages.map((page) => [
    cluster.name, cluster.id, page.role, page.keyword, topicCandidateIntent(page.keyword, items),
    page.priority_score, page.page_type, page.suggested_slug, cluster.pillar_keyword,
    page.role === "supporting" ? cluster.pillar_keyword : null,
    "lexical_topic_candidates_only", "not_verified", scope.domain, scope.location_code, scope.language_code,
    plan.version, plan.generated_at,
  ]));
  return contentCsv(headers, rows);
}
