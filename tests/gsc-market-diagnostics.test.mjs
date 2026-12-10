import test from "node:test";
import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {normalizeGscMarketScope,readGscMarketDiagnostics} from "../src/v2/storage/gsc-market-diagnostics.js";
import {replaceGscAnalyticsPartition} from "../src/v2/storage/gsc-search-analytics.js";
import {normalizeGscSyncRequest} from "../src/v2/gsc/sync-plan.js";
import {mergeCannibalizationActions} from "../src/v2/intelligence/cannibalization-actions.js";
test("Joint sync is explicit and scoped rows cannot fall back to global or different property",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const site=await d1.prepare("SELECT id FROM site_profiles WHERE domain=?").bind("example.com").first();
 const prop="sc-domain:example.com",date="2026-09-16",url="https://example.com/p";
 const r=(country,device,clicks)=>({query:"term",page:url,country,device,clicks,impressions:100,position:5});
 await replaceGscAnalyticsPartition(d1,{siteProfileId:site.id,property:prop,date,dimensionSet:"query_page_country_device",rows:[r("usa","MOBILE",4),r("usa","DESKTOP",10),r("gbr","MOBILE",20)]});
 await replaceGscAnalyticsPartition(d1,{siteProfileId:site.id,property:prop,date,dimensionSet:"query_page",rows:[r("","",99)]});
 const out=await readGscMarketDiagnostics(d1,{siteId:site.id,property:prop,scope:normalizeGscMarketScope({country:"usa",device:"mobile"})});
 assert.equal(out.rows.length,1);assert.equal(out.rows[0].clicks,4);assert.equal(out.rows[0].ctr_screen,null);assert.equal(out.language,null);
 const absent=await readGscMarketDiagnostics(d1,{siteId:site.id,property:prop,scope:{country:"VNM",device:null}});
 assert.equal(absent.available,false);assert.equal(absent.rows.length,0);
 const other=await readGscMarketDiagnostics(d1,{siteId:site.id,property:"https://example.com/",scope:{country:"USA",device:null}});
 assert.equal(other.available,false);
 assert.throws(()=>normalizeGscMarketScope({country:"US"}));
 assert.equal(normalizeGscSyncRequest({dimension_sets:["query_page_country_device"]}).dimension_sets[0],"query_page_country_device");
 assert.ok(!normalizeGscSyncRequest().dimension_sets.includes("query_page_country_device"));
});
test("Different locale path hints lower priority without asserting hreflang or language",()=>{
 const candidate={query:"tpo",severity:"high_overlap",total_impressions:500,primary_page:{page_url:"https://example.com/hr/tpo/",impression_share:0.5},competing_page:{page_url:"https://example.com/it/tpo/",impression_share:0.4}};
 const result=mergeCannibalizationActions({},[candidate]);const row=result.action_queue[0];
 assert.equal(row.confidence,"low");assert.equal(row.evidence.requires_hreflang_review,true);assert.ok(row.priority_score<=45);
 assert.match(row.why_now,/hreflang/);
});

test("Scoped baseline uses prior same-country/device rows and refuses small current samples",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const site=await d1.prepare("SELECT id FROM site_profiles WHERE domain=?").bind("example.com").first();
 const prop="sc-domain:example.com",set="query_page_country_device",url="https://example.com/p";
 for(let i=0;i<56;i++){
   const date=new Date(Date.UTC(2026,6,1+i)).toISOString().slice(0,10);
   const rows=i<28?Array.from({length:20},(_,q)=>({query:"term"+q,page:url,country:"usa",device:"MOBILE",clicks:2,impressions:10,position:9})):
     [{query:"term0",page:url,country:"usa",device:"MOBILE",clicks:0,impressions:10,position:9},
      {query:"small",page:url,country:"usa",device:"MOBILE",clicks:0,impressions:1,position:9}];
   rows.push({query:"term0",page:url,country:"gbr",device:"MOBILE",clicks:10,impressions:10,position:9});
   await replaceGscAnalyticsPartition(d1,{siteProfileId:site.id,property:prop,date,dimensionSet:set,rows});
   await d1.prepare("INSERT INTO gsc_sync_runs(site_profile_id,property,target_date,dimension_sets_json,row_limit_per_set,status,started_at,completed_at) VALUES(?,?,?,?,?,?,?,?)").bind(site.id,prop,date,JSON.stringify([set]),1000,"success",date,date).run();
 }
 const d=await readGscMarketDiagnostics(d1,{siteId:site.id,property:prop,scope:{country:"USA",device:"MOBILE"}});
 assert.equal(d.coverage.current_days,28);assert.equal(d.coverage.previous_days,28);
 assert.equal(d.ctr_baseline.bands["8-10"].impressions,5600);
 assert.equal(d.ctr_baseline.bands["8-10"].ctr,0.2);
 assert.equal(d.rows.find(x=>x.query==="term0").ctr_screen.flag,true);
 assert.equal(d.rows.find(x=>x.query==="small").ctr_screen,null);
});
