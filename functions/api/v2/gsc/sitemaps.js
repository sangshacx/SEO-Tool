import { getGscAccessToken } from "../../../../src/v2/gsc/connection-service.js";
import { gscJson, gscMappedError, requireGscAccess } from "../../../../src/v2/gsc/http.js";
import { listGscSitemaps } from "../../../../src/v2/providers/google-search-console.js";
import { getGscSiteMapping } from "../../../../src/v2/storage/gsc-search-analytics.js";
import { normalizeRegistrableDomain } from "../../../../src/v2/storage/registrable-domain.js";

export async function onRequestGet({ request, env }) {
  const denied = requireGscAccess(request);
  if (denied) return denied;
  const fail = (code, message, status) => gscJson({ ok: false, error: { code, message } }, status);
  const siteDomain = normalizeRegistrableDomain(new URL(request.url).searchParams.get("site_domain"));
  if (!siteDomain) return fail("GSC_SITE_DOMAIN_REQUIRED", "Choose a valid managed site.", 400);
  if (!env?.DB) return fail("GSC_DB_MISSING", "D1 binding is not configured.", 503);
  try {
    const mapping = await getGscSiteMapping(env.DB, siteDomain);
    if (!mapping?.property) return fail("GSC_MAPPING_REQUIRED", "Map this site to a Search Console property first.", 409);
    const { accessToken } = await getGscAccessToken(env);
    const rows = await listGscSitemaps({ accessToken, property: mapping.property });
    const current = await getGscSiteMapping(env.DB, siteDomain);
    if (current?.property !== mapping.property) {
      return fail("GSC_MAPPING_CHANGED", "The Search Console property changed. Reload the list.", 409);
    }
    return gscJson({
      ok: true,
      data: { site_domain: siteDomain, property: mapping.property, retrieved_at: new Date().toISOString(), rows },
      meta: { source: "google_search_console", actual_cost_usd: 0, provider_requests: 1 },
    });
  } catch (error) {
    return gscMappedError(error, "GSC_SITEMAPS_FAILED");
  }
}

export async function onRequest(context) {
  return context.request.method === "GET" ? onRequestGet(context)
    : gscJson({ ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET to list sitemaps." } }, 405, { Allow: "GET" });
}
