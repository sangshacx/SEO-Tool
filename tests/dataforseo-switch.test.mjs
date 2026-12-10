import assert from "node:assert/strict";
import test from "node:test";

import { onRequestPost as proxy } from "../functions/api/dataforseo/[[path]].js";
import { onRequestGet as checkLegacyCredentials } from "../functions/api/test.js";
import { onRequestGet as health } from "../functions/api/v2/health.js";
import { onRequestPost as keywordGap } from "../functions/api/v2/competitors/keyword-gap.js";
import { isDataForSeoDisabled } from "../src/v2/providers/dataforseo-switch.js";

const baseEnv = { DATAFORSEO_LOGIN: "fixture", DATAFORSEO_PASSWORD: "fixture" };

test("an explicitly configured provider switch requires a true value to allow network calls", () => {
  for (const value of [false, "false", "", "1", "flase", null]) {
    assert.equal(isDataForSeoDisabled({ DATAFORSEO_ENABLED: value }), true);
  }
  for (const value of [undefined, true, "true", " TRUE "]) {
    assert.equal(isDataForSeoDisabled({ DATAFORSEO_ENABLED: value }), false);
  }
});

test("the provider switch blocks direct routes and a confirmed keyword gap request while preserving cache hits", async (t) => {
  const cache = new Map();
  const env = {
    ...baseEnv,
    CACHE: {
      async get(key) { return cache.get(key) ?? null; },
      async put(key, value) { cache.set(key, JSON.parse(value)); },
    },
    DB: { prepare() { return { bind() { return this; }, async run() {} }; } },
  };
  const gapRequest = () => new Request("https://preview.example/api/v2/competitors/keyword-gap", {
    method: "POST",
    body: JSON.stringify({
      own_domain: "own.example", competitor_domain: "rival.example",
      location_code: 2840, language_code: "en", allow_live_request: true,
    }),
  });
  const requestHeaders = { login: "fixture", password: "fixture" };
  let providerCalls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    providerCalls++;
    return Response.json({
      status_code: 20000, tasks_count: 1, cost: 0.02,
      tasks: [{ status_code: 20000, result: [{ total_count: 0, items: [] }] }],
    });
  });

  const disabledEnv = { ...env, DATAFORSEO_ENABLED: "false" };
  const directRoutes = [
    () => proxy({
      request: new Request("https://preview.example/api/dataforseo/test", { method: "POST", headers: requestHeaders }),
      params: { path: ["test"] }, env: disabledEnv,
    }),
    () => checkLegacyCredentials({
      request: new Request("https://preview.example/api/test", { headers: requestHeaders }),
      env: disabledEnv,
    }),
    () => health({ env: disabledEnv }),
    () => keywordGap({ request: gapRequest(), env: disabledEnv }),
  ];
  for (const route of directRoutes) {
    const response = await route();
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.equal(payload.error.code, "DATAFORSEO_DISABLED");
    assert.equal(payload.meta.provider_requests, 0);
    assert.equal(payload.meta.actual_cost_usd, 0);
  }
  assert.equal(providerCalls, 0);

  const enabled = await keywordGap({ request: gapRequest(), env: { ...env, DATAFORSEO_ENABLED: "true" } });
  assert.equal(enabled.status, 200);
  assert.equal(providerCalls, 1);
  const cached = await keywordGap({ request: gapRequest(), env: disabledEnv });
  assert.equal(cached.status, 200);
  assert.equal((await cached.json()).meta.cached, true);
  assert.equal(providerCalls, 1);
});
