import assert from "node:assert/strict";
import test from "node:test";
import { organicChangesCsv, organicKeywordCsv, organicPagesCsv } from "../public/v2-organic-keywords-export.js";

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

test("Top Pages and Position Changes exports retain unknown numeric cells and exact sample provenance", () => {
  const metadata = {
    target: "example.com", market: { location_code: 2380, language_code: "it" },
    source: "dataforseo_cache", loadedCount: 100, matchCount: 25, providerTotal: null,
    scope: "all_loaded_matches", sort: "traffic",
  };
  const [pageHeader, page] = organicPagesCsv([{
    url: "https://example.com/page", organic_traffic: 0, positions: { top_10: null },
  }], metadata).split("\r\n");
  assert.match(pageHeader, /"Top 10".*"Provider Total","Export Scope"/);
  assert.match(page, /^"https:\/\/example\.com\/page",0,"","","","",/);
  assert.match(page, /"traffic","example.com",2380,"","it"/);
  assert.match(page, /100,25,1,"","all_loaded_matches",""$/);

  const [changeHeader, change] = organicChangesCsv([{
    keyword: "lost", change: { code: "lost" }, movement: { is_lost: true, previous_absolute_position: 23, absolute_delta: -99 },
  }], { ...metadata, sort: "movement", changeWindow: { previous_updated_at: "2026-12-01T00:00:00Z" } }).split("\r\n");
  assert.match(changeHeader, /"Previous Provider Update","Latest Provider Update"/);
  assert.match(change, /^"lost","lost","",23,"",/);
  assert.match(change, /"2026-12-01T00:00:00Z","","movement"/);
});
