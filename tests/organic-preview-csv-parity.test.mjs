import assert from "node:assert/strict";
import test from "node:test";
import { auditOrganicCsv } from "../scripts/audit-organic-csv-parity.mjs";
import { organicKeywordCsv } from "../public/v2-organic-keywords-export.js";

const cachedAt = "2026-12-09T08:28:30.177Z";
const snapshot = {
  cachedAt, cachedFromDepth: 500,
  data: {
    target: "own.example", depth: 100, provider_total_count: 99,
    items: [
      { keyword: '=私密,"keyword"', position: 6, search_volume: 0, cpc_usd: null, serp_last_updated_at: cachedAt },
      { keyword: "line\nbreak", ranking_url: "https://own.example/private", position: 10, search_volume: 20, cpc_usd: 1 },
    ],
  },
};
const market = { locationCode: 2840, languageCode: "en" };

test("verifies real-sample export fields, scopes and blank metric cells without returning row data", () => {
  const result = auditOrganicCsv(snapshot, market);
  assert.deepEqual(result, {
    all_loaded_rows: 2, first_page_rows: 2, blank_cpc_cells: 1, all_loaded_matches: true, current_page: true,
  });
  assert.doesNotMatch(JSON.stringify(result), /私密|private|own.example/);
});

test("reports scope or metric mismatches without logging sampled words", () => {
  const result = auditOrganicCsv(snapshot, market, (rows, meta) =>
    organicKeywordCsv(rows, { ...meta, market: { ...meta.market, language_code: "it" } }));
  assert.equal(result.all_loaded_matches, false);
  assert.equal(result.current_page, false);
});
