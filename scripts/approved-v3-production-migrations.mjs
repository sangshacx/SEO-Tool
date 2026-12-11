import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const phase = process.argv[2];
assert.ok(["before", "after"].includes(phase));
const projectPath = "/pages/projects/seo-tool";
const origin = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID);
const token = process.env.CLOUDFLARE_API_TOKEN;
const candidate = resolve("candidate");
const expectedCandidate = process.env.RELEASE_CANDIDATE;
const expectedMain = process.env.PRODUCTION_BASE;
const productionHost = "seo-tool-dme.pages.dev";

async function api(path, sql) {
  const response = await fetch(origin + path, {
    method: sql ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: sql ? JSON.stringify({ sql }) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.ok(response.ok, "Cloudflare read HTTP " + response.status);
  const result = await response.json();
  assert.equal(result.success, true, "Cloudflare read failed");
  return result.result;
}

async function verifyRef(branch, expected) {
  const url = "https://api.github.com/repos/sangshacx/SEO-Tool/git/ref/heads/" + branch;
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + process.env.GH_TOKEN },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(response.ok, "GitHub ref read HTTP " + response.status);
  assert.equal((await response.json()).object?.sha, expected, "Release branch moved: " + branch);
}

const project = await api(projectPath);
assert.equal(project.name, "seo-tool");
assert.equal(project.subdomain, productionHost);
assert.equal(project.production_branch, "main");
function binding(environment, kind, name, field) {
  const value = project.deployment_configs?.[environment]?.[kind]?.[name];
  return typeof value === "string" ? value : value?.[field] ?? value?.id;
}
const productionDb = binding("production", "d1_databases", "DB", "database_id");
const previewDb = binding("preview", "d1_databases", "DB", "database_id");
const productionKv = binding("production", "kv_namespaces", "CACHE", "namespace_id");
const previewKv = binding("preview", "kv_namespaces", "CACHE", "namespace_id");
const previewConfig = JSON.parse(await readFile(join(candidate, "wrangler.migrations.jsonc"), "utf8"));
assert.ok(productionDb && previewDb && productionDb !== previewDb && previewDb === previewConfig.d1_databases[0].database_id,
  "D1 production and preview boundaries could not be confirmed");
assert.ok(productionKv && previewKv && productionKv !== previewKv, "KV production and preview boundaries could not be confirmed");
const dbPath = "/d1/database/" + encodeURIComponent(productionDb);
async function rows(sql) {
  const result = await api(dbPath + "/query", sql);
  assert.ok(result?.[0]?.success && Array.isArray(result[0].results), "Production schema check returned no rows");
  return result[0].results;
}
assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: candidate, encoding: "utf8" }).trim(), expectedCandidate);
const expected = (await readdir(join(candidate, "migrations"))).filter(path => path.endsWith(".sql")).sort();
const ledger = (await rows("SELECT name FROM d1_migrations ORDER BY name")).map(row => row.name);
const approved = expected.slice(23);
assert.equal(expected.length, 31);
assert.deepEqual(approved.map(name => name.slice(0, 4)), ["0024", "0025", "0026", "0027", "0028", "0029", "0030", "0031"]);
const tables = [
  "gsc_query_page_market_daily", "seo_opportunity_score_snapshots", "seo_site_relevance_profiles",
  "gsc_sync_leases", "gsc_sync_request_attempts", "backlink_prospect_research",
  "translation_daily_usage", "backlink_link_observations", "backlink_outreach_events",
];

if (phase === "after") {
  assert.deepEqual(ledger, expected, "Production migration ledger is incomplete");
  const present = new Set((await rows("SELECT name FROM sqlite_master WHERE type = 'table'")).map(row => row.name));
  assert.ok(tables.every(name => present.has(name)), "Missing production tables after migration");
  console.log(JSON.stringify({ state: "production_d1_verified", ledger_entries: ledger.length, verified_tables: tables.length }));
} else {
  assert.deepEqual(ledger, expected.slice(0, 23), "Production ledger did not match the approved starting point");
  for (const name of approved) {
    const sql = await readFile(join(candidate, "migrations", name), "utf8");
    const statements = sql.replace(/--[^\n]*/g, "").split(";").map(text => text.trim()).filter(Boolean);
    assert.ok(statements.length && statements.every(text => /^CREATE (?:TABLE|INDEX) IF NOT EXISTS\b/i.test(text)),
      "Approved migration is not additive: " + name);
  }
  await Promise.all([verifyRef("main", expectedMain), verifyRef("codex/v3-production-candidate", expectedCandidate)]);
  const current = project.canonical_deployment;
  assert.ok(current?.environment === "production" && current.latest_stage?.status === "success"
    && current.deployment_trigger?.metadata?.commit_hash === expectedMain, "Live production rollback target changed");
  const paths = ["/v2.html", "/api/v2/sites"];
  const probes = await Promise.all(paths.map(async path => {
    const url = new URL(path, "https://" + productionHost);
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const location = response.headers.get("location");
    return {
      path, status: response.status,
      access_redirect: !!location && [302, 303, 307, 308].includes(response.status)
        && new URL(location, url).hostname.endsWith(".cloudflareaccess.com"),
    };
  }));
  console.log(JSON.stringify({ state: "production_access_precheck", probes }));
  assert.ok(probes.every(probe => probe.access_redirect), "Production edge Access protection could not be verified");
  const database = await api(dbPath);
  assert.ok(database?.name, "Could not confirm the production database name");
  const checkedAt = new Date().toISOString();
  const recovery = await api(dbPath + "/time_travel/bookmark");
  assert.ok(typeof recovery?.bookmark === "string" && recovery.bookmark, "Production Time Travel bookmark unavailable");
  console.log(JSON.stringify({
    state: "production_recovery_point_recorded", requested_at: checkedAt,
    bookmark_sha256: createHash("sha256").update(recovery.bookmark, "utf8").digest("hex"),
    rollback_commit: expectedMain,
  }));
  const wrangler = {
    name: "seo-tool-production-migrations",
    compatibility_date: previewConfig.compatibility_date,
    d1_databases: [{
      binding: "DB", database_name: database.name, database_id: productionDb,
      migrations_dir: join(candidate, "migrations"), migrations_table: "d1_migrations",
    }],
  };
  await writeFile(join(process.env.RUNNER_TEMP, "seo-production-migrations.json"), JSON.stringify(wrangler), { mode: 0o600, flag: "wx" });
  console.log(JSON.stringify({ state: "production_migration_authorized_baseline", pending: approved }));
}
