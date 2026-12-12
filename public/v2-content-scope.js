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

export function contentBriefVariant(item, template) {
  const stored = item?.brief_variants;
  if (stored && Object.hasOwn(stored, template)) return stored[template];
  return (item?.brief?.template ?? "standard") === template ? item?.brief ?? null : null;
}

export function rememberContentBrief(item, brief) {
  const previous = item.brief ? { [item.brief.template ?? "standard"]: item.brief } : {};
  item.brief_variants = { ...item.brief_variants, ...previous, [brief.template ?? "standard"]: brief };
  item.brief = brief;
}

function markdownText(value) {
  return String(value ?? "—").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/([\\`*_[\]<>#])/g, "\\$1");
}

export function contentBriefMarkdown(brief, scope) {
  const title = markdownText(brief.working_title);
  const intent = markdownText(brief.search_intent) + (brief.intent_source === "template_default" ? " (template default)" : "");
  const lines = [
    "# " + title, "",
    "- Target keyword: " + markdownText(brief.target_keyword),
    "- Brief template: " + markdownText(brief.template_label ?? "Standard"),
    ...(scope ? [
      "- Site: " + markdownText(scope.domain),
      "- Target market (location code): " + markdownText(scope.location_code),
      "- Market language: " + markdownText(scope.language_code),
    ] : []),
    "- Draft language: " + markdownText(brief.draft_language),
    "- Target language: " + markdownText(brief.target_language),
    "- Evidence status: " + markdownText(brief.evidence_status ?? "unverified"),
    "- Search intent: " + intent,
    "- Page type: " + markdownText(brief.page_type),
    "- Funnel: " + markdownText(brief.funnel_stage),
    "- Priority: " + markdownText(brief.priority_score),
    "- Suggested URL path: " + (brief.slug ? "/" + markdownText(brief.slug) + "/" : "—"),
    "", "## Title options", "", ...(brief.title_options ?? []).map(option => "- " + markdownText(option)),
    "", "## Meta description", "", markdownText(brief.meta_description),
    "", "## Content angle", "", markdownText(brief.content_angle), "",
  ];
  for (const row of brief.outline ?? []) {
    lines.push("## " + markdownText(row.heading), "");
    if (row.subheading) lines.push("### " + markdownText(row.subheading), "");
    if (row.goal && row.goal !== row.subheading) lines.push(markdownText(row.goal), "");
  }
  if (brief.faq_questions?.length) lines.push("## FAQ", "", ...brief.faq_questions.map(item => "- " + markdownText(item)), "");
  lines.push("## Primary CTA", "", markdownText(brief.primary_cta), "", "## Evidence checklist", "",
    ...(brief.evidence_checklist ?? ["Verify the draft before publication."]).map(item => "- [ ] " + markdownText(item)), "");
  return lines.join("\n");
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
