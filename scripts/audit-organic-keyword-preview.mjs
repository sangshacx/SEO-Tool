import { readFile } from "node:fs/promises";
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

for (const market of markets) {
  try {
    const snapshot = await readOrganicKeywordsCache(cache, { target, ...market, depth: 100 });
    if (!snapshot || snapshot.data.target !== target) {
      console.log(JSON.stringify({ ...market, state: snapshot ? "target_mismatch" : "cache_missing" }));
      continue;
    }
    const { items, update_window: updates } = snapshot.data;
    const iso = (value) => typeof value === "string" && Number.isFinite(Date.parse(value))
      ? new Date(value).toISOString() : null;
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
