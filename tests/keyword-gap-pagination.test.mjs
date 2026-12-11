import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import { onRequestPost as keywordGap } from "../functions/api/v2/competitors/keyword-gap.js";

function request(body) {
  return new Request("https://preview.example/api/v2/competitors/keyword-gap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function dbStub() {
  return {
    prepare() {
      return {
        bind() { return this; },
        async run() { return { success: true }; },
      };
    },
  };
}

test("keyword gap requests 50 opportunities in one paid provider task", async () => {
  const originalFetch = globalThis.fetch;
  let providerBody;
  globalThis.fetch = async (_url, init) => {
    providerBody = JSON.parse(init.body);
    return new Response(JSON.stringify({
      status_code: 20000,
      tasks_count: 1,
      cost: 0.02,
      tasks: [{ status_code: 20000, result: [{ total_count: 0, items: [] }] }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const response = await keywordGap({
      request: request({
        own_domain: "own.example",
        competitor_domain: "competitor.example",
        location_code: 2840,
        language_code: "en",
        allow_live_request: true,
      }),
      env: {
        DATAFORSEO_LOGIN: "configured-login",
        DATAFORSEO_PASSWORD: "configured-password",
        CACHE: { async get() { return null; }, async put() {} },
        DB: dbStub(),
      },
    });

    assert.equal(response.status, 200);
    assert.equal(providerBody.length, 1);
    assert.equal(providerBody[0].limit, 50);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("keyword gap cache misses fail closed unless the request explicitly confirms cost", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let providerCalls = 0;
  globalThis.fetch = async () => { providerCalls++; throw new Error("unexpected provider request"); };
  const base = { own_domain: "own.example", competitor_domain: "competitor.example", location_code: 2840, language_code: "en" };
  const env = { CACHE: { async get() { return null; } }, DB: dbStub(), DATAFORSEO_LOGIN: "test", DATAFORSEO_PASSWORD: "test" };
  for (const consent of [undefined, false, "true", 1]) {
    const response = await keywordGap({ request: request({ ...base, allow_live_request: consent }), env });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).meta.provider_requests, 0);
  }
  assert.equal(providerCalls, 0);
});

test("keyword gap sorts missing metrics after real zero and rejects invalid rank as an easy win", async () => {
  const { classifyKeywordGapDecision, filterAndSortKeywordGap } = await import("../public/v2-keyword-gap.js");
  const item = (keyword, rank, difficulty) => ({ keyword, competitor_position: rank,
    metrics: { keyword_difficulty: difficulty }, intelligence: { gap_priority: { score: 80 } } });
  const known = item("known", 2, 0);
  const missing = item("missing", null, null);
  assert.deepEqual(filterAndSortKeywordGap([missing, known], { sort: "rank" }), [known, missing]);
  assert.deepEqual(filterAndSortKeywordGap([missing, known], { sort: "difficulty" }), [known, missing]);
  assert.equal(classifyKeywordGapDecision(item("unknown", 0, 0)).easy_win, false);
});

test("keyword gap opportunities paginate locally after global scoring order", async () => {
  const module = await import("../public/v2-keyword-gap.js").catch(() => null);
  assert.ok(module, "keyword gap pagination module must exist");
  const rows = Array.from({ length: 24 }, (_, index) => ({
    keyword: `gap-${index + 1}`,
    intelligence: { gap_priority: { score: 100 - index } },
  }));

  const secondPage = module.paginateKeywordGap(rows, 2);
  assert.deepEqual(secondPage.rows, rows.slice(10, 20));
  assert.equal(secondPage.page, 2);
  assert.equal(secondPage.page_size, 10);
  assert.equal(secondPage.total_rows, 24);
  assert.equal(secondPage.total_pages, 3);
  assert.equal(secondPage.has_previous, true);
  assert.equal(secondPage.has_next, true);
});

test("keyword gap filtering combines keyword, intent, and priority without mutating source rows", async () => {
  const { filterAndSortKeywordGap } = await import("../public/v2-keyword-gap.js");
  const rows = [
    { keyword: "roof membrane price", competitor_position: 8, metrics: { search_volume: 900, keyword_difficulty: 42, cpc_usd: 2.1 }, intent: { primary: "commercial" }, intelligence: { gap_priority: { score: 82 } } },
    { keyword: "roof membrane installation", competitor_position: 3, metrics: { search_volume: 1200, keyword_difficulty: 28, cpc_usd: 0.8 }, intent: { primary: "informational" }, intelligence: { gap_priority: { score: 74 } } },
    { keyword: "basement coating price", competitor_position: 12, metrics: { search_volume: 500, keyword_difficulty: 19, cpc_usd: 1.5 }, intent: { primary: "commercial" }, intelligence: { gap_priority: { score: 68 } } },
  ];

  const result = filterAndSortKeywordGap(rows, { query: "roof", intent: "commercial", preset: "high", sort: "difficulty" });

  assert.deepEqual(result.map((row) => row.keyword), ["roof membrane price"]);
  assert.equal(rows[0].keyword, "roof membrane price");
  assert.equal(rows.length, 3);
});

test("keyword gap decisions identify explainable Easy Win candidates without extra API work", async () => {
  const { classifyKeywordGapDecision, KEYWORD_GAP_DECISION_VERSION, filterAndSortKeywordGap } = await import("../public/v2-keyword-gap.js");
  const easy = {
    keyword: "roof membrane installation",
    competitor_position: 3,
    metrics: { search_volume: 1200, keyword_difficulty: 28, cpc_usd: 0.8 },
    intelligence: { gap_priority: { score: 74, label: "Medium" } },
  };
  const strongButHard = {
    keyword: "roof membrane price",
    competitor_position: 8,
    metrics: { search_volume: 900, keyword_difficulty: 42, cpc_usd: 2.1 },
    intelligence: { gap_priority: { score: 82, label: "High" } },
  };
  const low = {
    keyword: "generic waterproof topic",
    competitor_position: 22,
    metrics: { search_volume: 90, keyword_difficulty: 48, cpc_usd: 0.2 },
    intelligence: { gap_priority: { score: 48, label: "Low" } },
  };

  const easyDecision = classifyKeywordGapDecision(easy);
  assert.equal(easyDecision.version, KEYWORD_GAP_DECISION_VERSION);
  assert.equal(easyDecision.code, "easy_win_candidate");
  assert.equal(easyDecision.easy_win, true);
  assert.match(easyDecision.reasons.join(" "), /KD 28/);
  assert.match(easyDecision.reasons.join(" "), /#3/);

  const hardDecision = classifyKeywordGapDecision(strongButHard);
  assert.equal(hardDecision.code, "high_opportunity_validate");
  assert.equal(hardDecision.easy_win, false);
  assert.match(hardDecision.reasons.join(" "), /KD 42 > 35/);

  assert.equal(classifyKeywordGapDecision(low).code, "monitor_or_skip");
  assert.deepEqual(filterAndSortKeywordGap([strongButHard, easy, low], { preset: "quick" }).map((row) => row.keyword), [easy.keyword]);
});

test("keyword gap sorting is deterministic for priority, volume, difficulty, cpc, and competitor rank", async () => {
  const { filterAndSortKeywordGap } = await import("../public/v2-keyword-gap.js");
  const rows = [
    { keyword: "alpha", competitor_position: 9, metrics: { search_volume: 100, keyword_difficulty: 30, cpc_usd: 0.5 }, intelligence: { gap_priority: { score: 70 } } },
    { keyword: "bravo", competitor_position: 2, metrics: { search_volume: 500, keyword_difficulty: 45, cpc_usd: 1.5 }, intelligence: { gap_priority: { score: 90 } } },
    { keyword: "charlie", competitor_position: 5, metrics: { search_volume: 300, keyword_difficulty: 10, cpc_usd: 3 }, intelligence: { gap_priority: { score: 80 } } },
  ];

  assert.deepEqual(filterAndSortKeywordGap(rows, { sort: "priority" }).map((row) => row.keyword), ["bravo", "charlie", "alpha"]);
  assert.deepEqual(filterAndSortKeywordGap(rows, { sort: "volume" }).map((row) => row.keyword), ["bravo", "charlie", "alpha"]);
  assert.deepEqual(filterAndSortKeywordGap(rows, { sort: "difficulty" }).map((row) => row.keyword), ["charlie", "alpha", "bravo"]);
  assert.deepEqual(filterAndSortKeywordGap(rows, { sort: "cpc" }).map((row) => row.keyword), ["charlie", "bravo", "alpha"]);
  assert.deepEqual(filterAndSortKeywordGap(rows, { sort: "rank" }).map((row) => row.keyword), ["bravo", "charlie", "alpha"]);
});

function fakeElement(tagName = "div") {
  return {
    tagName: tagName.toUpperCase(),
    children: [],
    listeners: {},
    checked: false,
    disabled: false,
    textContent: "",
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren(...children) { this.children = children; },
    addEventListener(type, listener) { this.listeners[type] = listener; },
    click() { this.listeners.click?.({ preventDefault() {} }); },
    change() { this.listeners.change?.(); },
    focus() { this.focused = true; },
    scrollIntoView(options) { this.scrolled = options || true; },
    setAttribute() {},
  };
}

test("keyword gap keyword handoff opens Keyword Explorer without triggering research", async () => {
  const { openKeywordGapKeyword } = await import("../public/v2-keyword-gap.js");
  const input = fakeElement("input");
  const documentLike = { getElementById(id) { return id === "keyword" ? input : null; } };
  const locationLike = { hash: "#competitors" };
  let frames = 0;

  const opened = openKeywordGapKeyword(" waterproof membrane ", {
    documentLike,
    locationLike,
    requestAnimationFrameLike(callback) { frames += 1; callback(); },
  });

  assert.equal(opened, true);
  assert.equal(input.value, "waterproof membrane");
  assert.equal(locationLike.hash, "keywords");
  assert.equal(input.focused, true);
  assert.deepEqual(input.scrolled, { behavior: "smooth", block: "center" });
  assert.equal(frames, 1);
});

test("keyword gap table pages 10 rows while selection remains global", async () => {
  const { createKeywordGapTable } = await import("../public/v2-keyword-gap.js");
  const body = fakeElement("tbody");
  const previous = fakeElement("button");
  const next = fakeElement("button");
  const label = fakeElement("span");
  const selected = new Set(["gap-12"]);
  let selectionUpdates = 0;
  const openedKeywords = [];
  const rows = Array.from({ length: 23 }, (_, index) => ({
    keyword: `gap-${index + 1}`,
    competitor_position: index + 1,
    competitor_url: `https://competitor.example/${index + 1}`,
    metrics: { search_volume: 100 - index, keyword_difficulty: 20, cpc_usd: 1 },
    intent: { primary: "commercial" },
    intelligence: { gap_priority: { score: 90 - index, label: "High" } },
  }));

  const table = createKeywordGapTable({
    body,
    previousButton: previous,
    nextButton: next,
    pageLabel: label,
    selectedKeywords: selected,
    onSelectionChange() { selectionUpdates += 1; },
    onKeywordOpen(item) { openedKeywords.push(item.keyword); },
    documentLike: { createElement: fakeElement },
  });
  table.setRows(rows);

  assert.equal(body.children.length, 10);
  assert.equal(body.children[0].children[1].textContent, 1);
  assert.equal(body.children[0].children[2].children[0].textContent, "gap-1");
  assert.equal(body.children[0].children[2].children[0].href, "#keywords");
  body.children[0].children[2].children[0].click();
  assert.deepEqual(openedKeywords, ["gap-1"]);
  assert.equal(label.textContent, "第 1 / 3 页 · 23 条机会");
  assert.match(body.children[0].children[8].children[1].textContent, /Easy Win 候选/);
  assert.match(body.children[0].children[8].children[1].textContent, /检查竞品排名页/);

  next.click();
  assert.equal(body.children[0].children[1].textContent, 11);
  assert.equal(body.children[1].children[0].children[0].checked, true);

  const firstVisibleCheck = body.children[0].children[0].children[0];
  firstVisibleCheck.checked = true;
  firstVisibleCheck.change();
  assert.equal(selected.has("gap-11"), true);
  assert.equal(selected.has("gap-12"), true);
  assert.equal(selectionUpdates, 1);
});

test("V2 mounts the zero-request pager while bulk actions keep all gap rows", async () => {
  const html = await readFile(new URL("../public/v2.html", import.meta.url), "utf8");
  assert.match(html, /id="gapPrev"/);
  assert.match(html, /id="gapPageLabel"/);
  assert.match(html, /id="gapNext"/);
  assert.match(html, /id="gapFilter"/);
  assert.match(html, /id="gapIntent"/);
  assert.match(html, /id="gapPreset"/);
  assert.match(html, /id="gapSort"/);
  assert.match(html, /v2-keyword-gap\.js/);
  assert.match(html, /keywordGapTable\.setRows\(gapRows\)/);
  assert.match(html, /按搜索量及竞品排名取最多 50 条/);
  assert.match(html, /gapRows\.forEach\(item=>selectedGap\.add\(item\.keyword\)\)/);
  assert.match(html, /id="exportGapMatches"/);

  const pagerSource = await readFile(new URL("../public/v2-keyword-gap.js", import.meta.url), "utf8");
  assert.doesNotMatch(pagerSource, /\bfetch\s*\(|submitSeoResearchRequest|\/api\//);
});

test("Keyword Gap CSV preserves loaded scope, origin, safe unknowns, and report ordering", async () => {
  const { keywordGapCsv, keywordGapProviderTotal } = await import("../public/v2-keyword-gap.js");
  const rows = [{
    keyword: '=SUM(1,2) "roof"', competitor_position: 0, competitor_url: "https://rival.example/roof",
    metrics: { search_volume: 0, keyword_difficulty: null, cpc_usd: 0 },
    intelligence: { gap_priority: { score: 76, label: "High" } },
  }, { keyword: "防水", competitor_position: 5 }];
  const data = { own_domain: "own.example", competitor_domain: "rival.example", total_gap_keywords: 74 };
  const metadata = {
    data, meta: { cached: true, cached_at: "2026-12-09T08:30:00Z", location_code: 2380, language_code: "it" },
    page: 2, exportScope: "current_page", loadedCount: 21, filteredCount: 12, filters: { sort: "volume", query: "roof" },
  };
  const csv = keywordGapCsv(rows, metadata);
  assert.match(csv, /"Keyword","Competitor Position","Search Volume","KD","CPC USD"/);
  assert.match(csv, /"'=SUM\(1,2\) ""roof""","",0,"",0/);
  assert.match(csv, /"own\.example","rival\.example",2380,"it","DataForSEO cache","2026-12-09T08:30:00Z",74,"",21,12,2,"current_page",2,"roof"/);
  assert.match(csv.split("\r\n")[2], /"防水",5/);
  assert.equal(keywordGapProviderTotal({ total_gap_keywords: 21 }, 21), null);
  assert.equal(keywordGapProviderTotal({ provider_total_gap_keywords: 21, total_gap_keywords: 21 }, 21), 21);
  assert.equal(keywordGapProviderTotal({ provider_total_gap_keywords: null, total_gap_keywords: 74 }, 21), null);
});
