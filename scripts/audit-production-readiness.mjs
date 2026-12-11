import { readFile, readdir } from "node:fs/promises";

const { result: project } = JSON.parse(await readFile(process.argv[2], "utf8"));
function binding(environment) {
  const db = project?.deployment_configs?.[environment]?.d1_databases?.DB;
  return typeof db === "string" ? db : db?.database_id ?? db?.id;
}
const production = binding("production");
const preview = binding("preview");
if (project?.name !== "seo-tool" || project.production_branch !== "main" || !production || !preview || production === preview) {
  throw new Error("Expected separate production and preview D1 bindings for seo-tool");
}

const oauthBindingNames = [
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GSC_TOKEN_ENCRYPTION_KEY",
  "GOOGLE_OAUTH_REDIRECT_URI",
];
function inspectBindingNames(bindings) {
  if (bindings === undefined) return null;
  return Object.fromEntries(oauthBindingNames.map(name => [name, Object.hasOwn(bindings ?? {}, name)]));
}
console.log(JSON.stringify({
  state: "gsc_oauth_binding_names",
  production: inspectBindingNames(project.deployment_configs.production.env_vars ?? null),
  canonical_production: inspectBindingNames(project.canonical_deployment?.env_vars),
  preview: inspectBindingNames(project.deployment_configs.preview.env_vars ?? null),
}));

const account = encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID);
const origin = "https://api.cloudflare.com/client/v4/accounts/" + account;
async function readApi(path, sql) {
  const response = await fetch(origin + path, {
    method: sql ? "POST" : "GET",
    headers: { Authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN, "Content-Type": "application/json" },
    body: sql ? JSON.stringify({ sql }) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Cloudflare read returned HTTP " + response.status);
  const payload = await response.json();
  if (!payload.success) throw new Error("Cloudflare read failed");
  return payload.result;
}

// Fixed SELECT statements. Report schema metadata and migration filenames only.
const queryPath = "/d1/database/" + encodeURIComponent(production) + "/query";
const checkedAt = new Date().toISOString();
const [schemaResult, deployed, bookmark, candidate] = await Promise.allSettled([
  readApi(queryPath, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"),
  readApi("/pages/projects/seo-tool/deployments?env=production&per_page=10"),
  readApi("/d1/database/" + encodeURIComponent(production) + "/time_travel/bookmark"),
  readApi("/pages/projects/seo-tool/deployments?env=preview&per_page=25"),
]);
console.log(JSON.stringify({
  state: "production_recovery_point_read",
  checked_at: checkedAt,
  bookmark_available: bookmark.status === "fulfilled" && Boolean(bookmark.value?.bookmark),
  failure: bookmark.status === "rejected" ? bookmark.reason?.message : null,
}));
const candidateDeployment = candidate.status === "fulfilled" && Array.isArray(candidate.value)
  ? candidate.value.find(item => item.environment === "preview" && item.latest_stage?.status === "success"
    && item.deployment_trigger?.metadata?.branch === "codex/v3-production-candidate")
  : null;
const candidateHost = /^https:\/\/[a-z0-9-]+\.seo-tool-dme\.pages\.dev\/?$/.test(candidateDeployment?.url ?? "")
  ? new URL(candidateDeployment.url).hostname : null;
console.log(JSON.stringify({
  state: "release_candidate_preview_read",
  commit: candidateDeployment?.deployment_trigger?.metadata?.commit_hash ?? null,
  host: candidateHost,
}));
for (const [label, host] of [["production", "seo-tool-dme.pages.dev"], ["release_candidate", candidateHost]]) {
  if (!host) continue;
  const paths = ["/v2.html", "/api/v2/sites"];
  const probes = await Promise.allSettled(paths.map(async path => {
    const url = new URL(path, "https://" + host);
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const location = response.headers.get("location");
    const accessRedirect = Boolean(location && [301, 302, 303, 307, 308].includes(response.status)
      && new URL(location, url).hostname.endsWith(".cloudflareaccess.com"));
    return { path, status: response.status, access_redirect: accessRedirect };
  }));
  console.log(JSON.stringify({
    state: label + "_anonymous_access",
    paths: probes.map((probe, index) => probe.status === "fulfilled" ? probe.value : { path: paths[index], unavailable: true }),
  }));
}
const previous = deployed.status === "fulfilled" && Array.isArray(deployed.value)
  ? deployed.value.filter(item => item.environment === "production" && item.latest_stage?.status === "success").slice(0, 2)
  : [];
console.log(JSON.stringify({
  state: "production_deployment_read",
  available: deployed.status === "fulfilled",
  canonical_commit: project.canonical_deployment?.deployment_trigger?.metadata?.commit_hash ?? null,
  canonical_status: project.canonical_deployment?.latest_stage?.status ?? null,
  git_source_type: project.source?.type ?? null,
  production_auto_deploy: project.source?.config?.production_deployments_enabled ?? null,
  successful: previous.map(item => ({
    captured_at: item.created_on, commit: item.deployment_trigger?.metadata?.commit_hash ?? null,
  })),
}));
const tables = schemaResult.status === "fulfilled" ? schemaResult.value?.[0]?.results : null;
if (!Array.isArray(tables)) {
  console.log(JSON.stringify({ state: "production_schema_read_unavailable" }));
} else {
  const names = new Set(tables.map(row => row.name));
  const expected = (await readdir(new URL("../migrations/", import.meta.url))).filter(name => name.endsWith(".sql")).sort();
  let rows = [];
  if (names.has("d1_migrations")) {
    const ledger = await readApi(queryPath, "SELECT name FROM d1_migrations ORDER BY name");
    rows = ledger?.[0]?.results;
    if (!Array.isArray(rows)) throw new Error("Production migration ledger read unavailable");
  }
  const profiles = names.has("site_profiles") ? await readApi(queryPath, "SELECT EXISTS(SELECT 1 FROM site_profiles) AS initialized") : null;
  const applied = new Set(rows.map(row => row.name));
  console.log(JSON.stringify({
    state: "production_schema_read",
    ledger_exists: names.has("d1_migrations"),
    table_count: names.size,
    expected_migrations: expected.length,
    matched_migrations: expected.filter(name => applied.has(name)).length,
    untracked_ledger_rows: rows.filter(row => !expected.includes(row.name)).length,
    filenames_absent_from_ledger: expected.filter(name => !applied.has(name)),
    api_usage_exists: names.has("api_usage"),
    site_profiles_initialized: profiles?.[0]?.results?.[0]?.initialized === 1,
    site_profiles_exists: names.has("site_profiles"),
    gsc_country_table_exists: names.has("gsc_query_page_market_daily"),
  }));
}
