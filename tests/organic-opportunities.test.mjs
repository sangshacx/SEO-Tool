import assert from "node:assert/strict";
import test from "node:test";

import { buildOrganicOpportunities, keywordQuickWinPoints, ctrScreen } from "../src/v2/intelligence/organic-opportunities.js";

test("Quick Win points only reward cached rankings in positions 4-20", () => {
  assert.equal(keywordQuickWinPoints({position:3,search_volume:1000,keyword_difficulty:20}),0);
  assert.ok(keywordQuickWinPoints({position:6,search_volume:1000,keyword_difficulty:20}) > keywordQuickWinPoints({position:16,search_volume:1000,keyword_difficulty:20}));
  assert.ok(keywordQuickWinPoints({position:8,search_volume:1000,keyword_difficulty:20}) > keywordQuickWinPoints({position:8,search_volume:30,keyword_difficulty:80}));
});

test("Opportunity Center prioritizes recoverable and quick-win pages with transparent components", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{organic_keywords:{available:true},top_pages:{available:true}},
    pageRows:[
      {url:"https://example.com/risk/",organic_traffic:300,organic_keywords:20,positions:{top_10:4},changes:{up:1,down:6,lost:2}},
      {url:"https://example.com/win/",organic_traffic:120,organic_keywords:15,positions:{top_10:5},changes:{up:2,down:1,lost:0}},
    ],
    keywordRows:[
      {keyword:"money term",ranking_url:"https://example.com/win/",position:7,search_volume:1000,keyword_difficulty:25,estimated_traffic:30,intent:{primary:"commercial"}},
      {keyword:"support term",ranking_url:"https://example.com/win/",position:14,search_volume:300,keyword_difficulty:40,estimated_traffic:10,intent:{primary:"informational"}},
    ],
  });
  assert.equal(data.ready,true);
  assert.equal(data.opportunities[0].url,"https://example.com/risk/");
  assert.equal(data.opportunities[0].action.code,"reclaim");
  const win=data.opportunities.find((row)=>row.url==="https://example.com/win/");
  assert.equal(win.action.code,"optimize");
  assert.equal(win.metrics.quick_win_keywords,2);
  assert.equal(win.metrics.commercial_quick_wins,1);
  assert.ok(win.components.quick_win_points > 0);
  assert.ok(win.components.business_intent_points > 0);
  assert.match(data.formula.priority_score,/capped at 100/);
});

test("Opportunity Center can synthesize page opportunities from Organic Keywords when Top Pages cache is missing", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{organic_keywords:{available:true},top_pages:null},
    keywordRows:[
      {keyword:"term",ranking_url:"https://example.com/page/",position:8,search_volume:500,keyword_difficulty:30,estimated_traffic:20,intent:{primary:"commercial"}},
    ],
  });
  assert.equal(data.opportunities.length,1);
  assert.equal(data.opportunities[0].action.code,"optimize");
  assert.equal(data.opportunities[0].confidence,"low");
  assert.equal(data.opportunities[0].metrics.organic_keywords,null);
  assert.equal(data.opportunities[0].metrics.sampled_keywords,1);
});


test("GSC page reality is an additive adjustment and never changes the no-GSC base score", () => {
  const input={
    target:"example.com",
    sources:{top_pages:{available:true}},
    pageRows:[{url:"https://example.com/page/",organic_traffic:50,organic_keywords:5,positions:{top_10:1},changes:{up:0,down:0,lost:0}}],
  };
  const base=buildOrganicOpportunities(input);
  const combined=buildOrganicOpportunities({
    ...input,
    sources:{top_pages:{available:true},gsc_pages:{available:true}},
    gscPageRows:[{
      primary_key:"https://example.com/page/",
      clicks:10,
      impressions:500,
      position:8,
      previous_clicks:20,
      previous_impressions:400,
      change:{clicks_percent:-50},
    }],
  });
  assert.equal(base.formula.version,"organic-opportunity-v0.7");
  assert.equal(base.opportunities[0].components.gsc_reality_points,0);
  assert.equal(base.opportunities[0].priority_score,base.opportunities[0].components.base_score);
  assert.ok(combined.opportunities[0].components.gsc_reality_points>0);
  assert.ok(combined.opportunities[0].priority_score>base.opportunities[0].priority_score);
  assert.equal(combined.opportunities[0].action.code,"recover");
  assert.equal(combined.opportunities[0].evidence.gsc_pages,true);
  assert.equal(combined.opportunities[0].metrics.gsc_impressions,500);
  assert.equal(combined.opportunities[0].confidence,"medium");
});


test("Query+Page GSC opportunities match same-page DataForSEO keyword evidence and drive the next query", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{
      organic_keywords:{available:true},
      top_pages:{available:true},
      gsc_pages:{available:true},
    },
    pageRows:[
      {url:"https://example.com/page/",organic_traffic:80,organic_keywords:12,positions:{top_10:3},changes:{up:0,down:0,lost:0}},
    ],
    keywordRows:[
      {
        keyword:"waterproof membrane supplier",
        ranking_url:"https://example.com/page/",
        position:18,
        search_volume:500,
        keyword_difficulty:28,
        estimated_traffic:5,
        cpc_usd:2.4,
        intent:{primary:"commercial"},
      },
      {
        keyword:"different page keyword",
        ranking_url:"https://example.com/other/",
        position:8,
        search_volume:1000,
        keyword_difficulty:15,
        estimated_traffic:30,
        intent:{primary:"transactional"},
      },
    ],
    gscQueryPageRows:[
      {
        primary_key:"waterproof membrane supplier",
        secondary_key:"https://example.com/page/",
        clicks:6,
        impressions:420,
        position:9,
        previous_clicks:8,
        previous_impressions:360,
        change:{clicks_percent:-25},
        action:{code:"quick_win",label:"Quick Win"},
      },
      {
        primary_key:"different page keyword",
        secondary_key:"https://example.com/page/",
        clicks:3,
        impressions:220,
        position:12,
        previous_clicks:3,
        previous_impressions:200,
        change:{clicks_percent:0},
      },
    ],
  });

  const page=data.opportunities.find((row)=>row.url==="https://example.com/page/");
  assert.ok(page);
  assert.equal(page.action.code,"recover");
  assert.equal(page.metrics.gsc_query_opportunities,2);
  assert.equal(page.metrics.gsc_query_recoveries,1);
  assert.equal(page.gsc_query_opportunities[0].keyword,"waterproof membrane supplier");
  assert.equal(page.gsc_query_opportunities[0].provider_match,true);
  assert.equal(page.gsc_query_opportunities[0].search_volume,500);
  assert.equal(page.gsc_query_opportunities[0].keyword_difficulty,28);
  assert.equal(page.gsc_query_opportunities[0].intent,"commercial");

  const crossPage=page.gsc_query_opportunities.find((row)=>row.keyword==="different page keyword");
  assert.equal(crossPage.provider_match,false);
  assert.equal(crossPage.search_volume,null);
  assert.equal(page.evidence.gsc_pages,true);
  assert.ok(page.components.gsc_reality_points>0);
  assert.equal(page.next_best_action.query,"waterproof membrane supplier");
  assert.equal(page.next_best_action.query_source,"gsc_query_page");
  assert.equal(data.next_best_action.page,"https://example.com/page/");
  assert.match(page.next_best_action.why_now,/GSC impressions 420/);
});


test("Next Best Action falls back to the strongest DataForSEO quick win when no GSC Query+Page evidence exists", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{organic_keywords:{available:true},top_pages:{available:true}},
    pageRows:[
      {url:"https://example.com/page/",organic_traffic:90,organic_keywords:10,positions:{top_10:3},changes:{up:0,down:0,lost:0}},
    ],
    keywordRows:[
      {
        keyword:"strong quick win",
        ranking_url:"https://example.com/page/",
        position:7,
        search_volume:1000,
        keyword_difficulty:20,
        estimated_traffic:20,
        intent:{primary:"commercial"},
      },
      {
        keyword:"weaker quick win",
        ranking_url:"https://example.com/page/",
        position:17,
        search_volume:100,
        keyword_difficulty:50,
        estimated_traffic:4,
        intent:{primary:"informational"},
      },
    ],
  });
  const page=data.opportunities[0];
  assert.equal(page.next_best_action.query,"strong quick win");
  assert.equal(page.next_best_action.query_source,"dataforseo_cache");
  assert.equal(page.next_best_action.evidence.search_volume,1000);
  assert.equal(page.next_best_action.evidence.keyword_difficulty,20);
  assert.match(page.next_best_action.why_now,/volume 1000/);
});


test("specific GSC low-CTR Top-10 evidence outranks generic Optimize when no recovery signal exists", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{
      organic_keywords:{available:true},
      top_pages:{available:true},
      gsc_pages:{available:true},
    },
    pageRows:[
      {url:"https://example.com/ctr/",organic_traffic:120,organic_keywords:10,positions:{top_10:4},changes:{up:0,down:0,lost:0}},
    ],
    keywordRows:[
      {
        keyword:"ctr target",
        ranking_url:"https://example.com/ctr/",
        position:8,
        search_volume:500,
        keyword_difficulty:25,
        estimated_traffic:12,
        intent:{primary:"commercial"},
      },
    ],
    gscQueryPageRows:[
      {
        primary_key:"ctr target",
        secondary_key:"https://example.com/ctr/",
        clicks:10,
        impressions:1000,
        position:5,
        previous_clicks:10,
        previous_impressions:900,
        change:{clicks_percent:0},
      },
    ],
  });

  const page=data.opportunities[0];
  assert.equal(page.action.code,"ctr_opportunity");
  assert.equal(page.action.label,"Improve CTR");
  assert.equal(page.metrics.gsc_query_ctr_opportunities,1);
  assert.equal(page.next_best_action.action,"ctr_opportunity");
  assert.equal(page.next_best_action.query,"ctr target");
  assert.equal(page.next_best_action.query_source,"gsc_query_page");
  assert.match(page.next_best_action.why_now,/position-specific screening floor/);
});


test("Action Queue excludes monitor-only pages and keeps the original opportunity scores unchanged", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{top_pages:{available:true}},
    pageRows:[
      {
        url:"https://example.com/monitor/",
        organic_traffic:0,
        organic_keywords:0,
        positions:{top_10:0},
        changes:{up:0,down:0,lost:0},
      },
      {
        url:"https://example.com/recover/",
        organic_traffic:60,
        organic_keywords:10,
        positions:{top_10:2},
        changes:{up:0,down:4,lost:0},
      },
    ],
  });

  const monitor=data.opportunities.find((row)=>row.url==="https://example.com/monitor/");
  const recover=data.opportunities.find((row)=>row.url==="https://example.com/recover/");
  assert.equal(monitor.action.code,"monitor");
  assert.equal(recover.action.code,"recover");
  assert.equal(data.action_queue.length,1);
  assert.equal(data.action_queue[0].page,"https://example.com/recover/");
  assert.equal(data.action_queue[0].action,"recover");
  assert.equal(data.action_queue[0].workstream,"recovery");
  assert.equal(data.action_queue[0].priority_score,recover.priority_score);
});

test("Next Best Action uses the first actionable queue item rather than a higher-scoring monitor row", () => {
  const data=buildOrganicOpportunities({
    target:"example.com",
    sources:{top_pages:{available:true}},
    pageRows:[
      {
        url:"https://example.com/monitor/",
        organic_traffic:1200,
        organic_keywords:1,
        positions:{top_10:0},
        changes:{up:0,down:0,lost:0},
      },
      {
        url:"https://example.com/recover/",
        organic_traffic:0,
        organic_keywords:10,
        positions:{top_10:0},
        changes:{up:0,down:3,lost:0},
      },
    ],
  });

  assert.equal(data.opportunities[0].url,"https://example.com/monitor/");
  assert.equal(data.opportunities[0].action.code,"monitor");
  assert.equal(data.action_queue[0].page,"https://example.com/recover/");
  assert.equal(data.next_best_action.page,"https://example.com/recover/");
  assert.equal(data.next_best_action.action,"recover");
  assert.equal(data.next_best_action.rank,1);
});

test("CTR screening is position-aware and sample-size guarded", () => {
  assert.equal(ctrScreen({position:1,impressions:1000,clicks:40}).flag,true);
  assert.equal(ctrScreen({position:10,impressions:1000,clicks:25}).flag,false);
  assert.equal(ctrScreen({position:10,impressions:100,clicks:0}).flag,false);
  assert.equal(ctrScreen({position:5,impressions:99,clicks:0}),null);
  assert.equal(ctrScreen({position:0,impressions:1000,clicks:0}),null);
  assert.equal(ctrScreen({position:5,impressions:1000,clicks:1001}),null);
});
test("Unrelated caches cannot inflate page-specific evidence", () => {
  const data=buildOrganicOpportunities({
    sources:{organic_keywords:{available:true},top_pages:{available:true}},
    pageRows:[{url:"https://example.com/other/",organic_keywords:5}],
    keywordRows:[{ranking_url:"https://example.com/one/",keyword:"term",position:8,search_volume:100}],
  });
  const item=data.opportunities.find(row=>row.url==="https://example.com/one/");
  assert.equal(item.evidence.top_pages,false);
  assert.equal(item.evidence.organic_keywords,true);
  assert.equal(item.confidence,"low");
});
test("Incomplete GSC comparisons cannot fall back to partial totals", () => {
  const data=buildOrganicOpportunities({
    sources:{gsc_pages:{available:true}},
    gscPageRows:[{primary_key:"https://example.com/p/",clicks:2,previous_clicks:100,
      impressions:500,position:12,change:{clicks_percent:null}}],
    gscQueryPageRows:[{primary_key:"query",secondary_key:"https://example.com/p/",clicks:2,
      previous_clicks:100,impressions:500,position:12,change:{clicks_percent:null}}],
  });
  const item=data.opportunities[0];
  assert.equal(item.action.code,"optimize");
  assert.equal(item.metrics.gsc_clicks_change_percent,null);
  assert.equal(item.metrics.gsc_query_recoveries,0);
  assert.equal(item.gsc_query_opportunities[0].clicks_change_percent,null);
});
test("CTR recommendation cites the flagged query", () => {
  const data=buildOrganicOpportunities({
    sources:{gsc_pages:{available:true}},
    gscQueryPageRows:[
      {primary_key:"healthy",secondary_key:"https://example.com/p/",clicks:200,impressions:2000,position:5},
      {primary_key:"low ctr",secondary_key:"https://example.com/p/",clicks:10,impressions:1000,position:1},
    ],
  });
  assert.equal(data.opportunities[0].action.code,"ctr_opportunity");
  assert.equal(data.next_best_action.query,"low ctr");
});

test("Explicit exclusion removes query evidence without deleting page aggregates; unknown stays eligible",()=>{
  const url="https://example.com/p/";
  const result=buildOrganicOpportunities({sources:{organic_keywords:{available:true},gsc_pages:{available:true}},
    relevanceProfile:{product_terms:["waterproof membrane","SBS"],buyer_terms:["supplier"],exclude_terms:["betonn.sbs"]},
    keywordRows:[
      {keyword:"betonn.sbs -beton888",ranking_url:url,position:5,search_volume:5000,intent:{primary:"commercial"}},
      {keyword:"SBS waterproof membrane supplier",ranking_url:url,position:8,search_volume:300,intent:{primary:"commercial"}},
      {keyword:"new material",ranking_url:url,position:10,search_volume:100,intent:{primary:"commercial"}}],
    gscQueryPageRows:[{primary_key:"betonn.sbs -beton888",secondary_key:url,position:1,impressions:1000,clicks:0}],
    gscPageRows:[{primary_key:url,position:12,impressions:2000,clicks:40}]});
  assert.equal(result.relevance.exclusions.dataforseo_rows,1);
  assert.equal(result.relevance.exclusions.gsc_query_page_rows,1);
  const page=result.opportunities[0];
  assert.equal(page.metrics.gsc_impressions,2000);
  assert.equal(page.metrics.commercial_quick_wins,1);
  assert.equal(page.quick_win_keywords.length,2);
  assert.equal(page.quick_win_keywords.find(x=>x.keyword==="new material").relevance.status,"unknown");
  assert.equal(page.quick_win_keywords.find(x=>x.keyword.includes("supplier")).relevance.status,"matched");
  assert.notEqual(result.next_best_action.query,"betonn.sbs -beton888");
});
