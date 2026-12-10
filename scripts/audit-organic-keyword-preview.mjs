import { readFile } from "node:fs/promises";
import { dashboardCurrentModuleSql, dashboardSampleSql, readPreviewDeploymentEvidence } from "./preview-parity-evidence.mjs";
import { readOrganicKeywordsCache } from "../src/v2/organic/organic-keywords-cache.js";

const target = "great-ocean-waterproof.com";
const markets = [
  { locationCode: 2840, languageCode: "en" },
  { locationCode: 2380, languageCode: "it" },
];
const { result: project } = JSON.parse(await readFile(process.argv[2], "utf8"));
const kvId = (environment) => {
  const binding = project?.deployment_configs?.[environment]?.kv_namespaces?.CACHE;
  return typeof binding === "string" ? binding : binding?.namespace_id || binding?.id;
};
const preview = kvId("preview");
const production = kvId("production");
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (project?.name !== "seo-tool" || project.production_branch !== "main"
    || !preview || !production || preview === production || !token || !account) {
  throw new Error("Preview KV audit requires verified isolated bindings and Cloudflare credentials.");
}

const base = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account)
  + "/storage/kv/namespaces/" + encodeURIComponent(preview) + "/values/";
const cache = {
  async get(key) {
    const response = await fetch(base + encodeURIComponent(key), {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  },
};
const iso = (value) => typeof value === "string" && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null;

for (const market of markets) {
  try {
    const snapshot = await readOrganicKeywordsCache(cache, { target, ...market, depth: 100 });
    if (!snapshot || snapshot.data.target !== target) {
      console.log(JSON.stringify({ ...market, state: snapshot ? "target_mismatch" : "cache_missing" }));
      continue;
    }
    const { items, update_window: updates } = snapshot.data;
    console.log(JSON.stringify({
      ...market, state: "cache_hit", sample_rows: items.length, source_depth: snapshot.cachedFromDepth,
      cached_at: iso(snapshot.cachedAt), newest_serp_update_in_source: iso(updates?.last_updated_at),
      rows_with_position: items.filter((item) => Number.isFinite(item?.position)).length,
      rows_with_search_volume: items.filter((item) => Number.isFinite(item?.search_volume)).length,
      rows_with_cpc_usd: items.filter((item) => Number.isFinite(item?.cpc_usd)).length,
      rows_with_keyword_metrics_timestamp: items.filter((item) => iso(item?.keyword_metrics_updated_at)).length,
    }));
  } catch (error) {
    // Report HTTP status only. Exceptions and values may contain resource identifiers or keyword data.
    const httpStatus = /^HTTP (\d{3})$/.exec(error?.message ?? "")?.[1];
    console.log(JSON.stringify({ ...market, state: "read_unavailable", http_status: httpStatus ? Number(httpStatus) : null }));
  }
}

const migrationConfig = JSON.parse(await readFile(new URL("../wrangler.migrations.jsonc", import.meta.url), "utf8"));
const d1Id = (environment) => {
  const binding = project.deployment_configs[environment]?.d1_databases?.DB;
  return typeof binding === "string" ? binding : binding?.database_id || binding?.id;
};
const previewDb = d1Id("preview");
const productionDb = d1Id("production");
if (!previewDb || !productionDb || previewDb === productionDb
    || previewDb !== migrationConfig.d1_databases[0]?.database_id) {
  throw new Error("Preview history audit requires the verified migration database.");
}

const marketParams = [target, ...markets.flatMap(({locationCode, languageCode}) => [locationCode, languageCode])];

async function readPreviewD1(sql) {
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account)
    + "/d1/database/" + encodeURIComponent(previewDb) + "/query", {
    // D1's query protocol uses POST. Both callers pass fixed, parameterized SELECT statements.
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ sql, params: marketParams }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const payload = await response.json();
  const query = payload.result?.[0];
  if (payload.success !== true || query?.success !== true || !Array.isArray(query.results)) throw new Error("D1 query unavailable");
  return query.results;
}

try {
  const rows = await readPreviewD1(dashboardSampleSql);
  for (const market of markets) {
    const row = rows.find((r) => r.location_code === market.locationCode && r.language_code === market.languageCode);
    console.log(JSON.stringify({
      ...market, state: "d1_history_read", snapshots: row?.snapshots ?? 0, latest_capture: iso(row?.latest_capture),
      ranked_keywords_known: row ? Boolean(row.ranked_keywords_known) : null,
      top_keyword_sample_rows: row?.top_keyword_sample_rows ?? null,
    }));
  }
} catch (error) {
  const httpStatus = /^HTTP (\d{3})$/.exec(error?.message ?? "")?.[1];
  console.log(JSON.stringify({ state: "d1_history_unavailable", http_status: httpStatus ? Number(httpStatus) : null }));
}

try {
  const rows = await readPreviewD1(dashboardCurrentModuleSql);
  for (const market of markets) {
    const modules = rows.filter(row => row.location_code === market.locationCode && row.language_code === market.languageCode);
    const organic = modules.find(row => row.module_id === "organic");
    const keywords = modules.find(row => row.module_id === "top_keywords");
    console.log(JSON.stringify({
      ...market, state: "d1_current_module_read",
      organic_available: organic ? Boolean(organic.available) : null,
      ranked_keywords_known: organic ? Boolean(organic.ranked_keywords_known) : null,
      organic_updated_at: iso(organic?.updated_at),
      top_keywords_available: keywords ? Boolean(keywords.available) : null,
      top_keywords_updated_at: iso(keywords?.updated_at),
      top_keyword_sample_rows: keywords?.sample_rows ?? null,
      rows_with_position: keywords?.rows_with_position ?? null,
      rows_with_volume: keywords?.rows_with_volume ?? null,
    }));
  }
} catch (error) {
  const httpStatus = /^HTTP (\d{3})$/.exec(error?.message ?? "")?.[1];
  console.log(JSON.stringify({ state: "d1_current_module_unavailable", http_status: httpStatus ? Number(httpStatus) : null }));
}

try {
  const evidence = await readPreviewDeploymentEvidence({
    accountBase: "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account),
    token, projectHost: project.subdomain, expectedCommit: process.env.GITHUB_SHA,
  });
  console.log(JSON.stringify({ state: "preview_deployment_evidence", ...evidence }));
} catch {
  console.log(JSON.stringify({ state: "preview_deployment_unavailable" }));
}
