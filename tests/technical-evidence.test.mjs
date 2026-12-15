import test from "node:test";
import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile,memoryCache} from "./dashboard-test-helpers.mjs";
import {normalizeTechnical,queryTechnical} from "../src/v2/providers/google-technical.js";
import {onRequestPost,propertyContains} from "../functions/api/v2/organic/technical-evidence.js";
test("Index scope and lab vs field results remain separate",()=>{
 assert.equal(propertyContains("sc-domain:example.com",new URL("https://sub.example.com/p")),true);
 assert.equal(propertyContains("sc-domain:example.com",new URL("https://badexample.com/p")),false);
 assert.equal(propertyContains("https://example.com/a/",new URL("https://example.com/ab/p")),false);
 const l=normalizeTechnical("pagespeed",{lighthouseResult:{categories:{performance:{score:0.82}},audits:{"total-blocking-time":{numericValue:200,numericUnit:"millisecond"}}}});
 assert.equal(l.performance_score,82);assert.equal(l.metrics["total-blocking-time"].value,200);assert.equal(l.scope,"lab_single_run");
 const c=normalizeTechnical("crux",{record:{key:{url:"https://example.com/p"},metrics:{cumulative_layout_shift:{percentiles:{p75:"0.12"}}}}});
 assert.equal(c.metrics.cumulative_layout_shift.p75,0.12);assert.equal(c.metrics.interaction_to_next_paint,undefined);
 assert.equal(normalizeTechnical("inspection",{inspectionResult:{indexStatusResult:{verdict:"PASS",googleCanonical:"https://example.com/p"}}}).verdict,"PASS");
});
test("URL Inspection distinguishes rejected inputs, authorization, and Google server failures", async () => {
 const cases = [
   [400, "GOOGLE_INSPECTION_INPUT_REJECTED", 400],
   [401, "GOOGLE_INSPECTION_AUTH_REJECTED", 401],
   [403, "GOOGLE_PERMISSION_OR_API_DISABLED", 403],
   [429, "GOOGLE_QUOTA_EXCEEDED", 429],
   [503, "GOOGLE_INSPECTION_UPSTREAM_ERROR", 502],
 ];
 for (const [status, code, httpStatus] of cases) {
   await assert.rejects(queryTechnical({
     kind: "inspection", page: "https://example.com/", property: "sc-domain:example.com",
     accessToken: "test-token",
     fetcher: async () => new Response("private upstream details", {status}),
   }), {code, httpStatus, message: code});
 }
});

test("URL Inspection separates transport failures and timeouts without exposing exception details", async () => {
 for (const [cause, code] of [
   [new Error("private transport details"), "GOOGLE_INSPECTION_TRANSPORT_ERROR"],
   [new DOMException("private timeout details", "TimeoutError"), "GOOGLE_INSPECTION_TIMEOUT"],
 ]) {
   await assert.rejects(queryTechnical({
     kind: "inspection", page: "https://example.com/", property: "sc-domain:example.com",
     accessToken: "test-token",
     fetcher: async () => { throw cause; },
   }), {code, httpStatus: 502, message: code});
 }
});

test("technical Google requests use manual redirect handling and never follow redirects", async () => {
 const target = {
   kind: "inspection", page: "https://example.com/", property: "sc-domain:example.com",
   accessToken: "fixture-token",
 };
 const redirects = [
   new Response(null, {status: 307, headers: {location: "https://redirect.example/"}}),
   {type: "opaqueredirect", status: 0},
 ];
 for (const response of redirects) {
   const calls = [];
   await assert.rejects(queryTechnical({
     ...target,
     fetcher: async (url, options) => {
       calls.push({url, redirect: options.redirect});
       return response;
     },
   }), {code: "GOOGLE_TECHNICAL_UNEXPECTED_REDIRECT", httpStatus: 502});
   assert.deepEqual(calls, [{
     url: "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
     redirect: "manual",
   }]);
 }
});

test("CrUX 404 returns unavailable, no origin fallback",async()=>{
 let calls=0;
 const d=await queryTechnical({kind:"crux",page:"https://example.com/p",device:"MOBILE",apiKey:"test",fetcher:async(url,o)=>{calls++;assert.equal(JSON.parse(o.body).formFactor,"PHONE");assert.equal(JSON.parse(o.body).url,"https://example.com/p");return new Response("{}",{status:404});}});
 assert.equal(d.available,false);assert.equal(calls,1);
});
test("Technical endpoint is cache-first, own site only, opt-in and server key only",async ctx=>{
 const old=globalThis.fetch;let calls=0;
 globalThis.fetch=async(u)=>{calls++;assert.equal(new URL(u).hostname,"pagespeedonline.googleapis.com");return new Response(JSON.stringify({lighthouseResult:{categories:{performance:{score:0.75}},audits:{}}}));};ctx.after(()=>globalThis.fetch=old);
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});const env={DB:d1,CACHE:memoryCache(),GOOGLE_PERFORMANCE_API_KEY:"server-test-key"};
 const input={target:"example.com",page:"https://example.com/p",kind:"pagespeed",device:"MOBILE"};
 const req=(b,auth=true)=>new Request("https://preview.example/api/v2/organic/technical-evidence",{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify(b)});
 const run=async b=>(await onRequestPost({request:req(b),env})).json();
 assert.equal((await run(input)).meta.provider_requests,0);assert.equal(calls,0);
 assert.equal((await run({...input,allow_google_request:true})).data.performance_score,75);assert.equal(calls,1);
 assert.equal((await run(input)).meta.source,"cache");assert.equal(calls,1);
 assert.equal((await run({...input,page:"https://evil.com/p",allow_google_request:true})).error.code,"MANAGED_SITE_REQUIRED");
 assert.equal((await run({...input,kind:"inspection",allow_google_request:true})).error.code,"GSC_PROPERTY_MISMATCH");
 assert.equal((await onRequestPost({request:req(input,false),env})).status,401);
 assert.equal(calls,1);
});
