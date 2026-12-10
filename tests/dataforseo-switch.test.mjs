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

test("legacy proxy requires exact consent and forwards only the approved provider tasks", async (t) => {
  const path = ["backlinks", "summary", "live"];
  const tasks = [{ target: "one.example" }, { target: "two.example" }];
  const call = (body) => proxy({
    request: new Request("https://preview.example/api/dataforseo/backlinks/summary/live", {
      method: "POST", headers: { login: "fixture", password: "fixture" }, body: JSON.stringify(body),
    }),
    params: { path },
    env: { DATAFORSEO_ENABLED: "true" },
  });
  const responsePayload = { status_code: 20000, tasks_count: 2, cost: 0.02, tasks: [] };
  const fetch = t.mock.method(globalThis, "fetch", async (_url, _init) => Response.json(responsePayload));
  for (const body of [tasks, ...[undefined, false, "true", 1].map(allow_live_request => ({ tasks, allow_live_request }))]) {
    const response = await call(body);
    assert.equal(response.status, 409);
    const payload = await response.json();
    assert.equal(payload.error.code, "LIVE_REQUEST_CONFIRMATION_REQUIRED");
    assert.equal(payload.meta.estimated_task_count, 2);
    assert.equal(payload.meta.estimated_cost_usd, null);
    assert.equal(payload.meta.provider_requests, 0);
    assert.equal(payload.meta.actual_cost_usd, 0);
  }
  for (const body of [{ allow_live_request: true, tasks: [] }, { allow_live_request: true, tasks: [null] }]) {
    assert.equal((await call(body)).status, 400);
  }
  assert.equal(fetch.mock.callCount(), 0);

  const response = await call({ allow_live_request: true, tasks });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), responsePayload);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://api.dataforseo.com/v3/backlinks/summary/live");
  assert.deepEqual(JSON.parse(init.body), tasks);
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
