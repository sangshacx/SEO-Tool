import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { dashboardSampleSql, readPreviewDeploymentEvidence } from "../scripts/preview-parity-evidence.mjs";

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
  assert.deepEqual(evidence.branches.map(value => value.commit), [sha, old]);
  assert.deepEqual(evidence.branches.map(value => value.matchesCheckedCommit), [true, false]);
  assert.ok(!JSON.stringify(evidence).includes("private fixture value"));
});

test("D1 preview sample counts preserve 0, missing, and out-of-scope records without emitting rows", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE site_dashboard_snapshots(site_domain TEXT, location_code INTEGER, language_code TEXT, captured_at TEXT, modules_json TEXT)");
  const put = db.prepare("INSERT INTO site_dashboard_snapshots VALUES(?, ?, ?, ?, ?)");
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
  assert.equal(us.snapshots, 2);
  assert.equal(us.latest_capture, "2026-12-09");
  assert.equal(us.ranked_keywords_known, 1);
  assert.equal(us.top_keyword_sample_rows, 1);
  assert.equal(rows.find(row => row.location_code === 2380).top_keyword_sample_rows, null);
  assert.ok(!JSON.stringify(rows).includes("private keyword"));
  db.close();
});
