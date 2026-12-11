import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { formatOpportunityCacheEvidence, opportunityEvidenceLines, organicOpportunityPanelMarkup, summarizeOpportunityCounts } from "../public/v2-organic-opportunity-ui.js";

const opportunityUiSource = await readFile(new URL("../public/v2-organic-opportunity-ui.js", import.meta.url), "utf8");

test("Opportunity Center UI keeps the decision layer explicitly cache-only", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/Opportunity Center/);
  assert.match(markup,/固定 \$0/);
  assert.match(markup,/Recalculate · \$0/);
  assert.match(markup,/Organic Keywords/);
  assert.match(markup,/Top Pages/);
  assert.doesNotMatch(markup,/allow_live_request/);
});

test("Opportunity Center summary groups recovery and growth actions without hiding raw engine actions", () => {
  const counts=summarizeOpportunityCounts({summary:{total_pages:8,action_counts:{optimize:3,recover:1,reclaim:1,scale:2,protect:1}}});
  assert.deepEqual(counts,{total:8,optimize:3,recover:2,growth:3});
});

test("Opportunity source labels distinguish missing, cached zero and rows submitted for evaluation", () => {
  const empty = { sample_rows: 0, input_rows: 0, depth: 1000, provider_total: 0, cached_at: "2026-12-09T08:30:00Z" };
  assert.equal(formatOpportunityCacheEvidence(null, "market"), "缺少缓存");
  assert.match(formatOpportunityCacheEvidence(empty, "market"), /缓存 0 行.*提供商总数 0.*深度 1000.*2026-12-09/);
  const sample = { ...empty, sample_rows: 5, input_rows: 2, provider_total: 87 };
  assert.match(formatOpportunityCacheEvidence(sample, "market"), /缓存 5 行.*评估输入 2 行.*提供商总数 87/);
  assert.match(formatOpportunityCacheEvidence(sample, "global_gsc"), /全站 GSC 模式不使用此来源/);
  assert.doesNotMatch(formatOpportunityCacheEvidence(sample, "global_gsc"), /评估输入 2 行/);
  assert.match(formatOpportunityCacheEvidence({ ...sample, provider_total: null }, "market"), /提供商总数未知/);
});

test("market action evidence discloses the matched country and period without attributing global or suggested-only data", () => {
  const item = {
    scoring_inputs: { organic_keywords: true, top_pages: false, gsc_page_aggregate: false, gsc_query_page: true },
    query: "membrana", query_source: "gsc_query_page",
    evidence: { position: 8, impressions: 280, clicks: 0, search_volume: 500 },
  };
  const data = {
    recommendation_scope: "market",
    analysis_scope: { dataforseo: { location_code: 2380, language_code: "it" } },
    sources: {
      organic_keywords: { cached_at: "2026-12-09T05:00:00Z" },
      top_pages: { cached_at: "2026-12-08T05:00:00Z" },
    },
    scoring_evidence: { gsc: {
      scope: "country_exact_keyword_page", country: "ITA",
      query_page_window: { start: "2026-11-09", end: "2026-12-06" },
    } },
  };
  const lines = opportunityEvidenceLines(item, data).join("\n");
  assert.match(lines, /Organic Keywords.*2380 \/ it.*2026-12-09/);
  assert.match(lines, /GSC Query\+Page.*ITA.*2026-11-09.*2026-12-06.*搜索语言未知/);
  assert.match(lines, /membrana.*曝光 280.*点击 0/);
  assert.doesNotMatch(lines, /Top Pages|全站|月均搜索量/);
  const wrongScope = { ...data, scoring_evidence: { gsc: { scope: "property_global" } } };
  assert.doesNotMatch(opportunityEvidenceLines(item, wrongScope).join("\n"), /全站|日期范围/);
});

test("site-wide GSC disclosures report the used page period without claiming keyword evidence", () => {
  const data = {
    recommendation_scope: "global_gsc",
    sources: { organic_keywords: { cached_at: "2026-12-09T00:00:00Z" } },
    scoring_evidence: { gsc: { scope: "property_global", page_window: { start: "2026-11-01", end: "2026-11-28" } } },
  };
  const lines = opportunityEvidenceLines({
    url: "https://example.com/", evidence: { organic_keywords: true, gsc_page_aggregate: true },
  }, data).join("\n");
  assert.match(lines, /GSC 页面汇总.*全站.*2026-11-01.*2026-11-28/);
  assert.doesNotMatch(lines, /Organic Keywords|GSC Query\+Page/);
});


test("Opportunity Center surfaces optional GSC evidence and its score adjustment", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/data-v2-opportunity-source="gsc_pages"/);
  assert.match(markup,/Open GSC Performance/);
  assert.match(markup,/GSC Reality/);
  assert.match(markup,/没有 GSC 时保持原基础分/);
});


test("Opportunity Center distinguishes DataForSEO and real GSC query quick wins", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/GSC Performance/);
  assert.match(opportunityUiSource,/DFS /);
  assert.match(opportunityUiSource,/GSC /);
  assert.match(opportunityUiSource,/gsc_query_opportunities/);
  assert.match(opportunityUiSource,/provider_match/);
  assert.match(opportunityUiSource,/Research QW/);
});


test("Opportunity Center exposes a unified transparent Next Best Action card", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/#1 NEXT BEST ACTION/);
  assert.match(markup,/data-v2-next-best-action-score/);
  assert.match(markup,/data-v2-next-best-action-page/);
  assert.match(markup,/data-v2-next-best-action-query/);
  assert.match(markup,/data-v2-next-best-action-source/);
  assert.match(markup,/Open Page Keywords/);
  assert.match(markup,/Research Recommended Query/);
  assert.match(opportunityUiSource,/next_best_action/);
  assert.match(opportunityUiSource,/gsc_query_page/);
  assert.match(opportunityUiSource,/dataforseo_cache/);
});


test("Opportunity Center renders a Top 5 actionable queue separately from the full page table", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/TOP ACTION QUEUE/);
  assert.match(markup,/data-v2-action-queue-count/);
  assert.match(markup,/data-v2-action-queue-body/);
  assert.match(markup,/Monitor 已排除/);
  assert.match(opportunityUiSource,/action_queue/);
  assert.match(opportunityUiSource,/v2-action-queue-workstream/);
  assert.match(opportunityUiSource,/data-v2-opportunity-page/);
  assert.match(opportunityUiSource,/data-v2-opportunity-keyword/);
});


test("Opportunity Center exposes zero-cost persistent workflow controls without live-provider flags", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/<th>Workflow<\/th>/);
  assert.match(opportunityUiSource,/\/api\/v2\/organic\/action-workflow/);
  assert.match(opportunityUiSource,/data-v2-workflow-status/);
  assert.match(opportunityUiSource,/Start/);
  assert.match(opportunityUiSource,/Snooze 7d/);
  assert.match(opportunityUiSource,/Reopen/);
  assert.match(opportunityUiSource,/7\*86400000/);
  assert.match(opportunityUiSource,/只写 D1，本次费用 \$0/);
  assert.doesNotMatch(opportunityUiSource,/allow_live_request/);
  assert.doesNotMatch(opportunityUiSource,/provider_requests\s*:/);
});


test("Decision Queue distinguishes visible Top 5 from active candidates and hidden workflow items", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/data-v2-action-queue-count/);
  assert.match(markup,/data-v2-action-queue-candidates/);
  assert.match(markup,/data-v2-action-queue-hidden/);
  assert.match(markup,/active candidates/);
  assert.match(markup,/hidden/);
  assert.match(opportunityUiSource,/workflow_summary\?\.active_candidates/);
  assert.match(opportunityUiSource,/workflow_summary\?\.suppressed/);
});


test("Opportunity Center renders recent D1 workflow activity without another external request", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/RECENT WORKFLOW ACTIVITY/);
  assert.match(markup,/data-v2-workflow-activity-count/);
  assert.match(markup,/data-v2-workflow-activity-body/);
  assert.match(markup,/D1 only · \$0/);
  assert.match(opportunityUiSource,/workflow_activity/);
  assert.match(opportunityUiSource,/event\.from_status/);
  assert.match(opportunityUiSource,/event\.to_status/);
  assert.match(opportunityUiSource,/from\+" → "\+to/);
  assert.match(opportunityUiSource,/v2-workflow-transition/);
  assert.match(opportunityUiSource,/events\.slice\(0,10\)/);
});


test("Opportunity Center shows zero-cost SEO workflow execution statistics", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/Completed · 7d/);
  assert.match(markup,/Started · 7d/);
  assert.match(markup,/In Progress/);
  assert.match(markup,/Snoozed/);
  assert.match(markup,/Completed · 30d/);
  for(const key of ["completed_7d","started_7d","in_progress","snoozed","completed_30d"]){
    assert.match(markup,new RegExp('data-v2-workflow-stat="'+key+'"'));
  }
  assert.match(opportunityUiSource,/workflow_stats/);
  assert.match(opportunityUiSource,/last_7_days/);
  assert.match(opportunityUiSource,/last_30_days/);
});


test("Workflow tasks support editable notes and preserve notes on ordinary status changes", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/<th>Note<\/th>/);
  assert.match(opportunityUiSource,/Add Note/);
  assert.match(opportunityUiSource,/Edit Note/);
  assert.match(opportunityUiSource,/Save Note/);
  assert.match(opportunityUiSource,/data-v2-workflow-note-input/);
  assert.match(opportunityUiSource,/data-v2-workflow-note-save/);
  assert.match(opportunityUiSource,/Object\.hasOwn\(extra,"note"\)/);
  assert.match(opportunityUiSource,/payload\.note=extra\.note/);
  assert.match(opportunityUiSource,/note updated/);
});


test("editing a Snoozed workflow note preserves the existing snooze deadline", () => {
  assert.match(opportunityUiSource,/v2WorkflowSnoozeUntil/);
  assert.match(opportunityUiSource,/Object\.hasOwn\(extra,"note"\).*v2WorkflowSnoozeUntil/s);
  assert.match(opportunityUiSource,/button\.dataset\.v2WorkflowSnoozeUntil/);
  assert.match(opportunityUiSource,/new Date\(Date\.now\(\)\+7\*86400000\)/);
});


test("Opportunity Center renders observational GSC Outcome Validation for completed actions", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/OUTCOME VALIDATION/);
  assert.match(markup,/data-v2-workflow-outcome-ready/);
  assert.match(markup,/data-v2-workflow-outcome-total/);
  assert.match(markup,/data-v2-workflow-outcomes-body/);
  assert.match(markup,/observational only/);
  assert.match(markup,/不证明这些变化由该 SEO 动作造成/);
  assert.match(opportunityUiSource,/workflow_outcomes/);
  assert.match(opportunityUiSource,/waiting_for_post_data/);
  assert.match(opportunityUiSource,/collecting_post_data/);
  assert.match(opportunityUiSource,/page_fallback/);
  assert.match(opportunityUiSource,/position_improvement/);
});


test("architecture overlap tasks hand off directly to the GSC Potential Cannibalization view", () => {
  assert.match(opportunityUiSource,/Open GSC Overlap/);
  assert.match(opportunityUiSource,/data-v2-opportunity-gsc-overlap/);
  assert.match(opportunityUiSource,/activateTab\?\.\(section,"gsc"\)/);
  assert.match(opportunityUiSource,/data-v2-gsc-performance-view="cannibalization"/);
  assert.match(opportunityUiSource,/review_cannibalization/);
});


test("Opportunity Center exposes AI History as optional zero-cost D1 evidence", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/data-v2-opportunity-source="ai_visibility"/);
  assert.match(markup,/AI History/);
  assert.match(markup,/Open AI Visibility/);
  assert.match(opportunityUiSource,/source === "ai_visibility"/);
  assert.match(opportunityUiSource,/Ready · D1/);
  assert.match(opportunityUiSource,/AI History ready · D1/);
});

test("AI recovery tasks route to AI Visibility instead of pretending the workflow label is a keyword", () => {
  assert.match(opportunityUiSource,/dataforseo_ai_history/);
  assert.match(opportunityUiSource,/AI History · D1/);
  assert.match(opportunityUiSource,/ai_visibility_recovery/);
  assert.match(opportunityUiSource,/v2OpportunityAiVisibility/);
  assert.match(opportunityUiSource,/Open AI Visibility/);
  assert.match(opportunityUiSource,/globalThis\.location\.hash="ai-visibility"/);
  assert.match(opportunityUiSource,/gsc_generative_ai_d1/);
  assert.match(opportunityUiSource,/nextBestOpenPage\.hidden = aiWorkspace/);
});


test("Opportunity Center exposes Prompt Tracker D1 evidence and routes Prompt loss actions to AI Visibility", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/data-v2-opportunity-source="ai_prompt_tracker"/);
  assert.match(markup,/Prompt Tracker/);
  assert.match(markup,/Open Prompt Tracker/);
  assert.match(opportunityUiSource,/source === "ai_prompt_tracker"/);
  assert.match(opportunityUiSource,/Prompt Tracker ready · D1/);
  assert.match(opportunityUiSource,/ai_prompt_tracker_d1/);
  assert.match(opportunityUiSource,/ai_prompt_recovery/);
  assert.match(opportunityUiSource,/Prompt Tracker · D1/);
  assert.match(opportunityUiSource,/dataforseo_ai_history/);
  assert.match(opportunityUiSource,/ai_prompt_tracker_d1/);
  assert.match(opportunityUiSource,/gsc_generative_ai_d1/);
  assert.match(opportunityUiSource,/Open AI Visibility/);
});


test("Opportunity Center keeps GSC and AI Prompt outcome validation in separate observational sections", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/完成后的 GSC 表现变化/);
  assert.match(markup,/AI OUTCOME VALIDATION · D1/);
  assert.match(markup,/完成后的 Prompt mention \/ citation 变化/);
  assert.match(markup,/data-v2-ai-prompt-outcome-recovered/);
  assert.match(markup,/data-v2-ai-prompt-outcomes-body/);
  assert.match(opportunityUiSource,/ai_prompt_workflow_outcomes/);
  assert.match(opportunityUiSource,/ai_prompt_workflow_outcome_summary/);
  assert.match(opportunityUiSource,/citation_recovered/);
  assert.match(opportunityUiSource,/item\.status\|\|"waiting"/);
  assert.match(markup,/等待下一次真实 Prompt Test observation/);
  assert.match(opportunityUiSource,/模型回答变化不证明/);
});

test("AI Prompt outcome styling distinguishes recovered, lost and waiting observations", async () => {
  const css=await readFile(new URL("../public/v2-organic-intelligence.css",import.meta.url),"utf8");
  assert.match(css,/data-outcome="citation_recovered"/);
  assert.match(css,/data-outcome="mention_recovered"/);
  assert.match(css,/data-outcome="citation_lost"/);
  assert.match(css,/data-outcome="mention_lost"/);
  assert.match(css,/data-outcome="waiting_for_post_observation"/);
  assert.match(css,/\.v2-ai-prompt-outcome-prompt/);
});


test("Opportunity Center exposes property-global GSC Generative evidence and routes recovery reviews only to AI Visibility", () => {
  const markup=organicOpportunityPanelMarkup();
  assert.match(markup,/data-v2-opportunity-source="gsc_generative_ai"/);
  assert.match(markup,/GSC Generative/);
  assert.match(markup,/Property-global first-party/);
  assert.match(opportunityUiSource,/source === "gsc_generative_ai"/);
  assert.match(opportunityUiSource,/property-global/);
  assert.match(opportunityUiSource,/gsc_generative_ai_d1/);
  assert.match(opportunityUiSource,/gsc_generative_recovery/);
  assert.match(opportunityUiSource,/GSC Generative · D1/);
  assert.match(opportunityUiSource,/Open AI Visibility/);
});

test("Market and global GSC are separate explicit recommendation views",()=>{const markup=organicOpportunityPanelMarkup();assert.match(markup,/data-v2-recommendation-scope/);assert.match(markup,/value="market"/);assert.match(markup,/value="global_gsc"/);assert.match(markup,/data-v2-score-scope-formula/);assert.match(markup,/待核查线索/);assert.match(opportunityUiSource,/recommendation_scope:recommendationScope\(\)/);});
