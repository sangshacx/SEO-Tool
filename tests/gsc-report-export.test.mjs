import assert from "node:assert/strict";
import test from "node:test";
import { gscReportCsv } from "../public/v2-gsc-report-export.js";

const report = {
  site_domain: "own.example", view: "queries", latest_date: "2026-12-06",
  window: { current_start: "2026-11-09", current_end: "2026-12-06", previous_start: "2026-10-12", previous_end: "2026-11-08" },
  coverage: { current_days: 6, previous_days: 0, requested_days: 28 },
  disclaimer: "Google may omit query rows.",
};

test("GSC CSV retains observation dates, coverage, and scope without replacing unknowns with zero", () => {
  const rows = [
    { primary_key: ' =SUM(1,2) "roof"', clicks: 0, impressions: 20, ctr: 0, position: null, change: { clicks_percent: -15 } },
    { primary_key: "防水", clicks: 4, impressions: 50, ctr: 0.08, position: 2.1 },
  ];
  const csv = gscReportCsv({ ...report, rows }, { limit: 100 });
  assert.match(csv, /"Query","Clicks","Impressions","CTR Fraction","Position"/);
  assert.match(csv, /"' =SUM\(1,2\) ""roof""",0,20,0,"",-15/);
  assert.match(csv, /"防水",4,50,0\.08,2\.1,""/);
  assert.match(csv, /"Google Search Console","D1","own\.example","queries","all countries","not available"/);
  assert.match(csv, /"2026-12-06","2026-11-09","2026-12-06","2026-10-12","2026-11-08",6,0,28,2,100,"Google may omit query rows\."/);
});

test("GSC CSV preserves a page filter and separates overlap candidates from performance metrics", () => {
  const page = "https://own.example/roof";
  const drill = gscReportCsv({ ...report, view: "query_page", rows: [{ primary_key: "roof" }] }, { pageUrl: page, limit: 100 });
  assert.match(drill, /"Query","Page Filter","Clicks"/);
  assert.match(drill, /"roof","https:\/\/own\.example\/roof"/);
  const overlaps = gscReportCsv({ ...report, view: "cannibalization", rows: [{
    query: "roof", total_impressions: 45, primary_page: { page_url: page, impression_share: 0.7 },
    competing_page: { page_url: "https://own.example/guide", position: 8, impression_share: 0.3 },
    severity: "review",
  }] }, { limit: 100 });
  assert.match(overlaps, /"Candidate Impressions","Primary Page"/);
  assert.match(overlaps, /"roof",45,"https:\/\/own\.example\/roof","",0\.7,"https:\/\/own\.example\/guide",8,0\.3,"review"/);
  assert.doesNotMatch(overlaps.split("\r\n")[0], /"CTR Fraction"/);
});
