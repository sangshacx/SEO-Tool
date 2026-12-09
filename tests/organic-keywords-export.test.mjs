import assert from "node:assert/strict";
import test from "node:test";
import { organicKeywordCsv } from "../public/v2-organic-keywords-export.js";

test("organic keyword CSV carries market, timestamps and bounded sample provenance on each row", () => {
  const csv = organicKeywordCsv([{
    keyword: 'valvola "A"',
    position: 8,
    search_volume: 0,
    cpc_usd: null,
    ranking_url: "https://example.com/valvole",
    keyword_metrics_updated_at: "2026-12-02T00:00:00Z",
    serp_last_updated_at: "2026-12-03T00:00:00Z",
  }], {
    target: "example.com", market: { location_code: 2380, location_name: "Italy", language_code: "it", language_name: "Italian" },
    source: "dataforseo_cache", capturedAt: "2026-12-04T00:00:00Z", depth: 100, cacheDepth: 500, providerTotal: 1200,
    scope: "current_page", page: 2, loadedCount: 100, matchCount: 51,
  });
  const [header, row] = csv.split("\r\n");
  assert.match(header, /"CPC USD"/);
  assert.match(header, /"Keyword Metrics Updated At","SERP Updated At"/);
  assert.match(header, /"Loaded Rows","Filtered Rows","Exported Rows","Provider Total"/);
  assert.match(row, /^"valvola ""A""","",8,"",0,"","",/);
  assert.match(row, /"example.com",2380,"Italy","it","Italian","dataforseo_cache","2026-12-04T00:00:00Z"/);
  assert.match(row, /100,500,100,51,1,1200,"current_page",2$/);
});

test("organic keyword CSV neutralizes formula-like text and preserves signed numbers", () => {
  const csv = organicKeywordCsv([{ keyword: "  =literal", movement: { absolute_delta: -3 } }], {
    scope: "all_loaded_matches", page: null,
  });
  const row = csv.split("\r\n")[1];
  assert.ok(row.startsWith(`"'  =literal","","",-3,`));
  assert.ok(row.endsWith('"all_loaded_matches",""'));
});
