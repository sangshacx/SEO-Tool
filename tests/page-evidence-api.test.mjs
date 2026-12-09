import test from "node:test";
import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {persistSerpCompetitors} from "../src/v2/storage/serp-competitors.js";
import {onRequestPost} from "../functions/api/v2/organic/page-evidence.js";
const request=(body,access=true)=>new Request("https://preview.example/api/v2/organic/page-evidence",{method:"POST",headers:{"content-type":"application/json",...(access?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify(body)});
const input={target:"example.com",page:"https://example.com/product/",keyword:"gearbox",location_code:2840,language_code:"en"};
test("Evidence uses exact market and fresh cache, never fetches",async ctx=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error("unexpected");};ctx.after(()=>globalThis.fetch=original);
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 await persistSerpCompetitors({db:d1,keyword:"gearbox",normalizedKeyword:"gearbox",languageCode:"en",locationCode:2840,data:{checked_at:"2026-12-08",items:[{position:1,domain:"rival.com",url:"https://rival.com/p",title:"Competitor"},{position:2,domain:"example.com",url:input.page,title:"Own"}]},actualCostUsd:0.01});
 let response=await onRequestPost({request:request(input),env:{DB:d1}});let result=await response.json();
 assert.equal(response.status,200);assert.deepEqual(result.data.exact_page_positions,[2]);assert.equal(result.data.items[0].own_site,false);assert.equal(result.meta.provider_requests,0);
 result=await (await onRequestPost({request:request({...input,keyword:"missing"}),env:{DB:d1}})).json();assert.equal(result.data.available,false);
 result=await (await onRequestPost({request:request({...input,location_code:2826}),env:{DB:d1}})).json();assert.equal(result.data.available,false);
 assert.equal((await onRequestPost({request:request({...input,page:"https://example.com.evil.test/" }),env:{DB:d1}})).status,409);
 assert.equal((await onRequestPost({request:request(input,false),env:{DB:d1}})).status,401);
 assert.equal(calls,0);
});
