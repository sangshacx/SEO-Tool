import test from "node:test";import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile,memoryCache} from "./dashboard-test-helpers.mjs";
import {buildOrganicKeywordsCacheKey} from "../src/v2/organic/organic-keywords-cache.js";
import {sourcePageSignals,cachedDomainTraffic} from "../src/v2/intelligence/backlink-source-value.js";
import {backlinkDetailsCacheKey} from "../src/v2/backlinks/domain.js";
import {onRequestPost} from "../functions/api/v2/backlinks/source-evidence.js";
test("Source evidence only reads cached exact source and competitor, never provider",async ctx=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const key=backlinkDetailsCacheKey({domain:"competitor.com",limit:25,offset:0,sort:"rank",status:"live",follow:"all"});
 const row={url_from:"https://directory.com/article",url_to:"https://competitor.com/p",anchor:"TPO",dofollow:true,page_from_rank:35,domain_from_rank:70,spam_score:null,semantic_location:"main",text_pre:"Roofing membranes"};
 const env={DB:d1,CACHE:memoryCache({[key]:{target:"competitor.com",items:[row,row,{...row,url_from:"https://directory.com.evil.com/p"},{...row,url_to:"https://other.com/p"},{...row,is_lost:true},{...row,url_from:"https://user@directory.com/p"}]}})};
 const prev=globalThis.fetch;globalThis.fetch=async()=>{throw Error("No provider requests permitted");};ctx.after(()=>globalThis.fetch=prev);
 const req=(referring_domain,auth=true)=>new Request("https://preview.example/api/v2/backlinks/source-evidence",{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify({own_domain:"example.com",referring_domain,competitor_domains:["competitor.com"]})});
 const r=await onRequestPost({request:req("directory.com"),env});assert.equal(r.status,200);const p=await r.json();assert.equal(p.data.rows.length,1);assert.equal(p.data.rows[0].source_url,row.url_from);assert.equal(p.data.rows[0].page_rank,35);assert.equal(p.data.rows[0].spam_score,null);assert.equal(p.data.rows[0].context_before,"Roofing membranes");assert.equal(p.data.traffic.status,"no_fresh_compatible_cache");assert.equal(p.meta.provider_requests,0);
 const none=await (await onRequestPost({request:req("other.com"),env})).json();assert.equal(none.data.status,"not_found_in_sample");assert.equal((await onRequestPost({request:req("directory.com",false),env})).status,401);
});

test("Domain traffic uses only exact default market fresh domain caches and preserves zero",async()=>{
 const domain="directory.com",now=new Date("2026-12-09T12:00:00Z"),locationCode=2840,languageCode="en";
 const key=(loc,depth)=>buildOrganicKeywordsCacheKey({target:domain,locationCode:loc,languageCode,depth});
 const record=(date,traffic)=>({cached_at:date,data:{target:domain,target_type:"domain",historical_serp_mode:"live",organic:{estimated_monthly_traffic:traffic,ranked_keywords:10}}});
 const c=memoryCache({[key(2840,1000)]:record("2026-11-01",900),[key(2840,500)]:record("2026-12-08",0),[key(2380,1000)]:record("2026-12-08",10000)});
 const r=await cachedDomainTraffic(c,{domain,locationCode,languageCode,now});
 assert.equal(r.status,"cached_estimate");assert.equal(r.estimated_monthly_traffic,0);assert.equal(r.cache_depth,500);
 assert.equal((await cachedDomainTraffic(c,{domain,locationCode:2276,languageCode,now})).estimated_monthly_traffic,null);
 assert.equal(sourcePageSignals({page_from_rank:0,spam_score:null,rank:110}).page_rank,0);
 assert.equal(sourcePageSignals({page_from_rank:0,spam_score:null,rank:110}).backlink_rank,null);
});
