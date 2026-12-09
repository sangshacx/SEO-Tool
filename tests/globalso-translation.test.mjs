import test from "node:test";import assert from "node:assert/strict";
import {dashboardDatabase,memoryCache} from "./dashboard-test-helpers.mjs";
import {onRequestPost,onRequestGet} from "../functions/api/v2/translation.js";
import {globalsoTranslate,normalizeTranslationInput} from "../src/v2/providers/globalso-translate.js";
const origin="https://audit-opportunities-v05.seo-tool-dme.pages.dev",url=origin+"/api/v2/translation";
const req=(body,headers={})=>new Request(url,{method:"POST",headers:{"content-type":"application/json","cf-access-jwt-assertion":"test",...headers},body:JSON.stringify(body)});
test("Globalso adapter matches uploaded plugin protocol, fails on partial result",async()=>{
 const args={texts:["membrana","tetto"],source:"it",target:"zh",apiKey:"fake",origin};
 const out=await globalsoTranslate({...args,fetchImpl:async(u,o)=>{assert.equal(u,"https://api.cmer.com/translate");assert.equal(o.headers.Referer,origin+"/");assert.equal(o.headers["X-CmerApi-Host"],"ai_translate.p.cmer.com");assert.equal(o.redirect,"error");assert.deepEqual(JSON.parse(o.body),{texts:args.texts,sl:"it",tl:"zh"});return new Response(JSON.stringify({texts:["防水膜","屋顶"]}));}});
 assert.deepEqual(out,["防水膜","屋顶"]);
 await assert.rejects(()=>globalsoTranslate({...args,fetchImpl:async()=>new Response(JSON.stringify({texts:["one"]}))}),/INVALID_PROVIDER_RESPONSE/);
});
test("Disabled by default; explicit consent, batch cache, and local counters; no real network",async()=>{
 const {d1}=await dashboardDatabase();const env={DB:d1,CACHE:memoryCache(),GLOBALSO_TRANSLATE_API_KEY:"test",GLOBALSO_TRANSLATE_ALLOWED_ORIGIN:origin};
 const input={texts:["membrana","membrana","tetto"],source_language:"it",allow_provider_request:true};
 let calls=0;const data={fetchImpl:async()=>{calls++;return new Response(JSON.stringify({texts:["防水膜","屋顶"]}));}};
 assert.equal((await onRequestPost({request:req(input),env,data})).status,503);assert.equal(calls,0);
 env.GLOBALSO_TRANSLATE_ENABLED="true";
 assert.equal((await onRequestPost({request:req({...input,allow_provider_request:false}),env,data})).status,409);
 assert.equal((await onRequestPost({request:req(input,{"origin":"https://other.example"}),env,data})).status,403);
 const first=await (await onRequestPost({request:req(input),env,data})).json();assert.equal(first.ok,true);assert.equal(first.meta.submitted_characters,13);assert.equal(calls,1);
 assert.equal((await (await onRequestPost({request:req(input),env,data})).json()).meta.cached,true);assert.equal(calls,1);
 const status=await (await onRequestGet({request:new Request(url,{headers:{"cf-access-jwt-assertion":"test"}}),env})).json();assert.equal(status.data.usage.attempted_requests,1);assert.equal(status.data.usage.attempted_characters,13);assert.equal(status.data.usage.successful_requests,1);assert.ok(!JSON.stringify(status).includes("API_KEY"));
 const day=new Date().toISOString().slice(0,10);await d1.prepare("UPDATE translation_daily_usage SET attempted_characters=9999 WHERE utc_day=?").bind(day).run();
 assert.equal((await onRequestPost({request:req({...input,texts:["new"]}),env,data})).status,429);assert.equal(calls,1);
 assert.throws(()=>normalizeTranslationInput({...input,source_language:"auto"}));
});
