import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { dashboardCurrentModuleSql, dashboardHistorySampleLimit, dashboardSampleSql, previewKvFailure, previewKvReadSettings, readPreviewDeploymentEvidence } from "../scripts/preview-parity-evidence.mjs";

test("Cloudflare deployment evidence follows pagination and excludes production and failed deployments", async () => {
  const dates = ["2026-12-09", "2026-12-10"];
  const make = (branch, commit, created_on, status = "success", environment = "preview") => ({
    environment, created_on, latest_stage: { status },
    deployment_trigger: { metadata: { branch, commit_hash: commit } },
    url: "https://abc.seo-tool.pages.dev",
    internal: "private fixture value",
  });
  const sha = "a".repeat(40);
  const old = "b".repeat(40);
  const calls = [];
  const evidence = await readPreviewDeploymentEvidence({
    accountBase: "https://api.cloudflare.com/client/v4/accounts/fixture",
    token: "fixture-token", projectHost: "seo-tool.pages.dev", expectedCommit: sha,
    fetchImpl: async url => {
      const page = new URL(url).searchParams.get("page");
      calls.push(page);
      const result = page === "1"
        ? [make("codex/v3-audit-handover", old, dates[0]), make("audit/opportunities-v05", old, dates[0], "success", "production")]
        : [make("codex/v3-audit-handover", sha, dates[1]), make("audit/opportunities-v05", old, dates[0]),
          make("codex/v3-audit-handover", old, dates[1], "failure")];
      return Response.json({ success: true, result, result_info: { total_pages: 2 } });
    },
  });
  assert.deepEqual(calls, ["1", "2"]);
  assert.equal(evidence.listComplete, true);
  assert.deepEqual(evidence.branches.map(value => value.commit), [sha, old, null]);
  assert.deepEqual(evidence.branches.map(value => value.matchesCheckedCommit), [true, false, null]);
  assert.ok(!JSON.stringify(evidence).includes("private fixture value"));
});

test("D1 preview sample counts preserve 0, missing, and out-of-scope records without emitting rows", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE site_dashboard_snapshots(id INTEGER PRIMARY KEY, site_domain TEXT, location_code INTEGER, language_code TEXT, captured_at TEXT, modules_json TEXT)");
  const put = db.prepare("INSERT INTO site_dashboard_snapshots(site_domain, location_code, language_code, captured_at, modules_json) VALUES(?, ?, ?, ?, ?)");
  function snapshot(site, location, language, date, organic, keywords) {
    put.run(site, location, language, date, JSON.stringify({
      organic: { availability: "available", data: organic },
      ...(keywords !== undefined && { top_keywords: { availability: "available", data: { rows: keywords } } }),
    }));
  }
  snapshot("own.test", 2840, "en", "2026-12-08", { organic_keywords: 2 }, []);
  snapshot("own.test", 2840, "en", "2026-12-09", { organic_keywords: 0 }, [{ keyword: "private keyword" }]);
  snapshot("own.test", 2380, "it", "2026-12-09", {}, undefined);
  snapshot("other.test", 2840, "en", "2026-12-10", { organic_keywords: 4 }, []);
  const rows = db.prepare(dashboardSampleSql).all("own.test", 2840, "en", 2380, "it");
  const us = rows.find(row => row.location_code === 2840);
  assert.equal(us.snapshots_examined, 2);
  assert.equal(us.available_snapshots_in_sample, 2);
  assert.equal(us.latest_capture, "2026-12-09");
  assert.equal(us.ranked_keywords_known, 1);
  assert.equal(us.top_keyword_sample_rows, 1);
  assert.equal(rows.find(row => row.location_code === 2380).top_keyword_sample_rows, null);
  assert.ok(!JSON.stringify(rows).includes("private keyword"));
  db.close();
});


test("preview history bounds indexed reads and keeps older available data outside the sample", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE site_dashboard_snapshots(id INTEGER PRIMARY KEY, site_domain TEXT, location_code INTEGER, language_code TEXT, captured_at TEXT, modules_json TEXT)");
  db.exec("CREATE INDEX idx_dashboard_scope_time ON site_dashboard_snapshots(site_domain, location_code, language_code, captured_at DESC)");
  const put = db.prepare("INSERT INTO site_dashboard_snapshots(site_domain, location_code, language_code, captured_at, modules_json) VALUES(?, ?, ?, ?, ?)");
  const available = '{"organic":{"availability":"available","data":{"organic_keywords":0}}}';
  put.run("own.test", 2840, "en", "2020-01-01", available);
  for (let n = 0; n < dashboardHistorySampleLimit; n++) {
    put.run("own.test", 2840, "en", "2026-01-" + String(n + 1).padStart(2, "0"), "{malformed");
  }
  put.run("own.test", 2380, "it", "2026-01-15", available);
  const scope = ["own.test", 2840, "en", 2380, "it"];
  const rows = db.prepare(dashboardSampleSql).all(...scope);
  const us = rows.find(row => row.location_code === 2840);
  const it = rows.find(row => row.location_code === 2380);
  assert.equal(us.snapshots_examined, dashboardHistorySampleLimit);
  assert.equal(us.available_snapshots_in_sample, 0);
  assert.equal(us.latest_capture, null);
  assert.equal(it.available_snapshots_in_sample, 1);
  assert.equal(it.ranked_keywords_known, 1);
  const plan = db.prepare("EXPLAIN QUERY PLAN " + dashboardSampleSql).all(...scope);
  assert.equal(plan.filter(row => row.detail.includes("SEARCH site_dashboard_snapshots USING COVERING INDEX idx_dashboard_scope_time")).length, 2);
  db.close();
});

test("preview module coverage reads the dashboard's current source without returning keywords or URLs", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE site_dashboard_modules(site_domain TEXT, location_code INTEGER, language_code TEXT, module_id TEXT, module_json TEXT, updated_at TEXT)");
  const put = db.prepare("INSERT INTO site_dashboard_modules VALUES(?, ?, ?, ?, ?, ?)");
  const module = (site, code, lang, type, data) => put.run(site, code, lang, type, JSON.stringify({ availability: "available", data }), "2026-12-10T09:54:00Z");
  module("own.test", 2840, "en", "organic", { organic_keywords: 0 });
  module("own.test", 2840, "en", "top_keywords", { rows: [
    { keyword: "private keyword", ranking_url: "https://own.test/private-path", position: 2, search_volume: 0 },
    { keyword: "second private", position: null },
  ]});
  module("own.test", 2380, "it", "top_keywords", { rows: [] });
  module("own.test", 2380, "en", "top_keywords", { rows: [{ keyword: "out of scope" }] });
  module("other.test", 2380, "it", "top_keywords", { rows: [{ keyword: "wrong site" }] });
  const policy = db.prepare(dashboardCurrentModuleSql).all("own.test", 2840, "en", 2380, "it");
  assert.deepEqual(policy.map(row => [row.location_code, row.language_code, row.module_id, row.sample_rows, row.rows_with_position, row.rows_with_volume]), [
    [2380, "it", "top_keywords", 0, 0, 0], [2840, "en", "organic", null, null, null], [2840, "en", "top_keywords", 2, 1, 1],
  ]);
  assert.equal(policy.find(row => row.module_id === "organic")?.ranked_keywords_known, 1);
  assert.doesNotMatch(JSON.stringify(policy), /private|scope|wrong site/);
  db.close();
});

test("preview KV prefers a dedicated secret and rejects missing resource isolation", () => {
  const project = { name: "seo-tool", production_branch: "main", deployment_configs: {
    preview: { kv_namespaces: { CACHE: { namespace_id: "preview-fixture" } } },
    production: { kv_namespaces: { CACHE: "production-fixture" } },
  }};
  const environment = { CLOUDFLARE_ACCOUNT_ID: "account-fixture", CLOUDFLARE_API_TOKEN: "fallback-fixture",
    CLOUDFLARE_PREVIEW_KV_READ_TOKEN: "dedicated-fixture" };
  assert.deepEqual(previewKvReadSettings(project, environment), {
    account: "account-fixture", namespace: "preview-fixture", token: "dedicated-fixture", credentialSource: "preview_kv_secret",
  });
  assert.equal(previewKvReadSettings(project, { ...environment, CLOUDFLARE_PREVIEW_KV_READ_TOKEN: "" }).credentialSource, "existing_cloudflare_secret");
  assert.throws(() => previewKvReadSettings({ ...project, deployment_configs: {
    ...project.deployment_configs, production: { kv_namespaces: { CACHE: "preview-fixture" } },
  } }, environment), /isolated bindings/);
});

test("KV failures retain HTTP status and numeric Cloudflare codes only", async () => {
  const res = Response.json({ errors: [{ code: 10000, message: "private resource details" }, { code: "invalid" }, { code: 10000 }] }, { status: 401 });
  assert.deepEqual(await previewKvFailure(res), { http_status: 401, cloudflare_error_codes: [10000] });
  assert.deepEqual(await previewKvFailure(new Response("not JSON", { status: 403 })), {
    http_status: 403, cloudflare_error_codes: [],
  });
});

test("current-module evidence scans the sample once and preserves invalid or empty data states", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE site_dashboard_modules(site_domain TEXT, location_code INTEGER, language_code TEXT, module_id TEXT, module_json TEXT, updated_at TEXT)");
  const put = db.prepare("INSERT INTO site_dashboard_modules VALUES ('own.test', ?, ?, ?, ?, NULL)");
  put.run(2840, "en", "top_keywords", JSON.stringify({ availability: "available", data: { rows: [
    null, false, "plain text", { position: 0, search_volume: 0 }, { position: "1", search_volume: 2.5 },
    { position: 7, search_volume: null }
  ] } }));
  put.run(2840, "en", "organic", "{malformed");
  put.run(2380, "it", "top_keywords", '{"availability":"available","data":{"rows":[]}}');
  put.run(2380, "it", "organic", '{"availability":"unavailable"}');
  const params = ["own.test", 2840, "en", 2380, "it"];
  const rows = db.prepare(dashboardCurrentModuleSql).all(...params);
  const counts = (code, moduleId) => {
    const row = rows.find(item => item.location_code === code && item.module_id === moduleId);
    return [row.available, row.sample_rows, row.rows_with_position, row.rows_with_volume];
  };
  assert.deepEqual(counts(2840, "top_keywords"), [1, 6, 2, 2]);
  assert.deepEqual(counts(2380, "top_keywords"), [1, 0, 0, 0]);
  assert.deepEqual(counts(2840, "organic"), [0, null, null, null]);
  assert.deepEqual(counts(2380, "organic"), [0, null, null, null]);
  const plan = db.prepare("EXPLAIN QUERY PLAN " + dashboardCurrentModuleSql).all(...params);
  assert.equal(plan.filter(row => row.detail.includes("SCAN r VIRTUAL TABLE")).length, 1);
  db.close();
});
