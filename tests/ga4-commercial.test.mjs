import test from "node:test";
import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile,memoryCache} from "./dashboard-test-helpers.mjs";
import {parseGa4SiteConfig,getGa4ServiceToken,buildGa4Report,normalizeGa4Report} from "../src/v2/providers/ga4-commercial.js";
import {onRequestPost} from "../functions/api/v2/organic/ga4-commercial.js";
const cfg=JSON.stringify({"example.com":{property_id:"12345",key_event:"generate_lead",single_site_property:true}});
const opts={view:"landing_page",days:28,keyEvent:"generate_lead",path:"/p/"};
const response={dimensionHeaders:[{name:"landingPage"}],metricHeaders:["sessions","engagedSessions","engagementRate","sessionKeyEventRate:generate_lead"].map(name=>({name})),rows:[{dimensionValues:[{value:"/p/"}],metricValues:["200","150","0.75","0.04"].map(value=>({value}))}],rowCount:1,metadata:{timeZone:"Asia/Singapore"}};
test("Report uses session organic search filter and specific registered event rate",()=>{
 assert.equal(parseGa4SiteConfig(cfg,"example.com").key_event,"generate_lead");
 const r=buildGa4Report(opts);assert.deepEqual(r.dateRanges,[{startDate:"30daysAgo",endDate:"3daysAgo"}]);
 assert.equal(r.dimensionFilter.andGroup.expressions[0].filter.stringFilter.value,"Organic Search");
 assert.equal(r.dimensionFilter.andGroup.expressions[1].filter.fieldName,"landingPage");
 assert.equal(r.metrics[3].name,"sessionKeyEventRate:generate_lead");
 assert.throws(()=>parseGa4SiteConfig(JSON.stringify({"example.com":{property_id:"123",key_event:"lead",single_site_property:true},"other.com":{property_id:"123"}}),"example.com"),/SHARED/);
 assert.throws(()=>buildGa4Report({...opts,path:"/p?email=a"}));
});
test("Missing data, sampled and thresholded reports are not treated as zero or reliable",()=>{
 const d=normalizeGa4Report(response,opts);
 assert.equal(d.rows[0].key_event_session_rate,.04);
 assert.equal(d.rows[0].review,"review_observed_rate");
 const x=normalizeGa4Report({...response,rowCount:101,metadata:{subjectToThresholding:true}},opts);
 assert.equal(x.quality.truncated,true);assert.equal(x.quality.thresholded,true);assert.equal(x.rows[0].review,"insufficient_or_limited_evidence");
 const y=normalizeGa4Report({...response,rows:[{...response.rows[0],metricValues:[{value:"10"},{value:"5"},{value:"0.5"},{value:""}]}]},opts);
 assert.equal(y.rows[0].key_event_session_rate,null);
});
test("Service account JWT uses read-only scope and only fixed Google token endpoint",async()=>{
 const key=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const raw=new Uint8Array(await crypto.subtle.exportKey("pkcs8",key.privateKey));
 const pem="-----BEGIN PRIVATE KEY-----\n"+btoa(String.fromCharCode(...raw))+"\n-----END PRIVATE KEY-----";
 const token=await getGa4ServiceToken(JSON.stringify({type:"service_account",client_email:"test@test.iam.gserviceaccount.com",private_key:pem}),{fetcher:async(u,o)=>{
   assert.equal(u,"https://oauth2.googleapis.com/token");const jwt=o.body.get("assertion").split(".");
   assert.equal(JSON.parse(Buffer.from(jwt[1],"base64url")).scope,"https://www.googleapis.com/auth/analytics.readonly");
   assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key.publicKey,Buffer.from(jwt[2],"base64url"),new TextEncoder().encode(jwt.slice(0,2).join("."))));
   return new Response('{"access_token":"test"}');
 }});
 assert.equal(token,"test");
});
test("API defaults to no provider calls, rejects arbitrary property and unauthorized sites",async ctx=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error("unexpected");};ctx.after(()=>globalThis.fetch=old);
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 const env={DB:d1,CACHE:memoryCache(),GA4_SITE_CONFIG_JSON:cfg};
 const req=(body,auth=true)=>new Request("https://preview.example/api/v2/organic/ga4-commercial",{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify(body)});
 const input={target:"example.com",view:"landing_page",days:28};
 const run=async b=>(await onRequestPost({request:req(b),env})).json();
 assert.equal((await run(input)).meta.source,"cache_miss");
 assert.equal((await run({...input,target:"other.com"})).error.code,"MANAGED_SITE_REQUIRED");
 assert.equal((await run({...input,property_id:"999"})).error.code,"GA4_INVALID_INPUT");
 assert.equal((await onRequestPost({request:req(input,false),env})).status,401);
 assert.equal((await run({...input,allow_google_request:true})).error.code,"GA4_SERVICE_ACCOUNT_REQUIRED");
 assert.equal(calls,0);
});
