import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { gscCoverageLabel, gscPerformancePanelMarkup } from "../public/v2-gsc-intelligence-ui.js";

const gscUiSource=await readFile(new URL("../public/v2-gsc-intelligence-ui.js",import.meta.url),"utf8");

test("GSC Performance UI makes stored coverage explicit", () => {
  assert.equal(gscCoverageLabel({current_days:3,previous_days:2,requested_days:28}),"3 / 28 current days · 2 / 28 comparison days");
  assert.equal(gscCoverageLabel({}),"No stored coverage");
});

test("GSC Performance is D1-first and sync is explicit", () => {
  const markup=gscPerformancePanelMarkup();
  assert.match(markup,/页面打开只读 D1/);
  assert.match(markup,/Sync latest finalized day · \$0/);
  assert.match(markup,/Backfill 7 missing days · \$0/);
  assert.match(markup,/Queries/);
  assert.match(markup,/Pages/);
  assert.match(markup,/Stored Coverage/);
  assert.match(markup,/GSC Settings/);
});


test("GSC Performance exposes Potential Cannibalization as a cautious review signal", () => {
  const markup=gscPerformancePanelMarkup();
  assert.match(markup,/Potential Cannibalization/);
  assert.match(markup,/data-v2-gsc-performance-view="cannibalization"/);
  assert.match(gscUiSource,/view=cannibalization|activeView === "cannibalization"/);
  assert.match(gscUiSource,/Total Imp\./);
  assert.match(gscUiSource,/Primary Page/);
  assert.match(gscUiSource,/Competing Page/);
  assert.match(gscUiSource,/Potential overlap · review signal only/);
  assert.match(gscUiSource,/data-v2-gsc-research-keyword/);
});


test("Potential Cannibalization swaps ordinary GSC metrics for overlap-specific review metrics", () => {
  const markup=gscPerformancePanelMarkup();
  assert.match(markup,/data-v2-gsc-performance-label="clicks"/);
  assert.match(gscUiSource,/Candidates/);
  assert.match(gscUiSource,/High Overlap/);
  assert.match(gscUiSource,/Moderate/);
  assert.match(gscUiSource,/Candidate Impressions/);
  assert.match(gscUiSource,/Current-window overlap review/);
  assert.match(gscUiSource,/activeView === "cannibalization"/);
});

test("GSC Performance stops bounded backfill on a failed date and retains confirmed progress", async () => {
  const {runGscPerformanceSync} = await import("../public/v2-gsc-intelligence-ui.js");
  const requests = [];
  const payload = await runGscPerformanceSync(async (url, options) => {
    assert.equal(url, "/api/v2/gsc/sync");
    const request = JSON.parse(options.body);
    requests.push(request);
    if (requests.length === 1) return Response.json({ok: true, data: {
      status: "success",
      property: "sc-domain:example.com",
      synced_dates: ["2026-09-10"],
      skipped_dates: ["2026-09-13"],
      remaining_dates: ["2026-09-11", "2026-09-12", "2026-09-14", "2026-09-15", "2026-09-16"],
      truncated_partitions: [{date: "2026-09-10", dimension_set: "query"}],
    }});
    assert.equal(request.target_date, "2026-09-11");
    return Response.json({ok: false, error: {code: "GSC_LOCAL_BUDGET_EXHAUSTED", message: "Daily application query budget exhausted."}}, {status: 429});
  }, {site_domain: "example.com", backfill_days: 7, row_limit_per_set: 1000, dimension_sets: ["query", "page", "query_page"]}, () => true);

  assert.equal(requests.length, 2);
  assert.equal(requests[0].bounded_backfill, true);
  assert.equal(requests[1].backfill_days, 1);
  assert.equal(requests[1].expected_property, "sc-domain:example.com");
  assert.deepEqual(requests[1].dimension_sets, ["query", "page", "query_page"]);
  assert.equal(requests[1].row_limit_per_set, 1000);
  assert.equal(payload.data.status, "partial");
  assert.deepEqual(payload.data.synced_dates, ["2026-09-10"]);
  assert.deepEqual(payload.data.skipped_dates, ["2026-09-13"]);
  assert.equal(payload.data.truncated_partitions.length, 1);
  assert.equal(payload.data.errors[0].message, "Daily application query budget exhausted.");
});
