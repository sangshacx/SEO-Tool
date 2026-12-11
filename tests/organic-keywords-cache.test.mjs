import assert from "node:assert/strict";
import test from "node:test";

import {
  buildOrganicKeywordsCacheKey,
  organicKeywordsCacheCandidates,
  projectOrganicKeywordsDepth,
} from "../src/v2/organic/organic-keywords-cache.js";

test("organic keyword cache keys isolate target, market, mode and depth", () => {
  const base = {
    target: "example.com",
    locationCode: 2840,
    languageCode: "en",
    historicalSerpMode: "live",
  };
  assert.notEqual(
    buildOrganicKeywordsCacheKey({ ...base, depth: 100 }),
    buildOrganicKeywordsCacheKey({ ...base, depth: 500 }),
  );
  assert.notEqual(
    buildOrganicKeywordsCacheKey({ ...base, depth: 500 }),
    buildOrganicKeywordsCacheKey({ ...base, locationCode: 2682, depth: 500 }),
  );
  assert.notEqual(
    buildOrganicKeywordsCacheKey({ ...base, depth: 500 }),
    buildOrganicKeywordsCacheKey({ ...base, historicalSerpMode: "all", depth: 500 }),
  );
});

test("a deeper cache can satisfy shallower requests, but never the reverse", () => {
  const input = {
    target: "example.com",
    locationCode: 2840,
    languageCode: "en",
    historicalSerpMode: "live",
  };
  assert.deepEqual(organicKeywordsCacheCandidates({ ...input, depth: 100 }).map((row) => row.depth), [1000, 500, 100]);
  assert.deepEqual(organicKeywordsCacheCandidates({ ...input, depth: 500 }).map((row) => row.depth), [1000, 500]);
  assert.deepEqual(organicKeywordsCacheCandidates({ ...input, depth: 1000 }).map((row) => row.depth), [1000]);
});

test("depth projection keeps aggregate totals while trimming only returned rows", () => {
  const rows = Array.from({ length: 600 }, (_, index) => ({ keyword: "keyword " + index }));
  const projected = projectOrganicKeywordsDepth({
    total_count: 5000,
    returned_count: 600,
    depth: 1000,
    organic: { positions: { top_1: 0, top_3: 2, top_10: 12 } },
    items: rows,
  }, 100);
  assert.equal(projected.total_count, 5000);
  assert.equal(projected.depth, 100);
  assert.equal(projected.returned_count, 100);
  assert.equal(projected.items.length, 100);
  assert.deepEqual(projected.organic.positions, { top_1: null, top_3: null, top_10: null });
});

test("page cache identity preserves path and query case but normalizes the host", () => {
  const key = (target) => buildOrganicKeywordsCacheKey({ target, locationCode: 2840, languageCode: "en" });
  assert.equal(key("https://EXAMPLE.com/Products?sku=AbC#details"), key("https://example.com/Products?sku=AbC"));
  assert.notEqual(key("https://example.com/Products?sku=AbC"), key("https://example.com/products?sku=AbC"));
  assert.notEqual(key("https://example.com/Products?sku=AbC"), key("https://example.com/Products?sku=abc"));
});
