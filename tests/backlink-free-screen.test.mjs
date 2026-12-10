import test from "node:test";import assert from "node:assert/strict";
import {screenFreeProspect} from "../src/v2/intelligence/backlink-free-screen.js";
import {normalizeResearch,emptyResearch} from "../src/v2/intelligence/backlink-prospect-research.js";
import {feeEvidence} from "../src/v2/intelligence/backlink-fee-evidence.js";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {onRequestGet} from "../functions/api/v2/backlinks/free-screen.js";
const now=new Date("2026-12-09"),p={quality_score:80,relevance_score:85,outreach_risk_types:[],outreach_recommendation:"possible"};
const r={cost:"free",fee_scope:"basic_listing",website_link_terms:"permitted_in_free_tier",eligibility:"eligible",terms_checked_date:"2026-12-08",evidence_url:"https://directory.com/terms",evidence_note:"Reviewed free listing and qualification",terms_quote:"Free listing includes website URL"};
test("Free shortlist separates registration, eligibility, stale terms and quality",()=>{
 assert.equal(screenFreeProspect(p,r,now).state,"prioritize_manual_review");
 assert.equal(screenFreeProspect(p,{...r,eligibility:"unknown"},now).state,"free_listing_clue");
 assert.equal(screenFreeProspect(p,{...r,website_link_terms:"paid_only"},now).state,"paid_or_membership");
 assert.equal(screenFreeProspect(p,{...r,fee_scope:"registration_only"},now).state,"registration_only");
 assert.equal(screenFreeProspect(p,{...r,terms_checked_date:"2026-01-01"},now).state,"needs_research");
 assert.equal(screenFreeProspect({...p,quality_score:null},r,now).state,"free_terms_reviewed");
 assert.equal(screenFreeProspect({...p,outreach_risk_types:["possible_site_network"]},r,now).state,"free_terms_reviewed");
 assert.throws(()=>normalizeResearch({...emptyResearch(),eligibility:"eligible"},{source:"directory.com",own:"own.com",now}));
 assert.equal(normalizeResearch({...emptyResearch(),...r},{source:"directory.com",own:"own.com",now}).eligibility,"eligible");
});
test("Real-world phrase variants do not imply free backlink",()=>{
 const e=feeEvidence(["Listing is free once your company is approved.","Add your website, phone number, and company logo to your profile.","Contact us for pricing","Premium membership"]);
 assert.equal(e.rows.length,4);assert.equal(e.cost,"unknown");assert.ok(e.rows[0].kinds.includes("free_profile_claim"));assert.ok(e.rows[1].kinds.includes("website_field_clue"));
});
test("Free shortlist reads only saved managed domain records",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"own.com"});await seedProfile(d1,{domain:"other.com"});
 for(const domain of ["own.com","other.com"])await d1.prepare("INSERT INTO backlink_opportunities(own_domain,referring_domain) VALUES(?,?)").bind(domain,domain==="own.com"?"directory.com":"other-directory.com").run();
 const h={"cf-access-jwt-assertion":"test"},url="https://preview.example/api/v2/backlinks/free-screen?own_domain=own.com";
 const x=await onRequestGet({request:new Request(url,{headers:h}),env:{DB:d1}});assert.equal(x.status,200);const result=await x.json();assert.equal(result.data.total,1);assert.equal(result.data.rows[0].referring_domain,"directory.com");assert.equal(result.data.rows[0].state,"needs_research");assert.equal(result.meta.provider_requests,0);
 assert.equal((await onRequestGet({request:new Request(url),env:{DB:d1}})).status,401);
});
