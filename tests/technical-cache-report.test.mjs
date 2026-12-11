import assert from "node:assert/strict";
import test from "node:test";
import { parseTechnicalReportUrls, readTechnicalCacheReport, technicalCacheReportCsv } from "../public/v2-technical-cache-report.js";

test("batch URL inspection validates HTTPS scope, deduplicates fragments and rejects oversized batches", () => {
  const results = parseTechnicalReportUrls([
    "https://example.com/a#first", "https://example.com/a#second", "https://example.com/b",
    "https://badexample.com/a", "https://example.com/a?query=secret", "http://example.com/a",
    "https://user:pass@example.com/a", "https://docs.example.com/a",
  ].join("\n"), "example.com");
  assert.deepEqual(results.urls, ["https://example.com/a", "https://example.com/b", "https://docs.example.com/a"]);
  assert.deepEqual(results.rejectedLines, [4, 5, 6, 7]);
  assert.throws(() => parseTechnicalReportUrls(Array.from({ length: 11 }, (_, index) =>
    "https://example.com/" + index).join("\n"), "example.com"), /最多 10/);
});

test("technical report uses cache-only requests and separates miss, unavailable and an observed robots block", async () => {
  const target = "example.com";
  const urls = ["/observed", "/missing", "/unavailable", "/bad-scope"].map(path => "https://" + target + path);
  const calls = [];
  const rows = await readTechnicalCacheReport({ target, urls, fetchImpl: async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    if (body.page === urls[1]) return Response.json({ ok: true, data: { available: false }, meta: { source: "cache_miss" } });
    if (body.page === urls[2]) return Response.json({ ok: false, error: { code: "GSC_PROPERTY_MISMATCH" } }, { status: 409 });
    return Response.json({
      ok: true, data: { source: "google_url_inspection", scope: "google_index_snapshot", requested_page: body.page === urls[3] ? urls[0] : body.page,
        robots_txt_state: "DISALLOWED", indexing_state: "INDEXING_ALLOWED", page_fetch_state: "BLOCKED_ROBOTS_TXT",
        google_canonical: null, user_canonical: "https://example.com/observed", last_crawl_time: "2026-12-09T00:00:00Z" },
      meta: { source: "cache", checked_at: "2026-12-09T17:00:00Z", provider_requests: 0 },
    });
  }});
  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ url, body }) => url === "/api/v2/organic/technical-evidence" &&
    body.target === target && body.allow_google_request === false && body.kind === "inspection"));
  assert.deepEqual(rows.map(row => row.state), ["observed", "cache_miss", "unavailable", "unavailable"]);
  const csv = technicalCacheReportCsv(target, rows);
  assert.match(csv, /"DISALLOWED","INDEXING_ALLOWED","BLOCKED_ROBOTS_TXT"/);
  assert.match(csv, /"GSC_PROPERTY_MISMATCH"/);
  assert.match(csv, /"2026-12-09T17:00:00Z"/);
  assert.doesNotMatch(csv, /"cache_miss".*DISALLOWED/);
});

test("cancelling a technical report prevents further cache requests", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(readTechnicalCacheReport({
    target: "example.com", urls: ["https://example.com/a", "https://example.com/b"],
    signal: controller.signal, fetchImpl: async () => {
      calls++;
      controller.abort();
      return Response.json({});
    },
  }), { name: "AbortError" });
  assert.equal(calls, 1);
});
