import test from "node:test";import assert from "node:assert/strict";
import {buildMapping,exactPage,compareMapping} from "../src/v2/content/page-mapping.js";
import {onRequestPost} from "../functions/api/v2/content/page-mapping.js";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
const now=new Date("2026-12-09T12:00:00Z"),urls=Array.from({length:10},(_,i)=>"https://rival.com/P"+i);
const snap=u=>({fetched_at:"2026-12-08T12:00:00Z",checked_at:"2026-12-08T11:55:00Z",items:u.map((url,i)=>({url,position:i+1}))});
test("High exact overlap with matching intent suggests same page; missing evidence never suggests split",()=>{const rows=[{keyword:"a",intent:"commercial",target_url:"https://own.com/A"},{keyword:"b",intent:"commercial",target_url:"https://own.com/B"},{keyword:"c",intent:"commercial"}];const r=buildMapping({domain:"own.com",rows,snapshots:[snap(urls),snap(urls.slice(0,6).concat(["https://x.com/a","https://x.com/b","https://x.com/c","https://x.com/d"])),null],now});assert.equal(r.pairs[0].decision,"same_page_candidate");assert.equal(r.pairs[0].overlap_pct,60);assert.equal(r.pairs[0].assignment_conflict,true);assert.equal(r.pairs[1].decision,"evidence_missing");assert.equal(r.coverage.available,2);assert.notEqual(exactPage("https://own.com/A"),exactPage("https://own.com/a"));assert.notEqual(exactPage("https://own.com/a?x=1"),exactPage("https://own.com/a"));});
test("Mapping endpoint is protected, scoped, cache only, and does not claim missing evidence",async()=>{const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"own.com"});const url="https://preview.example/api/v2/content/page-mapping",body={domain:"own.com",location_code:2840,language_code:"en",keywords:[{keyword:"dog harness",intent:"commercial"},{keyword:"dog collar",intent:"commercial"}]},request=(b,auth=true)=>new Request(url,{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify(b)});const r=await onRequestPost({request:request(body),env:{DB:d1}}),p=await r.json();assert.equal(r.status,200,JSON.stringify(p));assert.equal(p.data.coverage.missing,2);assert.equal(p.meta.provider_requests,0);assert.equal(p.data.pairs[0].decision,"evidence_missing");assert.equal((await onRequestPost({request:request(body,false),env:{DB:d1}})).status,401);assert.equal((await onRequestPost({request:request({...body,keywords:[{keyword:"a",target_url:"https://other.com/a"}]}),env:{DB:d1}})).status,400);});

test("fresh cache writes do not make missing or distant provider observation dates comparable", () => {
  const rows = ["a", "b", "c", "d"].map(keyword => ({ keyword, intent: "commercial" }));
  const data = buildMapping({ domain: "own.com", rows, now, snapshots: [
    snap(urls),
    { ...snap(urls), checked_at: "2026-12-08 11:55:00" },
    { ...snap(urls), checked_at: "2026-12-04T11:55:00Z" },
    { ...snap(urls), checked_at: "2026-11-30T11:55:00Z" },
  ] });
  assert.equal(data.items[0].observed_at, "2026-12-08T11:55:00.000Z");
  assert.equal(data.items[1].observed_at, null);
  assert.equal(data.items[3].status, "stale");
  assert.equal(data.items[3].reason, "observation_stale");
  assert.equal(data.pairs[0].decision, "manual_review");
  assert.equal(data.pairs[0].reason, "observation_time_unknown");
  assert.equal(data.pairs[1].decision, "manual_review");
  assert.equal(data.pairs[1].reason, "observations_too_far_apart");
  assert.equal(data.pairs[2].decision, "evidence_missing");
});
