import test from "node:test";
import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {summarizeAuditRow,summarizeCalibration} from "../src/v2/intelligence/opportunity-validation.js";
import {readOpportunityValidation,saveScoreSnapshot} from "../src/v2/storage/opportunity-validation.js";
test("Strict coverage and overlap block false gains; historical score not calibrated",()=>{
 const row={start_at:"2026-08-01",start_score:85,before_days:7,after_days:7,before_synced:7,after_synced:7,before_clicks:20,after_clicks:30,before_impressions:200,after_impressions:200};
 const a=summarizeAuditRow(row,7);assert.equal(a.observed,"increased");assert.equal(a.clicks_change_percent,50);
 for(const patch of [{after_days:6},{before_synced:6},{overlap:1},{reopened:1},{before_clicks:0},{start_at:null}])assert.equal(summarizeAuditRow({...row,...patch},7).clicks_change_percent,null);
 assert.equal(summarizeCalibration([a]).bands[3].observed_increase_rate,null);
});
test("Snapshot is server-computed, market-specific and immutable within day",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const site=await d1.prepare("SELECT id FROM site_profiles WHERE domain=?").bind("example.com").first();
 const data={formula:{version:"v0.7"},action_queue:[{page:"https://example.com/p",action:"optimize",query:"term",priority_score:80}]};
 const args={siteId:site.id,locationCode:2840,languageCode:"en",data,now:new Date("2026-09-01T00:00:00Z")};
 assert.equal((await saveScoreSnapshot(d1,args)).captured,1);
 data.action_queue[0].priority_score=99;
 assert.equal((await saveScoreSnapshot(d1,args)).captured,0);
 assert.equal((await d1.prepare("SELECT priority_score FROM seo_opportunity_score_snapshots").bind().first()).priority_score,80);
});
test("D1 audit uses start score and exact property, observes complete windows only",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const site=await d1.prepare("SELECT id FROM site_profiles WHERE domain=?").bind("example.com").first();
 const url="https://example.com/p",property="sc-domain:example.com";
 await d1.prepare("INSERT INTO seo_action_workflow(site_profile_id,page_url,action_code,query_text,status) VALUES(?,?,?,?,?)").bind(site.id,url,"optimize","term","done").run();
 const w=await d1.prepare("SELECT id FROM seo_action_workflow").bind().first();
 for(const [from,to,score,date] of [["new","in_progress",70,"2026-09-10 12:00:00"],["in_progress","done",99,"2026-09-12 12:00:00"],["done","done",100,"2026-09-13 12:00:00"]])await d1.prepare("INSERT INTO seo_action_workflow_events(site_profile_id,workflow_id,page_url,action_code,query_text,from_status,to_status,priority_score,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(site.id,w.id,url,"optimize","term",from,to,score,date).run();
 for(const [start,clicks] of [[2,2],[14,4]])for(let i=0;i<7;i++){
   const date="2026-09-"+String(start+i).padStart(2,"0");
   await d1.prepare("INSERT INTO gsc_search_analytics_daily(site_profile_id,property,date,dimension_set,query_text,page_url,clicks,impressions,position) VALUES(?,?,?,?,?,?,?,?,?)").bind(site.id,property,date,"query_page","term",url,clicks,50,5).run();
   await d1.prepare("INSERT INTO gsc_sync_runs(site_profile_id,property,target_date,dimension_sets_json,row_limit_per_set,status,started_at,completed_at) VALUES(?,?,?,?,?,?,?,?)").bind(site.id,property,date,'["query_page"]',1000,"success",date,date).run();
 }
 const d=await readOpportunityValidation(d1,{siteId:site.id,property,days:7});
 assert.equal(d.rows.length,1);assert.equal(d.rows[0].score,70);assert.equal(d.rows[0].ready,true);assert.equal(d.rows[0].clicks_change_percent,100);
 assert.equal((await readOpportunityValidation(d1,{siteId:site.id,property,days:28})).rows[0].ready,false);
 assert.equal((await readOpportunityValidation(d1,{siteId:site.id,property:"https://example.com/",days:7})).rows[0].ready,false);
});
