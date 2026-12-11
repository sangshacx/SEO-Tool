import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost } from "../functions/api/v2/content/clusters.js";
import { topicCandidateCsv } from "../public/v2-content-scope.js";

test("Topical Map preserves unknown intent and exposes candidate counts separately from verified pages", async () => {
  const response = await onRequestPost({ request: new Request("https://preview.example/api/v2/content/clusters", {
    method: "POST",
    body: JSON.stringify({ keywords: [
      { keyword: "roof membrane", intent: "commercial" },
      { keyword: "roof membrane suppliers" },
      { keyword: "valvole industriali", intent: "invalid" },
    ] }),
  }) });
  const { data, meta } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.topic_candidate_count, 3);
  assert.equal(data.verified_page_count, null);
  assert.deepEqual(data.clusters.flatMap(c => c.pages).map(p => p.search_intent).sort(), ["commercial", null, null]);
  assert.equal(meta.actual_cost_usd, 0);
});

test("legacy topic CSV derives recorded intent from plan inputs and labels links as candidates", () => {
  const csv = topicCandidateCsv({ version: "content-clusters-v0.2", clusters: [
    { name: "Roof", id: "roof", pillar_keyword: "roof", pages: [
      { keyword: "=test", search_intent: "informational", role: "supporting" },
    ] },
  ] }, [{ keyword: "=test", intent: null }], { domain: "own.example", location_code: 2380, language_code: "it" });
  assert.match(csv, /"Related Topic Candidate"/);
  assert.doesNotMatch(csv, /Internal Link Target|informational/);
  assert.match(csv, /"supporting","'=test",""/);
  assert.match(csv, /"lexical_topic_candidates_only","not_verified","own.example",2380,"it"/);
});
