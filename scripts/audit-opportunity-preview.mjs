import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/v2/organic/opportunities.js";

export async function auditPreviewOpportunities({ target, markets, cache, readPreviewD1, cachedKeywordCounts }) {
  const queries = new Map();
  function readRows(sql, params) {
    const key = JSON.stringify([sql, params]);
    if (!queries.has(key)) queries.set(key, readPreviewD1(sql, params));
    return queries.get(key);
  }
  const db = {
    prepare(sql) {
      // D1's read methods also accept writes. The audit adapter allows only a single SELECT/CTE.
      if (!/^\s*(SELECT|WITH)\b/i.test(sql) || /;\s*\S|\b(INSERT|UPDATE|DELETE|REPLACE|ALTER|CREATE|DROP|PRAGMA|ATTACH)\b/i.test(sql)) {
        throw new Error("Unexpected statement in read-only Opportunity audit");
      }
      function bind(...params) {
        return {
          async first() { return (await readRows(sql, params))[0] ?? null; },
          async all() { return { results: await readRows(sql, params) }; },
        };
      }
      return { bind, ...bind() };
    },
  };

  async function run(market, scope) {
    const request = new Request("https://audit.invalid/api/v2/organic/opportunities", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Local function invocation only. This placeholder never goes to a hosted endpoint.
        "CF-Access-Jwt-Assertion": "local-audit-fixture",
      },
      body: JSON.stringify({
        target,
        location_code: market.locationCode,
        language_code: market.languageCode,
        recommendation_scope: scope,
      }),
    });
    const response = await onRequestPost({ request, env: { CACHE: cache, DB: db } });
    const { data, meta } = await response.json();
    assert.ok(response.ok && data, "Opportunity handler did not return evidence");
    assert.ok(meta?.provider_requests === 0 && meta?.actual_cost_usd === 0, "Expected a zero-cost decision");
    assert.equal(data.analysis_scope.dataforseo.location_code, market.locationCode, "Wrong market");
    assert.equal(data.analysis_scope.dataforseo.language_code, market.languageCode, "Wrong language");
    const keywords = data.sources.organic_keywords;
    const pages = data.sources.top_pages;
    assert.ok(keywords?.sample_rows > 0, "Expected actual keyword cache");
    assert.equal(keywords.sample_rows, cachedKeywordCounts.get(market.locationCode), "Keyword evidence count differs from cache reader");
    const gscScope = data.scoring_evidence.gsc?.scope ?? null;
    if (scope === "global_gsc") {
      assert.ok(keywords.input_rows === 0 && (pages?.input_rows ?? 0) === 0, "Global GSC scored provider cache");
      assert.equal(gscScope, "property_global", "Expected stored site-wide GSC");
      assert.ok(data.action_queue.every(action => action.query_source !== "dataforseo_cache"), "Unexpected provider query in global action queue");
    } else {
      assert.equal(gscScope, data.country_evidence.available ? "country_exact_keyword_page" : null, "Market GSC scope mismatch");
      if (!gscScope) assert.ok(data.action_queue.every(action => action.query_source !== "gsc_query_page"), "Ineligible GSC evidence entered market queue");
    }
    const top = data.next_best_action;
    console.log(JSON.stringify({
      ...market, scope, state: "opportunity_cache_evidence",
      keyword_samples: keywords.sample_rows, keyword_inputs: keywords.input_rows,
      top_page_samples: pages?.sample_rows ?? null, top_page_inputs: pages?.input_rows ?? 0,
      gsc_scope: gscScope, country_reason: data.country_evidence.reason,
      gsc_latest_date: data.sources.gsc_pages?.latest_date ?? null,
      gsc_covered_days: data.sources.gsc_pages?.coverage?.current_days ?? null,
      active_actions: data.action_queue.length, first_action: top?.action ?? null,
      first_source: top?.query_source ?? null, first_priority: top?.priority_score ?? null,
      first_confidence: top?.confidence ?? null, provider_requests: 0, actual_cost_usd: 0,
    }));
    return scope === "global_gsc" ? JSON.stringify(data.action_queue.map(({ page, query, action, priority_score }) =>
      [page, query, action, priority_score])) : null;
  }

  const globalResults = [];
  for (const market of markets) {
    await run(market, "market");
    globalResults.push(await run(market, "global_gsc"));
  }
  assert.ok(globalResults.every(result => result === globalResults[0]), "Site-wide recommendations changed with the selected market");
  console.log(JSON.stringify({ state: "opportunity_global_scope_parity", markets: markets.length, exact_match: true }));
}
