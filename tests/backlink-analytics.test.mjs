import test from "node:test";import assert from "node:assert/strict";
import {classifyRecovery,outreachRates,pageMetrics} from "../src/v2/intelligence/backlink-analytics.js";
import {onRequestGet} from "../functions/api/v2/backlinks/analytics.js";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
test("Recovery never equates unavailable or stale evidence with confirmed loss and honors stop-contact",()=>{
 const b={savedUrls:true,quality:90,relevance:85,now:new Date("2026-12-09T12:00:00Z"),summary:{state:"possible_loss_review",last_checked_at:"2026-12-08T00:00:00Z"}};
 assert.equal(classifyRecovery(b).action,"reclamation_review");assert.equal(classifyRecovery({...b,stopContact:true}).action,"manual_review_no_contact");assert.equal(classifyRecovery({...b,quality:null}).action,"review_value");assert.equal(classifyRecovery({...b,summary:{...b.summary,last_checked_at:"2026-11-01T00:00:00Z"}}).action,"recheck_stale");assert.equal(classifyRecovery({...b,summary:{state:"unavailable"}}).action,"access_review");assert.equal(outreachRates({contacted_domains:0}).reply_rate_pct,null);
 assert.equal(pageMetrics([{status:"won",summary:null}]).manual_won_without_observation,1);
});
test("Analytics counts distinct contacts and chronological replies; exact pair observations only; no inferred ROI",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"own.com"});await seedProfile(d1,{domain:"other.com"});
 for(const [own,source] of [["own.com","directory.com"],["own.com","second.com"],["other.com","directory.com"]])await d1.prepare("INSERT INTO backlink_opportunities(own_domain,referring_domain) VALUES(?,?)").bind(own,source).run();
 const id=async(own,source)=>(await d1.prepare("SELECT id FROM backlink_opportunities WHERE own_domain=? AND referring_domain=?").bind(own,source).first()).id;
 const p=await id("own.com","directory.com"),p2=await id("own.com","second.com"),other=await id("other.com","directory.com");
 let i=0;for(const [pid,type,date] of [[p,"contacted","2026-12-01"],[p,"contacted","2026-12-02"],[p,"replied","2026-12-03"],[p2,"accepted","2026-11-01"],[p2,"contacted","2026-12-01"],[other,"contacted","2026-12-01"],[other,"replied","2026-12-02"]])await d1.prepare("INSERT INTO backlink_outreach_events(prospect_id,client_event_id,event_type,channel,event_date,evidence_note,created_at) VALUES(?,?,?,'email',?,'test',?)").bind(pid,String(++i),type,date,date).run();
 const from="https://directory.com/post",to="https://own.com/product";
 await d1.prepare("INSERT INTO backlink_prospect_research(prospect_id,research_json,revision,updated_at) VALUES(?,?,1,?)").bind(p,JSON.stringify({acquired_source_url:from,acquired_target_url:to}),"2026-12-01").run();
 for(const [target,at,outcome] of [[to,"2026-12-01T00:00:00Z","observed"],["https://own.com/other","2026-12-03T00:00:00Z","not_observed"]])await d1.prepare("INSERT INTO backlink_link_observations(prospect_id,source_url,target_url,checked_at,outcome,attributes_json) VALUES(?,?,?,?,?,'[]')").bind(p,from,target,at,outcome).run();
 const request=new Request("https://preview.example/api/v2/backlinks/analytics?own_domain=own.com",{headers:{"cf-access-jwt-assertion":"test"}});
 const response=await onRequestGet({request,env:{DB:d1}}),x=await response.json();assert.equal(response.status,200,JSON.stringify(x));assert.equal(x.data.all_site.saved_domains,2);assert.equal(x.data.all_site.contacted_domains,2);assert.equal(x.data.all_site.reply_rate_pct,50);assert.equal(x.data.all_site.acceptance_rate_pct,0);assert.equal(x.data.current_page.latest_observed,1);assert.equal(x.data.rows[0].summary.observation_count,1);assert.equal(x.data.roi.revenue,null);assert.equal(x.meta.provider_requests,0);
 assert.equal((await onRequestGet({request:new Request(request.url),env:{DB:d1}})).status,401);
});
