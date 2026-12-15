import { organicKeywordsCacheCandidates } from "../../../../src/v2/organic/organic-keywords-cache.js";
import { organicPagesCacheCandidates, projectOrganicPagesDepth } from "../../../../src/v2/organic/organic-pages-cache.js";
import { readCachedProviderTotal } from "../../../../src/v2/organic/provider-total.js";
import { partitionRecommendationEvidence, RECOMMENDATION_POLICY_VERSION } from "../../../../src/v2/intelligence/recommendation-scope.js";
import { readSiteRelevance } from "../../../../src/v2/storage/site-relevance-profile.js";
import { gscCountryForLocation, matchedCountryEvidence } from "../../../../src/v2/intelligence/country-evidence.js";
import { normalizeRelevanceProfile, classifyRelevance } from "../../../../src/v2/intelligence/site-relevance.js";
import { readHistoricalCtrBaseline, buildCtrBaseline } from "../../../../src/v2/intelligence/historical-ctr.js";
import { normalizeGscMarketScope, readGscMarketDiagnostics } from "../../../../src/v2/storage/gsc-market-diagnostics.js";
import { saveScoreSnapshot } from "../../../../src/v2/storage/opportunity-validation.js";
import { readBoundedJson } from "../../../../src/v2/providers/bounded-json.js";
import { requireGscAccess } from "../../../../src/v2/gsc/http.js";
import { buildOrganicOpportunities } from "../../../../src/v2/intelligence/organic-opportunities.js";
import { normalizeMarketRequest } from "../../../../src/v2/markets/request-market.js";
import { normalizeRelevantPagesDomain } from "../../../../src/v2/providers/dataforseo-relevant-pages.js";
import { getGscSiteMapping, readGscCannibalizationCandidates, readGscIntelligence, readGscSearchAppearanceCapabilities } from "../../../../src/v2/storage/gsc-search-analytics.js";
import { readGscGenerativeAiSummary } from "../../../../src/v2/storage/gsc-generative-ai.js";
import { buildGscGenerativeAiRecoveryAction, mergeGscGenerativeAiActions } from "../../../../src/v2/intelligence/gsc-generative-ai-actions.js";
import { enrichGscIntelligenceRows } from "../../../../src/v2/gsc/intelligence.js";
import { applyDecisionWorkflow } from "../../../../src/v2/intelligence/decision-workflow.js";
import { mergeCannibalizationActions } from "../../../../src/v2/intelligence/cannibalization-actions.js";
import { buildAiVisibilityRecoveryAction, mergeAiVisibilityActions } from "../../../../src/v2/intelligence/ai-visibility-actions.js";
import { readAiVisibilityHistorical, readAiVisibilityNewLost } from "../../../../src/v2/storage/ai-visibility.js";
import { buildAiPromptRecoveryAction, mergeAiPromptRecoveryActions } from "../../../../src/v2/intelligence/ai-prompt-actions.js";
import { listAiPromptTrackers, readAiPromptWorkflowOutcomes } from "../../../../src/v2/storage/ai-prompt-tracker.js";
import { getSeoActionWorkflowStats, listSeoActionWorkflow, listSeoActionWorkflowEvents, readSeoActionOutcomes } from "../../../../src/v2/storage/seo-action-workflow.js";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=UTF-8",
  "Cache-Control": "no-store",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function unwrap(entry) {
  return entry && typeof entry === "object" && Object.hasOwn(entry, "data") ? entry.data : entry;
}

async function readBest(cache, candidates, project) {
  for (const candidate of candidates) {
    const entry = await cache.get(candidate.key, "json");
    const data = unwrap(entry);
    if (!Array.isArray(data?.items)) continue;
    const snapshot = project ? project(data, candidate.depth) : data;
    return {
      data: { ...snapshot, items: snapshot.items.filter((row) => row && typeof row === "object" && !Array.isArray(row)) },
      cached_at: entry?.cached_at ?? data.generated_at ?? null,
      depth: candidate.depth,
    };
  }
  return null;
}

function describeCacheEvidence(cache, inputRows) {
  if (!cache) return null;
  const sampleRows = cache.data.items.length;
  return {
    available: sampleRows > 0,
    depth: cache.depth,
    cached_at: cache.cached_at,
    sample_rows: sampleRows,
    input_rows: inputRows.length,
    provider_total: readCachedProviderTotal(cache.data),
  };
}

function currentGscWindow(window) {
  if (!window?.current_start || !window?.current_end) return null;
  return { start: window.current_start, end: window.current_end };
}

export async function onRequestPost({ request, env }) {
  const denied=requireGscAccess(request);if(denied)return denied;
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  if (!env?.CACHE || !env?.DB) {
    return json({ ok: false, error: { code: "BINDINGS_MISSING", message: "Preview storage bindings are not configured." } }, 503);
  }

  let body;
  try { body = await readBoundedJson(request,{maxBytes:32768}); }
  catch { return json({ ok: false, error: { code: "INVALID_JSON", message: "Request body must be valid JSON." } }, 400); }

  const domain = normalizeRelevantPagesDomain(body?.target ?? body?.domain);
  if (!domain) {
    return json({ ok: false, error: { code: "VALIDATION_ERROR", field: "target", message: "Enter a valid root domain." } }, 400);
  }

  const recommendationScope=body?.recommendation_scope??"legacy_mixed";
  if(!["market","global_gsc","legacy_mixed"].includes(recommendationScope))return json({ok:false,error:{code:"INVALID_RECOMMENDATION_SCOPE",message:"Use market or global_gsc."}},400);
  let relevanceProfile;
  try { relevanceProfile = normalizeRelevanceProfile(body?.relevance_profile); }
  catch { return json({ok:false,error:{code:"INVALID_RELEVANCE_PROFILE",message:"Each relevance field accepts up to 80 phrases of 120 characters."}},400); }
  let gscMarketScope;
  try {gscMarketScope=normalizeGscMarketScope(body?.gsc_market_scope);} catch {return json({ok:false,error:{code:"INVALID_GSC_MARKET_SCOPE",message:"Use a three-letter country code and/or MOBILE, DESKTOP, TABLET."}},400);}
  let locationCode;
  let languageCode;
  try { ({ locationCode, languageCode } = normalizeMarketRequest(body)); }
  catch {
    return json({ ok: false, error: { code: "VALIDATION_ERROR", field: "market", message: "Select a supported country and language combination." } }, 400);
  }

  const managed = await env.DB.prepare("SELECT id, domain FROM site_profiles WHERE domain = ? LIMIT 1").bind(domain).first();
  if (!managed?.domain) {
    return json({
      ok: false,
      error: { code: "MANAGED_SITE_REQUIRED", message: "Opportunity Center is for a saved own-site profile. Add or select this site first." },
      meta: { request_id: requestId, actual_cost_usd: 0, provider_requests: 0 },
    }, 409);
  }

  let savedRelevance=null,relevanceStorage="unavailable";
  try{savedRelevance=await readSiteRelevance(env.DB,managed.id);relevanceStorage="d1";if(!Object.hasOwn(body,"relevance_profile"))relevanceProfile=savedRelevance.profile;}catch{}
  const [keywords, pages] = await Promise.all([
    readBest(env.CACHE, organicKeywordsCacheCandidates({
      target: domain,
      locationCode,
      languageCode,
      historicalSerpMode: "live",
      depth: 100,
    })),
    readBest(env.CACHE, organicPagesCacheCandidates({
      target: domain,
      locationCode,
      languageCode,
      depth: 100,
    }), projectOrganicPagesDepth),
  ]);

  let gscStored = null;
  let gscQueryPageStored = null;
  let gscCannibalizationStored = null;
  let gscRows = [];
  let gscQueryPageRows = [];
  try {
    const coverageRequests = new Map();
    const coverageOptions = { coverageCache: env.CACHE, coverageRequests };
    [gscStored, gscQueryPageStored, gscCannibalizationStored] = await Promise.all([
      readGscIntelligence(env.DB, {
        siteDomain: domain,
        view: "pages",
        days: 28,
        limit: 200,
        ...coverageOptions,
      }),
      readGscIntelligence(env.DB, {
        siteDomain: domain,
        view: "query_page",
        days: 28,
        limit: 200,
        ...coverageOptions,
      }),
      readGscCannibalizationCandidates(env.DB, {
        siteDomain: domain,
        days: 28,
        limit: 50,
        ...coverageOptions,
      }),
    ]);
    const completeComparison = (coverage) => Number(coverage?.current_days ?? 0) === 28 &&
      Number(coverage?.previous_days ?? 0) === 28;
    const pageComparisonAvailable = completeComparison(gscStored?.coverage);
    const queryPageComparisonAvailable = completeComparison(gscQueryPageStored?.coverage);
    gscRows = enrichGscIntelligenceRows(gscStored?.rows ?? [], {
      view: "pages",
      comparisonAvailable: pageComparisonAvailable,
    });
    gscQueryPageRows = enrichGscIntelligenceRows(gscQueryPageStored?.rows ?? [], {
      view: "query_page",
      comparisonAvailable: queryPageComparisonAvailable,
    });
  } catch (error) {
    console.error(JSON.stringify({
      message: "Opportunity Center GSC evidence read failed",
      request_id: requestId,
      error: error instanceof Error ? error.message : String(error),
    }));
  }

  const aiPlatforms = [
    "google",
    ...(Number(locationCode) === 2840 && String(languageCode).toLowerCase() === "en" ? ["chat_gpt"] : []),
  ];
  let aiVisibilityEvidence = [];
  try {
    aiVisibilityEvidence = await Promise.all(aiPlatforms.map(async (platform) => {
      const [historical, newLost] = await Promise.all([
        readAiVisibilityHistorical(env.DB, {
          target: domain,
          platform,
          locationCode,
          languageCode,
          limit: 24,
        }),
        readAiVisibilityNewLost(env.DB, {
          target: domain,
          platform,
          locationCode,
          languageCode,
          limit: 24,
        }),
      ]);
      return {
        platform,
        historical,
        new_lost: newLost,
        action: buildAiVisibilityRecoveryAction({
          target: domain,
          platform,
          historical,
          newLost,
        }),
      };
    }));
  } catch (error) {
    console.error(JSON.stringify({
      message: "Opportunity Center AI visibility evidence read failed",
      request_id: requestId,
      error: error instanceof Error ? error.message : String(error),
    }));
    aiVisibilityEvidence = [];
  }

  let aiPromptTrackers = [];
  try {
    aiPromptTrackers = await listAiPromptTrackers(env.DB, {
      siteDomain: domain,
      locationCode,
      languageCode,
      includePaused: true,
    });
  } catch (error) {
    console.error(JSON.stringify({
      message: "Opportunity Center Prompt Tracker evidence read failed",
      request_id: requestId,
      error: error instanceof Error ? error.message : String(error),
    }));
    aiPromptTrackers = [];
  }
  const aiPromptActions = aiPromptTrackers
    .map((tracker) => buildAiPromptRecoveryAction({ target: domain, tracker }))
    .filter(Boolean);

  let gscGenerativeSummary = null;
  let gscGenerativeAppearance = null;
  try {
    const [mapping, capability] = await Promise.all([
      getGscSiteMapping(env.DB, domain),
      readGscSearchAppearanceCapabilities(env.DB, domain),
    ]);
    if (
      mapping?.property &&
      capability?.selected?.property === mapping.property &&
      capability?.selected_appearance
    ) {
      gscGenerativeAppearance = capability.selected_appearance;
      gscGenerativeSummary = await readGscGenerativeAiSummary(env.DB, {
        siteDomain: domain,
        appearance: gscGenerativeAppearance,
        days: 28,
        limit: 20,
      });
    }
  } catch (error) {
    console.error(JSON.stringify({
      message: "Opportunity Center GSC Generative AI evidence read failed",
      request_id: requestId,
      error: error instanceof Error ? error.message : String(error),
    }));
    gscGenerativeSummary = null;
    gscGenerativeAppearance = null;
  }
  const gscGenerativeAction = buildGscGenerativeAiRecoveryAction({
    target: domain,
    selectedAppearance: gscGenerativeAppearance,
    summary: gscGenerativeSummary,
  });

  const input={keywordRows:keywords?.data?.items??[],pageRows:pages?.data?.items??[],gscPageRows:gscRows,gscQueryPageRows,overlapRows:gscCannibalizationStored?.rows??[]};
  const scoped=recommendationScope==="legacy_mixed"?null:partitionRecommendationEvidence({scope:recommendationScope,language:languageCode,profile:relevanceProfile,...input});
  const keywordRows = scoped?.keywordRows ?? input.keywordRows;
  const pageRows = scoped?.pageRows ?? input.pageRows;
  const sources = {
    organic_keywords: describeCacheEvidence(keywords, keywordRows),
    top_pages: describeCacheEvidence(pages, pageRows),
    gsc_pages: (gscStored?.latest_date || gscQueryPageStored?.latest_date) ? {
      available: true,
      scope: "property_global",
      comparison_required_days: 28,
      latest_date: gscStored?.latest_date ?? gscQueryPageStored?.latest_date ?? null,
      coverage: gscStored?.coverage ?? gscQueryPageStored?.coverage ?? null,
      stored_rows: gscRows.length,
      query_page_rows: gscQueryPageRows.length,
    } : null,
    ai_visibility: aiVisibilityEvidence.some((item) => item.historical.length || item.new_lost.length) ? {
      available: true,
      source: "d1",
      platforms: aiVisibilityEvidence
        .filter((item) => item.historical.length || item.new_lost.length)
        .map((item) => item.platform),
    } : null,
    ai_prompt_tracker: aiPromptTrackers.some((item) => (item?.trend?.observation_count ?? 0) > 0) ? {
      available: true,
      source: "d1",
      tracked_prompts: aiPromptTrackers.length,
      observed_prompts: aiPromptTrackers.filter((item) => (item?.trend?.observation_count ?? 0) > 0).length,
    } : null,
    gsc_generative_ai: gscGenerativeSummary?.latest_date ? {
      available: true,
      source: "d1",
      scope: "property_global",
      appearance: gscGenerativeAppearance,
      latest_date: gscGenerativeSummary.latest_date,
      coverage_days: gscGenerativeSummary.coverage_days,
      trend_status: gscGenerativeSummary?.trend?.status ?? null,
      change_code: gscGenerativeSummary?.trend?.change?.code ?? null,
    } : null,
  };
  let ctrBaseline = buildCtrBaseline();
  try {
    ctrBaseline = await readHistoricalCtrBaseline(env.DB,{siteId:managed.id,property:gscQueryPageStored?.property,window:gscQueryPageStored?.window});
  } catch (error) {
    console.error(JSON.stringify({message:"Historical CTR baseline unavailable",request_id:requestId,error:error instanceof Error?error.message:String(error)}));
  }
  const country=recommendationScope==="market"?gscCountryForLocation(locationCode):null;
  let countryEvidence={country,available:false,reason:"not_market_scope",matched_rows:0,rows:[],baseline:null};
  if(recommendationScope==="market"){let diagnostic=null;try{const mapping=await getGscSiteMapping(env.DB,domain);if(country&&mapping?.property)diagnostic=await readGscMarketDiagnostics(env.DB,{siteId:managed.id,property:mapping.property,scope:{country,device:null}});}catch{}
    countryEvidence=matchedCountryEvidence({diagnostic,keywordRows:(scoped?.keywordRows??[]).filter(x=>classifyRelevance(x.keyword,relevanceProfile).status!=="excluded"),country});}
  const scoringSources = {
    ...sources,
    organic_keywords: keywordRows.length ? sources.organic_keywords : null,
    top_pages: pageRows.length ? sources.top_pages : null,
    gsc_pages: recommendationScope !== "market" ? sources.gsc_pages : countryEvidence.available
      ? { available: true, scope: "country_exact_keyword_page", country, coverage: countryEvidence.coverage }
      : null,
  };
  const baseData = buildOrganicOpportunities({
    target: domain,
    keywordRows,
    pageRows,
    gscPageRows: scoped?.gscPageRows??input.gscPageRows,
    gscQueryPageRows: recommendationScope==="market"?countryEvidence.rows:scoped?.gscQueryPageRows??input.gscQueryPageRows,
    sources:scoringSources,
    relevanceProfile,
    ctrBaseline:recommendationScope==="market"?countryEvidence.baseline:ctrBaseline,
  });
  if(scoped){baseData.formula={...baseData.formula,version:baseData.formula.version+"+"+RECOMMENDATION_POLICY_VERSION+"-"+recommendationScope+(recommendationScope==="market"?"+country-match-v1":"")};baseData.recommendation_scope=recommendationScope;baseData.formula.priority_score=recommendationScope==="market"?"DataForSEO base + up to 20 from exact matched country GSC query/page; no global fallback; capped at 100":"GSC-only evidence score (0–20); architecture review uses a separate triage scale";}
  const rawData = scoped ? mergeCannibalizationActions(baseData,scoped.overlapRows,{limit:25}) : mergeGscGenerativeAiActions(
    mergeAiPromptRecoveryActions(
      mergeAiVisibilityActions(
        mergeCannibalizationActions(
          baseData,
          (gscCannibalizationStored?.rows ?? []).filter(row => classifyRelevance(row.query, relevanceProfile).status !== "excluded"),
          { limit: 25 },
        ),
        aiVisibilityEvidence.map((item) => item.action).filter(Boolean),
        { limit: 25 },
      ),
      aiPromptActions,
      { limit: 25 },
    ),
    [gscGenerativeAction].filter(Boolean),
    { limit: 25 },
  );

  let workflowRows = [];
  let workflowEvents = [];
  let workflowStats = null;
  let workflowOutcomes = [];
  let aiPromptWorkflowOutcomes = [];
  let workflowSource = "d1";
  try {
    [workflowRows, workflowEvents, workflowStats, workflowOutcomes, aiPromptWorkflowOutcomes] = await Promise.all([
      listSeoActionWorkflow(env.DB, domain),
      listSeoActionWorkflowEvents(env.DB, domain, { limit: 30 }),
      getSeoActionWorkflowStats(env.DB, domain),
      readSeoActionOutcomes(env.DB, domain, { limit: 10, windowDays: 7 }),
      readAiPromptWorkflowOutcomes(env.DB, { siteDomain: domain, limit: 10 }),
    ]);
  } catch (error) {
    workflowSource = "unavailable";
    console.error(JSON.stringify({
      message: "Decision workflow read failed",
      request_id: requestId,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
  const data = applyDecisionWorkflow(rawData, workflowRows, new Date());
  data.sources=sources; // source availability is distinct from score inputs
  data.scoring_evidence = {
    gsc: scoringSources.gsc_pages ? {
      scope: scoringSources.gsc_pages.scope,
      country: scoringSources.gsc_pages.country ?? null,
      page_window: recommendationScope === "market" ? null : currentGscWindow(gscStored?.window),
      query_page_window: recommendationScope === "market"
        ? { start: countryEvidence.window.start, end: countryEvidence.window.end }
        : currentGscWindow(gscQueryPageStored?.window),
    } : null,
  };
  const {rows:countryRows,baseline:countryBaseline,...countryMeta}=countryEvidence;
  data.country_evidence=countryMeta;
  data.relevance_storage={source:relevanceStorage,revision:savedRelevance?.revision??null,updated_at:savedRelevance?.updated_at??null,profile:savedRelevance?.profile??null,override:Object.hasOwn(body,"relevance_profile")};
  if(recommendationScope==="market"){data.disclaimer="Selected DataForSEO market plus only fresh, 28-day uncapped country-specific GSC query/page matches. GSC query language is not verified. Scores are uncalibrated triage.";data.formula.ctr_screen="Matched country Query+Page: same-country prior 28-day baseline when eligible, otherwise provisional position-specific thresholds; never uses property-global CTR.";data.formula.confidence="Page-specific evidence, not a probability; GSC query language and business relevance remain unverified."; }
  data.ctr_baseline=recommendationScope==="market"?countryBaseline:ctrBaseline;
  data.recommendation_scope=recommendationScope;
  data.scope_review=scoped?{version:RECOMMENDATION_POLICY_VERSION,count:scoped.review_count,rows:scoped.review,note:"Held for review, not proven irrelevant. URL locale is only a hint. Page-level aggregate signals may still include unrelated queries. AI signals remain in their separate workspace."}:null;
  if(body?.capture_score_snapshot===true){try{data.score_snapshot=await saveScoreSnapshot(env.DB,{siteId:managed.id,locationCode,languageCode,data:baseData,relevanceProfile});}catch{data.score_snapshot={error:"Snapshot storage unavailable; migration required."};}}
  data.analysis_scope = {recommendations:recommendationScope,dataforseo:{location_code:locationCode,language_code:languageCode},gsc:{scope:"property_global",country:null,device:null,language:null,joint_dimensions_available:true},note:recommendationScope==="market"?(countryEvidence.available?"Current market: DataForSEO + matching "+country+" GSC query/page evidence; GSC language unknown.":"Current market: DataForSEO only; country GSC not eligible ("+countryEvidence.reason+"). No global fallback."):recommendationScope==="global_gsc"?"Recommendations use site-wide GSC only; selected DataForSEO market does not constrain these results.":"Legacy mixed view; selected market applies to DataForSEO only."};
  if(gscMarketScope){
    try {
      const mapping=await getGscSiteMapping(env.DB,domain);
      data.gsc_market_diagnostics=await readGscMarketDiagnostics(env.DB,{siteId:managed.id,property:mapping?.property,scope:gscMarketScope});
    }catch{
      data.gsc_market_diagnostics={scope:gscMarketScope,available:false,rows:[],note:"Joint storage not available. Apply migration and sync explicitly. No global fallback."};
    }
  }
  data.workflow_summary = {
    ...(data.workflow_summary ?? {}),
    source: workflowSource,
    activity_count: workflowEvents.length,
  };
  data.gsc_overlap_summary = {
    candidate_count: gscCannibalizationStored?.rows?.length ?? 0,
    latest_date: gscCannibalizationStored?.latest_date ?? null,
    model: "gsc-query-overlap-v0.1",
    actual_cost_usd: 0,
  };
  data.ai_visibility_summary = {
    candidate_count: aiVisibilityEvidence.filter((item) => item.action).length,
    platforms: aiVisibilityEvidence.map((item) => ({
      platform: item.platform,
      historical_points: item.historical.length,
      new_lost_points: item.new_lost.length,
      recovery_candidate: Boolean(item.action),
    })),
    model: "ai-visibility-recovery-v0.1",
    source: "d1",
    actual_cost_usd: 0,
  };
  data.ai_prompt_tracker_summary = {
    tracked_prompts: aiPromptTrackers.length,
    observed_prompts: aiPromptTrackers.filter((item) => (item?.trend?.observation_count ?? 0) > 0).length,
    candidate_count: aiPromptActions.length,
    total_observations: aiPromptTrackers.reduce((sum, item) => sum + (Number(item?.trend?.observation_count) || 0), 0),
    total_actual_cost_usd: Math.round(aiPromptTrackers.reduce((sum, item) => sum + (Number(item?.trend?.total_actual_cost_usd) || 0), 0) * 1e8) / 1e8,
    model: "ai-prompt-recovery-v0.1",
    source: "d1",
    actual_cost_usd: 0,
  };
  data.gsc_generative_ai_summary = {
    available: Boolean(gscGenerativeSummary?.latest_date),
    appearance: gscGenerativeAppearance,
    latest_date: gscGenerativeSummary?.latest_date ?? null,
    coverage_days: gscGenerativeSummary?.coverage_days ?? 0,
    trend: gscGenerativeSummary?.trend ?? null,
    candidate_count: gscGenerativeAction ? 1 : 0,
    scope: "property_global",
    model: "gsc-generative-recovery-v0.1",
    source: "d1",
    actual_cost_usd: 0,
  };
  data.workflow_stats = workflowStats;
  data.workflow_activity = workflowEvents;
  data.workflow_outcomes = workflowOutcomes;
  data.ai_prompt_workflow_outcomes = aiPromptWorkflowOutcomes;
  data.ai_prompt_workflow_outcome_summary = {
    total: aiPromptWorkflowOutcomes.length,
    ready: aiPromptWorkflowOutcomes.filter((item) => item.status === "ready").length,
    waiting: aiPromptWorkflowOutcomes.filter((item) => item.status === "waiting_for_post_observation").length,
    recovered: aiPromptWorkflowOutcomes.filter((item) =>
      ["citation_recovered", "mention_recovered"].includes(item?.observed?.code)
    ).length,
    regressed: aiPromptWorkflowOutcomes.filter((item) =>
      ["citation_lost", "mention_lost"].includes(item?.observed?.code)
    ).length,
    source: "d1",
    actual_cost_usd: 0,
  };
  const missing = [];
  if (!keywords) missing.push("organic_keywords");
  if (!pages) missing.push("top_pages");
  const empty = ["organic_keywords", "top_pages"].filter((source) => sources[source]?.sample_rows === 0);

  return json({
    ok: true,
    data: {
      ...data,
      missing_sources: missing,
      empty_sources: empty,
      optional_missing_sources: [
        ...(!sources.gsc_pages ? ["gsc_pages"] : []),
        ...(!sources.ai_visibility ? ["ai_visibility_history"] : []),
        ...(!sources.ai_prompt_tracker ? ["ai_prompt_tracker"] : []),
        ...(!sources.gsc_generative_ai ? ["gsc_generative_ai"] : []),
      ],
    },
    meta: {
      request_id: requestId,
      source: "cache_d1_only",
      actual_cost_usd: 0,
      task_count: 0,
      provider_requests: 0,
      duration_ms: Date.now() - startedAt,
    },
  });
}

export function onRequestGet() {
  return json({ ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use POST for Opportunity Center." } }, 405);
}
