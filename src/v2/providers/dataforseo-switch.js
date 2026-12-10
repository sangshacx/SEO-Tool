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
