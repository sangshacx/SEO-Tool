import assert from "node:assert/strict";
import test from "node:test";
import {buildCtrBaseline,readHistoricalCtrBaseline} from "../src/v2/intelligence/historical-ctr.js";
import {ctrScreen,buildOrganicOpportunities} from "../src/v2/intelligence/organic-opportunities.js";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
const context={days:28,propertyCount:1,start:"2026-08-01",end:"2026-08-28"};
test("Historical band is learned only from sufficient comparable prior data",()=>{
 const rows=[{band:"8-10",pairs:40,impressions:10000,clicks:1200}];
 const b=buildCtrBaseline(rows,context);
 assert.equal(b.available,true);
 assert.equal(b.bands["8-10"].ctr,0.12);
 const row={position:9,impressions:1000,clicks:25};
 assert.equal(ctrScreen(row).flag,false);
 assert.equal(ctrScreen(row,b).flag,true);
 assert.equal(ctrScreen(row,b).method,"historical-query-page-v1");
 assert.equal(ctrScreen(row,buildCtrBaseline(rows,{...context,days:27})).method,"provisional-position-floor-wilson-v1");
 assert.equal(buildCtrBaseline(rows,{...context,truncated:true}).available,false);
 assert.equal(buildCtrBaseline(rows,{...context,propertyCount:2}).available,false);
 assert.equal(buildCtrBaseline([{...rows[0],pairs:19}],context).available,false);
});
test("Historical baseline applies only to query-page evidence, never page aggregate",()=>{
 const b=buildCtrBaseline([{band:"8-10",pairs:40,impressions:10000,clicks:1200}],context);
 const url="https://example.com/p/";
 const d=buildOrganicOpportunities({ctrBaseline:b,sources:{gsc_pages:{available:true}},
 gscQueryPageRows:[{primary_key:"term",secondary_key:url,position:9,impressions:1000,clicks:25}],
 gscPageRows:[{primary_key:url,position:9,impressions:1000,clicks:25}]});
 const p=d.opportunities[0];
 assert.equal(p.action.code,"ctr_opportunity");
 assert.equal(p.gsc_query_opportunities[0].ctr_screen.method,"historical-query-page-v1");
 assert.equal(p.ctr_screen.method,"provisional-position-floor-wilson-v1");
});
test("D1 historical baseline excludes current period and separates sites",async()=>{
 const {d1}=await dashboardDatabase();
 await seedProfile(d1,{domain:"example.com"});
 const site=await d1.prepare("SELECT id FROM site_profiles WHERE domain=?").bind("example.com").first();
 for(let i=1;i<=28;i++){
   const date="2026-08-"+String(i).padStart(2,"0");
   await d1.prepare("INSERT INTO gsc_sync_runs(site_profile_id,property,target_date,dimension_sets_json,row_limit_per_set,status,started_at,completed_at) VALUES(?,?,?,?,?,?,?,?)").bind(site.id,"sc-domain:example.com",date,'["query_page"]',1000,"success",date,date).run();
   for(let q=0;q<20;q++) await d1.prepare("INSERT INTO gsc_search_analytics_daily(site_profile_id,property,date,dimension_set,query_text,page_url,clicks,impressions,position) VALUES(?,?,?,?,?,?,?,?,?)").bind(site.id,"sc-domain:example.com",date,"query_page","term"+q,"https://example.com/p",2,10,9).run();
 }
 await d1.prepare("INSERT INTO gsc_search_analytics_daily(site_profile_id,property,date,dimension_set,query_text,page_url,clicks,impressions,position) VALUES(?,?,?,?,?,?,?,?,?)").bind(site.id,"sc-domain:example.com","2026-08-29","query_page","term0","https://example.com/p",0,10000,9).run();
 const b=await readHistoricalCtrBaseline(d1,{siteId:site.id,property:"sc-domain:example.com",window:{previous_start:"2026-08-01",previous_end:"2026-08-28",current_end:"2026-09-25"}});
 assert.equal(b.available,true);
 assert.equal(b.bands["8-10"].impressions,5600);
 assert.equal(b.bands["8-10"].ctr,0.2);
 await d1.prepare("UPDATE gsc_sync_runs SET status='partial' WHERE target_date=?").bind("2026-08-01").run();
 assert.equal((await readHistoricalCtrBaseline(d1,{siteId:site.id,property:"sc-domain:example.com",window:{previous_start:"2026-08-01",previous_end:"2026-08-28",current_end:"2026-09-25"}})).available,false);
});
