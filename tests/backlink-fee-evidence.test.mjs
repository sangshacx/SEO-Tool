import test from "node:test";import assert from "node:assert/strict";
import {feeEvidence} from "../src/v2/intelligence/backlink-fee-evidence.js";
import {enrichBacklinkGapItem} from "../src/v2/intelligence/backlink-gap-opportunity.js";
import {assessBacklinkOutreach,combineOutreachAssessment} from "../src/v2/intelligence/backlink-outreach.js";
test("Fee quotes never classify registration or a free trial as free backlinks",()=>{
 const r=feeEvidence(["Create a free account","Basic listing is free. Free listing","Publication fee: USD 100 per article","Free trial for 30 days"]);
 assert.equal(r.cost,"unknown");assert.equal(r.rows.length,4);assert.ok(r.rows[0].kinds.includes("free_registration"));assert.ok(r.rows[2].kinds.includes("fee_claim"));
 assert.equal(feeEvidence(["Contact us"]).status,"no_fee_text_evidence");assert.equal(feeEvidence([]).cost,"unknown");
});
test("Missing spam and broken rate never becomes zero-risk high priority",()=>{
 const r=enrichBacklinkGapItem({domain:"source.com",competitors:[{domain:"competitor.com",rank:100,backlinks:10000,referring_pages:100,spam_score:null,broken_backlinks:null}]},{competitorCount:1});
 assert.equal(r.metrics.average_spam_score,null);assert.equal(r.metrics.broken_share_percent,null);assert.ok(r.opportunity.score<=59);
 const q=assessBacklinkOutreach(r);assert.ok(q.quality_score<=59);assert.ok(q.confidence<=40);assert.ok(q.reasons.some(x=>x.includes("未知")));assert.notEqual(combineOutreachAssessment(q,{score:100,confidence:90}).recommendation,"research_first");
});
