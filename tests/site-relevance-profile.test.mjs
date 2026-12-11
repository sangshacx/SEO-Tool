import test from "node:test";import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {onRequestGet,onRequestPost} from "../functions/api/v2/organic/relevance-profile.js";
import {onRequestPost as opportunities} from "../functions/api/v2/organic/opportunities.js";
import {memoryCache} from "./dashboard-test-helpers.mjs";
test("Site profiles persist across clients, isolate domains and reject stale writes",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});await seedProfile(d1,{domain:"other.com"});
 const headers={"cf-access-jwt-assertion":"test","content-type":"application/json"};
 const req=(body)=>new Request("https://preview.example/api/v2/organic/relevance-profile",{method:"POST",headers,body:JSON.stringify(body)});
 const input={target:"example.com",profile:{product_terms:["TPO"],exclude_terms:["betonn.sbs"]},expected_revision:0};
 const r=await onRequestPost({request:req(input),env:{DB:d1}});assert.equal(r.status,200);assert.equal((await r.json()).data.revision,1);
 assert.equal((await onRequestPost({request:req(input),env:{DB:d1}})).status,409);
 const get=async domain=>(await (await onRequestGet({request:new Request("https://preview.example/api/v2/organic/relevance-profile?target="+domain,{headers}),env:{DB:d1}})).json()).data;
 assert.deepEqual((await get("example.com")).profile.product_terms,["tpo"]);assert.equal((await get("other.com")).revision,0);
 const result=await opportunities({request:new Request("https://preview.example/api/v2/organic/opportunities",{method:"POST",headers,body:JSON.stringify({target:"example.com",location_code:2840,language_code:"en",recommendation_scope:"market"})}),env:{DB:d1,CACHE:memoryCache()}});
 assert.deepEqual((await result.json()).data.relevance.profile.exclude_terms,["betonn.sbs"]);
 assert.equal((await onRequestPost({request:req({...input,target:"unmanaged.com"}),env:{DB:d1}})).status,409);
});
