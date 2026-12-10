import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { buildKeywordGapCacheKey } from "../src/v2/dashboard/cache-keys.js";

const own = "own.example";
const rival = "rival.example";
const location = 2840;
const language = "en";
const cachedReport = {
  own_domain: own,
  competitor_domain: rival,
  total_gap_keywords: 0,
  generated_at: "2026-01-01T00:00:00.000Z",
  opportunities: [],
};

if (process.argv[2] === "--fixture") {
  await writeFile(process.argv[3], JSON.stringify(cachedReport));
  console.log(buildKeywordGapCacheKey(rival, own, location, language));
} else {
  await verifyPages();
}

function request(path, init = {}) {
  return fetch(new URL(path, "http://127.0.0.1:8788"), {
    ...init, redirect: "error", signal: AbortSignal.timeout(3000),
  });
}

async function verifyPages() {
  let ready = false;
  for (let attempt = 0; attempt < 45; attempt++) {
    const page = await request("/v2").catch(() => null);
    if (page?.ok && (await page.text()).includes("data-v2-market-gate")) {
      ready = true;
      break;
    }
    await delay(1000);
  }
  assert.ok(ready, "Local Pages server did not serve the V2 entry point");

  const queryGap = (competitorDomain) => request("/api/v2/competitors/keyword-gap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      own_domain: own, competitor_domain: competitorDomain,
      location_code: location, language_code: language, allow_live_request: true,
    }),
  });

  for (const [label, response] of [
    ["V2 provider health", await request("/api/v2/health")],
    ["legacy credentials check", await request("/api/test")],
    ["legacy proxy", await request("/api/dataforseo/appendix/user_data", { method: "POST" })],
    ["confirmed Keyword Gap cache miss", await queryGap("cache-miss.example")],
  ]) {
    assert.equal(response.status, 503, label);
    const body = await response.json();
    assert.equal(body.error?.code, "DATAFORSEO_DISABLED", label);
    assert.equal(body.meta?.provider_requests, 0, label);
    assert.equal(body.meta?.actual_cost_usd, 0, label);
    console.log(`${label}: 503 DATAFORSEO_DISABLED, zero provider requests`);
  }
  const response = await queryGap(rival);
  assert.equal(response.status, 200);
  const cached = await response.json();
  assert.deepEqual(cached.data, cachedReport);
  assert.equal(cached.meta?.cached, true);
  assert.equal(cached.meta?.provider_requests, 0);
  assert.equal(cached.meta?.actual_cost_usd, 0);
  console.log("Keyword Gap local KV fixture: 200, cache hit, zero provider requests");
}
