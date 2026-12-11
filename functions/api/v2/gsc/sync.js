import {acquireSyncLease,renewSyncLease,releaseSyncLease,readSyncBudget,reserveSyncAttempt,SYNC_LIMITS} from "../../../../src/v2/storage/gsc-sync-guard.js";
import {readGscPartitionHistory} from "../../../../src/v2/storage/gsc-history-plan.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import { queryGscSearchAnalytics } from "../../../../src/v2/providers/google-search-console.js";
import { getGscAccessToken } from "../../../../src/v2/gsc/connection-service.js";
import { GSC_DIMENSION_SETS, gscSyncDates, normalizeGscSyncRequest } from "../../../../src/v2/gsc/sync-plan.js";
import {
  completedGscSyncDates,
  getGscSiteMapping,
  latestGscSyncRun,
  recordGscSyncRun,
  replaceGscAnalyticsPartition,
} from "../../../../src/v2/storage/gsc-search-analytics.js";
import { normalizeRegistrableDomain } from "../../../../src/v2/storage/registrable-domain.js";
import { gscJson, gscMappedError, requireGscAccess } from "../../../../src/v2/gsc/http.js";

async function readBody(request) {
  const contentType = request.headers.get("content-type") || "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    const error = new Error("Content-Type must be application/json.");
    error.code = "UNSUPPORTED_MEDIA_TYPE";
    error.httpStatus = 415;
    throw error;
  }
  try {
    const body = await readBoundedJson(request,{maxBytes:8192});
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.code = "INVALID_JSON";
    error.httpStatus = 400;
    throw error;
  }
}

function normalizeSiteDomain(value) {
  const domain = normalizeRegistrableDomain(value);
  if (!domain) {
    const error = new Error("A valid managed site domain is required.");
    error.code = "GSC_SITE_DOMAIN_REQUIRED";
    error.httpStatus = 400;
    throw error;
  }
  return domain;
}

export async function onRequestGet({ request, env }) {
  const denied = requireGscAccess(request);
  if (denied) return denied;
  if (!env?.DB) return gscJson({ ok: false, error: { code: "GSC_DB_MISSING", message: "D1 binding is not configured." } }, 503);
  try {
    const domain = normalizeSiteDomain(new URL(request.url).searchParams.get("site_domain"));
    const latest = await latestGscSyncRun(env.DB, domain);
    return gscJson({
      ok: true,
      data: { site_domain: domain, latest_sync: latest ?? null },
      meta: { actual_cost_usd: 0, provider_requests: 0 },
    });
  } catch (error) {
    return gscMappedError(error, "GSC_SYNC_STATUS_FAILED");
  }
}

export async function onRequestPost({ request, env }) {
  const denied = requireGscAccess(request);
  if (denied) return denied;
  if (!env?.DB) return gscJson({ ok: false, error: { code: "GSC_DB_MISSING", message: "D1 binding is not configured." } }, 503);

  const startedAt = new Date().toISOString();
  let body;
  let siteDomain;
  let plan;
  let mapping;

  try {
    body = await readBody(request);
    siteDomain = normalizeSiteDomain(body.site_domain);
    plan = normalizeGscSyncRequest(body);
    mapping = await getGscSiteMapping(env.DB, siteDomain);
    if (body.expected_property && body.expected_property!==mapping?.property) {throw Object.assign(new Error("Search Console mapping changed; reload the plan."),{code:"GSC_MAPPING_CHANGED",httpStatus:409});}
    if (!mapping) {
      const error = new Error("Map a Search Console property to this site before syncing.");
      error.code = "GSC_SITE_NOT_MAPPED";
      error.httpStatus = 409;
      throw error;
    }
  } catch (error) {
    return gscMappedError(error, "GSC_SYNC_VALIDATION_FAILED");
  }

  if(plan.backfill_days*plan.dimension_sets.length>SYNC_LIMITS.request_max)return gscJson({ok:false,error:{code:"GSC_REQUEST_BUDGET_EXCEEDED",message:"At most 28 Search Analytics partitions per standard sync request."}},400);
  let owner;
  try{owner=await acquireSyncLease(env.DB);}catch(error){
    if(error?.code==="GSC_SYNC_BUSY")return gscMappedError(error);
    return gscJson({ok:false,error:{code:"GSC_SYNC_GUARD_UNAVAILABLE",message:"Sync guard unavailable. Apply migration 0027 before syncing."}},503);
  }
  try{
  // Recheck the mapping after acquiring the lock; avoid racing a previous sync.
  const currentMapping=await getGscSiteMapping(env.DB,siteDomain);
  if(currentMapping?.property!==mapping.property||currentMapping?.site_profile_id!==mapping.site_profile_id)return gscJson({ok:false,error:{code:"GSC_MAPPING_CHANGED",message:"Search Console mapping changed; reload."}},409);
  const requestedDates = gscSyncDates(plan.target_date, plan.backfill_days);
  let completedDates;
  try {
    completedDates = await completedGscSyncDates(env.DB, {
      siteProfileId: mapping.site_profile_id,
      property: mapping.property,
      dates: requestedDates,
      dimensionSets: plan.dimension_sets,
      minimumRowLimit: plan.row_limit_per_set,
    });
  } catch (error) {
    return gscMappedError(error, "GSC_SYNC_HISTORY_CHECK_FAILED");
  }
  let history=null;
  if(body.history_partition===true){
    if(plan.backfill_days!==1||plan.dimension_sets.length!==1||body.expected_property!==mapping.property)return gscJson({ok:false,error:{code:"INVALID_HISTORY_PARTITION",message:"History sync requires one date, one dimension and current mapped property."}},400);
    try{history=await readGscPartitionHistory(env.DB,{siteId:mapping.site_profile_id,property:mapping.property,start:plan.target_date,end:plan.target_date});}catch(error){return gscMappedError(error,"GSC_SYNC_HISTORY_CHECK_FAILED");}
    const last=history.get(plan.target_date+"|"+plan.dimension_sets[0]);
    if(last?.status==="synced"||last?.status==="capped"&&last.row_limit>=plan.row_limit_per_set)completedDates.add(plan.target_date);
    if(last?.status==="retry"&&last.row_limit>plan.row_limit_per_set)return gscJson({ok:false,error:{code:"GSC_ROW_CAP_DOWNGRADE",message:"Retry at the previous or higher row cap."}},409);
  }
  const datesToSync = requestedDates.filter((date) => !completedDates.has(date));
  const skippedDates = requestedDates.filter((date) => completedDates.has(date));
  const boundedBackfill = body.bounded_backfill === true && plan.backfill_days > 1;
  // A full seven-day window can exceed the Workers Free D1 invocation limit.
  const batchDates = boundedBackfill ? datesToSync.slice(0, 1) : datesToSync;

  if (!datesToSync.length) {
    const completedAt = new Date().toISOString();
    return gscJson({
      ok: true,
      data: {
        site_domain: siteDomain,
        property: mapping.property,
        target_date: plan.target_date,
        backfill_days: plan.backfill_days,
        requested_dates: requestedDates,
        synced_dates: [],
        skipped_dates: skippedDates,
        ...(boundedBackfill ? { remaining_dates: [] } : {}),
        dimension_sets: plan.dimension_sets,
        row_limit_per_set: plan.row_limit_per_set,
        status: "success",
        results: [],
        errors: [],
        truncated_sets: [],
        truncated_partitions: [],
        rows_received: 0,
        rows_written: 0,
        disclaimer: "All requested dates already have successful sync runs at an equal or deeper row cap, so no Google request was made.",
      },
      meta: {
        actual_cost_usd: 0,
        provider_requests: 0,
        started_at: startedAt,
        completed_at: completedAt,
      },
    });
  }

  let token;
  try {
    const budget=await readSyncBudget(env.DB,mapping.property);
    if(!budget.remaining)return gscJson({ok:false,error:{code:"GSC_LOCAL_BUDGET_EXHAUSTED",message:"Daily application query budget exhausted; resets at 00:00 UTC."}},429);
    await renewSyncLease(env.DB,owner);
    token = await getGscAccessToken(env);
  } catch (error) {
    return gscMappedError(error, "GSC_SYNC_AUTH_FAILED");
  }

  const results = [];
  const errors = [];
  const truncatedSets = new Set();
  const truncatedPartitions = [];
  const syncedDates = [];
  let providerRequests = 0;
  let rowsReceived = 0;
  let rowsWritten = 0;

  let halt=false;
  for (const targetDate of batchDates) {
    if(halt)break;
    const dateStartedAt = new Date().toISOString();
    const dateResults = [];
    const dateErrors = [];
    const dateTruncatedSets = [];
    const dateAttemptedSets=[];
    let dateProviderRequests = 0;
    let dateRowsReceived = 0;
    let dateRowsWritten = 0;

    for (const dimensionSet of plan.dimension_sets) {
      try {
        if(request.signal?.aborted)throw Object.assign(Error("Client cancelled; reload history."),{code:"GSC_SYNC_CANCELLED",httpStatus:409});
        await renewSyncLease(env.DB,owner);
        const liveMapping=await getGscSiteMapping(env.DB,siteDomain);
        if(liveMapping?.property!==mapping.property||liveMapping?.site_profile_id!==mapping.site_profile_id)throw Object.assign(Error("Mapping changed; reload history."),{code:"GSC_MAPPING_CHANGED",httpStatus:409});
        await reserveSyncAttempt(env.DB,{owner,property:mapping.property});
        dateAttemptedSets.push(dimensionSet);
        providerRequests += 1;
        dateProviderRequests += 1;
        const response = await queryGscSearchAnalytics({
          accessToken: token.accessToken,
          property: mapping.property,
          startDate: targetDate,
          endDate: targetDate,
          dimensions: GSC_DIMENSION_SETS[dimensionSet],
          rowLimit: plan.row_limit_per_set,
          startRow: 0,
          searchType: "web",
          dataState: "final",
        });

        const truncated = response.has_more === true;
        if (truncated) {
          truncatedSets.add(dimensionSet);
          dateTruncatedSets.push(dimensionSet);
          truncatedPartitions.push({ date: targetDate, dimension_set: dimensionSet });
        }
        rowsReceived += response.rows.length;
        dateRowsReceived += response.rows.length;

        await renewSyncLease(env.DB,owner);
        const saved = await replaceGscAnalyticsPartition(env.DB, {
          siteProfileId: mapping.site_profile_id,
          property: mapping.property,
          date: targetDate,
          dimensionSet,
          rows: response.rows,
        });
        rowsWritten += saved.rows_written;
        dateRowsWritten += saved.rows_written;

        const result = {
          target_date: targetDate,
          dimension_set: dimensionSet,
          dimensions: GSC_DIMENSION_SETS[dimensionSet],
          rows_received: response.rows.length,
          rows_written: saved.rows_written,
          truncated,
        };
        dateResults.push(result);
        results.push(result);
      } catch (error) {
        const failure = {
          target_date: targetDate,
          dimension_set: dimensionSet,
          code: error?.code || "GSC_SYNC_DIMENSION_FAILED",
          message: error?.message || "Sync failed.",
        };
        dateErrors.push(failure);
        errors.push(failure);
        // Stop on any failure, including quota, lost lease, database or transport errors.
        halt=true;break;
      }
    }

    const dateCompletedAt = new Date().toISOString();
    const dateStatus = dateErrors.length
      ? dateResults.length ? "partial" : "error"
      : "success";
    if (dateResults.length) syncedDates.push(targetDate);

    try {
      if(dateAttemptedSets.length){await renewSyncLease(env.DB,owner);await recordGscSyncRun(env.DB, {
        site_profile_id: mapping.site_profile_id,
        property: mapping.property,
        target_date: targetDate,
        dimension_sets: dateAttemptedSets,
        row_limit_per_set: plan.row_limit_per_set,
        provider_requests: dateProviderRequests,
        rows_received: dateRowsReceived,
        rows_written: dateRowsWritten,
        truncated_sets: dateTruncatedSets,
        status: dateStatus,
        error_code: dateErrors[0]?.code ?? null,
        started_at: dateStartedAt,
        completed_at: dateCompletedAt,
      });}
    } catch (error) {
      halt=true;errors.push({target_date:targetDate,code:"GSC_SYNC_LEDGER_FAILED",message:"Sync ledger write failed; reload before retrying."});
      console.error(JSON.stringify({
        message: "GSC sync run logging failed",
        target_date: targetDate,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  const completedAt = new Date().toISOString();
  const status = errors.length
    ? results.length ? "partial" : "error"
    : "success";

  if (!results.length && errors.length) {
    const error = new Error(errors[0].message);
    error.code = errors[0].code;
    error.httpStatus = ["GSC_QUOTA_EXCEEDED","GSC_LOCAL_BUDGET_EXHAUSTED"].includes(errors[0].code)?429:errors[0].code==="GSC_AUTH_EXPIRED"?401:errors[0].code==="GSC_ACCESS_DENIED"?403:["GSC_SYNC_LEASE_LOST","GSC_MAPPING_CHANGED","GSC_SYNC_CANCELLED"].includes(errors[0].code)?409:502;
    return gscMappedError(error, "GSC_SYNC_FAILED");
  }

  return gscJson({
    ok: true,
    data: {
      site_domain: siteDomain,
      property: mapping.property,
      target_date: plan.target_date,
      backfill_days: plan.backfill_days,
      requested_dates: requestedDates,
      synced_dates: syncedDates,
      skipped_dates: skippedDates,
      ...(boundedBackfill ? { remaining_dates: datesToSync.slice(batchDates.length) } : {}),
      dimension_sets: plan.dimension_sets,
      row_limit_per_set: plan.row_limit_per_set,
      status,
      results,
      errors,
      truncated_sets: [...truncatedSets],
      truncated_partitions: truncatedPartitions,
      rows_received: rowsReceived,
      rows_written: rowsWritten,
      disclaimer: truncatedPartitions.length
        ? "At least one date/dimension partition reached the configured row cap; stored data for that partition is intentionally partial."
        : "Search Console may still omit some query/page rows because the Search Analytics API exposes top rows under internal limits.",
    },
    meta: {
      actual_cost_usd: 0,
      provider_requests: providerRequests,
      started_at: startedAt,
      completed_at: completedAt,
    },
  });
  }catch(error){return gscMappedError(error,"GSC_SYNC_GUARD_FAILED");}
  finally{try{await releaseSyncLease(env.DB,owner);}catch{/* lease expires; never delete a different owner */}}
}
