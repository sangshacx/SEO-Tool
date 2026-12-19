import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost as keywords } from "../functions/api/v2/organic/keywords.js";
import { onRequestPost as changes } from "../functions/api/v2/organic/changes.js";
import { onRequestPost as pages } from "../functions/api/v2/organic/pages.js";
import { onRequestPost as competitors } from "../functions/api/v2/organic/competitors.js";
import { onRequestPost as history } from "../functions/api/v2/organic/history.js";
import { organicChangesCsv, organicKeywordCsv, organicPagesCsv } from "../public/v2-organic-keywords-export.js";
import { filterOrganicKeywordRows, filterOrganicChangeRows } from "../public/v2-organic-intelligence.js";

function setup(t) {
  const calls = [], keys = new Map(), writes = [];
  const env = {
    CACHE: {
      async get(key) { return keys.get(key) ?? null; },
      async put(key, value) { keys.set(key, JSON.parse(value)); },
    },
    DB: { prepare(sql) {
      writes.push(sql);
      return { bind() { return { async run() {}, async first() { return null; } }; } };
    } },
    DATAFORSEO_LOGIN: "fixture", DATAFORSEO_PASSWORD: "fixture",
  };
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, init) => {
    const tasks = JSON.parse(init.body);
    calls.push(tasks);
    const items = String(url).includes("relevant_pages")
      ? [{ page_address: "https://example.com/a", metrics: { organic: { count: 1 } } }]
      : [[2380, "it"], [2036, "en"], [null, null]].map(([location_code, language_code]) => ({
        keyword_data: { keyword: "test", location_code, language_code },
        ranked_serp_element: { serp_item: { rank_group: 3 } },
      }));
    return Response.json({ status_code: 20000, tasks_count: 1, cost: 0,
      tasks: [{ status_code: 20000, result: [{ total_count: 999, items }] }] });
  };
  async function post(handler, input) {
    const request = new Request("https://fixture.invalid", {
      method: "POST", body: JSON.stringify({ target: "example.com", ...input }),
    });
    const response = await handler({ request, env });
    return { status: response.status, ...await response.json() };
  }
  return { calls, post, keys, writes, env };
}

const globalScope = { scope: "worldwide" };
const confirmed = { ...globalScope, allow_live_request: true };
for (const [name, report] of Object.entries({ keywords, pages, changes })) {
  test(name + " keeps global and single-market caches separate and never fans out", async t => {
    const { calls, post, writes, env } = setup(t);
    const miss = await post(report, { ...globalScope, allow_live_request: "true" });
    assert.equal(miss.status, 409);
    assert.equal(miss.meta.actual_cost_usd, 0);
    env.DATAFORSEO_ENABLED = "false";
    assert.equal((await post(report, confirmed)).error.code, "DATAFORSEO_DISABLED");
    assert.equal(calls.length, 0);
    env.DATAFORSEO_ENABLED = "true";
    const fresh = await post(report, confirmed);
    assert.equal(fresh.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].length, 1);
    assert.equal("location_code" in calls[0][0], false);
    assert.equal("language_code" in calls[0][0], false);
    assert.equal(fresh.data.scope, "worldwide");
    assert.ok(!writes.some(sql => /organic_history|managed_sites|organic_snapshots/i.test(sql)));
    const cached = await post(report, { ...globalScope, depth: 100 });
    assert.equal(cached.meta.cached_from_depth, 500);
    assert.equal(cached.meta.provider_requests, 0);
    assert.equal(cached.data.scope, "worldwide");
    assert.equal(cached.data.provider_total_count, 999);
    if (report !== pages) {
      assert.deepEqual(cached.data.items.map(row => [row.location_code, row.language_code]),
        [[2380, "it"], [2036, "en"], [null, null]]);
    }
    assert.equal((await post(report, {})).status, 409);
    assert.equal((await post(report, { location_code: 2380, language_code: "it" })).status, 409);
    assert.equal(calls.length, 1);
  });
}

test("a pre-existing country cache cannot substitute for a global result", async t => {
  const { post, calls } = setup(t);
  for (const report of [keywords, pages, changes]) {
    const market = await post(report, { location_code: 2380, language_code: "it", allow_live_request: true });
    assert.equal(market.status, 200);
    assert.equal(market.data.scope, undefined);
    assert.equal(calls.at(-1)[0].location_code, 2380);
    assert.equal(calls.at(-1)[0].language_code, "it");
    assert.equal((await post(report, globalScope)).status, 409);
  }
  assert.equal(calls.length, 3);
});

test("ambiguous scopes and unsupported endpoints fail before cache or provider", async t => {
  const { calls, post, keys } = setup(t);
  for (const report of [keywords, pages, changes]) {
    for (const invalid of [{ location_code: 2840 }, { language_code: "en" }, { scope: "typo" }]) {
      assert.equal((await post(report, { ...confirmed, ...invalid })).status, 400);
    }
  }
  for (const report of [competitors, history]) assert.equal((await post(report, confirmed)).status, 400);
  assert.equal(keys.size, 0);
  assert.equal(calls.length, 0);
});

test("worldwide keyword and position-change modes cannot satisfy each other's cache", async t => {
  const { post } = setup(t);
  await post(keywords, confirmed);
  assert.equal((await post(changes, globalScope)).status, 409);
});

test("global reports preserve individual markets and unknowns in filters and CSV", () => {
  const rows = [{ keyword: "test", location_code: 2380, language_code: "it" }, { keyword: "test" }];
  const metadata = { market: globalScope, scope: "current_page" };
  for (const filter of [filterOrganicKeywordRows, filterOrganicChangeRows]) {
    assert.deepEqual(filter(rows, { rowMarket: "2380/it" }), [rows[0]]);
    assert.deepEqual(filter(rows, { rowMarket: "?/?" }), [rows[1]]);
  }
  for (const csv of [organicKeywordCsv, organicChangesCsv]) {
    const [header, first, unknown] = csv(rows, metadata).split("\r\n");
    assert.ok(header.endsWith('"Report Scope","Row Location Code","Row Language Code"'));
    assert.ok(first.endsWith('"worldwide",2380,"it"'));
    assert.ok(unknown.endsWith('"worldwide","",""'));
    assert.doesNotMatch(csv(rows, { market: {} }), /Row Location Code/);
  }
  assert.ok(organicPagesCsv([{ url: "https://example.com" }], metadata).endsWith('"worldwide"'));
});
