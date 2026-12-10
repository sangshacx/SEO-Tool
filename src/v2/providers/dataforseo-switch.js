export const DATAFORSEO_DISABLED_CODE = "DATAFORSEO_DISABLED";
export const DATAFORSEO_DISABLED_MESSAGE = "Live DataForSEO requests are disabled in this environment.";

export function isDataForSeoDisabled(env) {
  const configured = env?.DATAFORSEO_ENABLED;
  return configured !== undefined && configured !== true &&
    !(typeof configured === "string" && configured.trim().toLowerCase() === "true");
}

export function dataForSeoDisabledResponse(env) {
  if (!isDataForSeoDisabled(env)) return null;
  return Response.json({
    ok: false,
    error: { code: DATAFORSEO_DISABLED_CODE, message: DATAFORSEO_DISABLED_MESSAGE },
    meta: { actual_cost_usd: 0, task_count: 0, provider_requests: 0 },
  }, { status: 503, headers: { "Cache-Control": "no-store" } });
}

export function requireDataForSeoConsent(body, requestId, estimatedTaskCount = 1) {
  if (body?.allow_live_request === true) return null;
  return Response.json({
    ok: false,
    error: {
      code: "LIVE_REQUEST_CONFIRMATION_REQUIRED",
      message: "There is no cached result for this request. Confirm a live DataForSEO request to continue.",
    },
    meta: {
      request_id: requestId,
      cached: false,
      estimated_task_count: estimatedTaskCount,
      estimated_cost_usd: null,
      actual_cost_usd: 0,
      task_count: 0,
      provider_requests: 0,
    },
  }, { status: 409, headers: { "Cache-Control": "no-store" } });
}
