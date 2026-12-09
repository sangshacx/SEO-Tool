import test from "node:test";import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile,memoryCache} from "./dashboard-test-helpers.mjs";
import {backlinkDetailsCacheKey} from "../src/v2/backlinks/domain.js";
import {onRequestPost} from "../functions/api/v2/backlinks/source-evidence.js";
test("Source evidence only reads cached exact source and competitor, never provider",async ctx=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const key=backlinkDetailsCacheKey({domain:"competitor.com",limit:25,offset:0,sort:"rank",status:"live",follow:"all"});
 const row={url_from:"https://directory.com/article",url_to:"https://competitor.com/p",anchor:"TPO",dofollow:true};
 const env={DB:d1,CACHE:memoryCache({[key]:{target:"competitor.com",items:[row,row,{...row,url_from:"https://directory.com.evil.com/p"},{...row,url_to:"https://other.com/p"},{...row,is_lost:true},{...row,url_from:"https://user@directory.com/p"}]}})};
 const prev=globalThis.fetch;globalThis.fetch=async()=>{throw Error("No provider requests permitted");};ctx.after(()=>globalThis.fetch=prev);
 const req=(referring_domain,auth=true)=>new Request("https://preview.example/api/v2/backlinks/source-evidence",{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify({own_domain:"example.com",referring_domain,competitor_domains:["competitor.com"]})});
 const r=await onRequestPost({request:req("directory.com"),env});assert.equal(r.status,200);const p=await r.json();assert.equal(p.data.rows.length,1);assert.equal(p.data.rows[0].source_url,row.url_from);assert.equal(p.meta.provider_requests,0);
 const none=await (await onRequestPost({request:req("other.com"),env})).json();assert.equal(none.data.status,"not_found_in_sample");assert.equal((await onRequestPost({request:req("directory.com",false),env})).status,401);
});
