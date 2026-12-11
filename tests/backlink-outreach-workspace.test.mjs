import test from "node:test";import assert from "node:assert/strict";
import {contactEvidence} from "../src/v2/intelligence/backlink-contact-evidence.js";
import {buildOutreachDraft} from "../public/v2-backlink-outreach-draft.js";
import {onRequestGet,onRequestPost} from "../functions/api/v2/backlinks/outreach-events.js";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
test("Published role mailboxes only; no inferred or personal emails",()=>{
 const r=contactEvidence({pageUrl:"https://directory.com/contact",domain:"directory.com",anchors:[{href:"mailto:info@directory.com?subject=x"},{href:"mailto:alice@directory.com"},{href:"mailto:editor@other.com"},{href:"/register",text:"Register"}]});
 assert.equal(r.rows.length,2);assert.equal(r.rows[0].email,"info@directory.com");assert.equal(r.rows[1].url,"https://directory.com/register");
});
test("Draft requires actual own URL and specific supplied facts; no promises or send",()=>{
 const b={own:"own.com",source:"directory.com",channel:"directory",company:"Factory",resourceUrl:"https://own.com/product",value:"Product data for buyers",recipientNote:"your public roofing directory lists suppliers"};
 const d=buildOutreachDraft(b);assert.match(d.body,/qualifies for your supplier directory/);assert.match(d.body,/Product data for buyers/);assert.throws(()=>buildOutreachDraft({...b,resourceUrl:"https://own.com.evil.com/p"}));assert.throws(()=>buildOutreachDraft({...b,recipientNote:""}));
});
test("Manual events isolated by managed prospect, deduplicated, and stop-contact guard",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"own.com"});await d1.prepare("INSERT INTO backlink_opportunities(own_domain,referring_domain) VALUES(?,?)").bind("own.com","directory.com").run();
 const url="https://preview.example/api/v2/backlinks/outreach-events",headers={"cf-access-jwt-assertion":"test","content-type":"application/json"},env={DB:d1};
 const b={own_domain:"own.com",referring_domain:"directory.com",event_type:"contacted",channel:"email",event_date:"2026-12-01",evidence_note:"Manually sent inquiry",client_event_id:"00000000-0000-0000-0000-000000000001"};
 const post=x=>onRequestPost({request:new Request(url,{method:"POST",headers,body:JSON.stringify(x)}),env});
 assert.equal((await (await post(b)).json()).data.totals.contacted,1);assert.equal((await (await post(b)).json()).data.totals.contacted,1);
 assert.equal((await post({...b,own_domain:"other.com"})).status,404);
 assert.equal((await (await post({...b,event_type:"stop_contact",client_event_id:"00000000-0000-0000-0000-000000000002"})).json()).data.stop_contact,true);
 assert.equal((await post({...b,event_type:"follow_up",client_event_id:"00000000-0000-0000-0000-000000000003"})).status,409);
 assert.equal((await onRequestGet({request:new Request(url+"?own_domain=own.com&referring_domain=directory.com"),env})).status,401);
});
