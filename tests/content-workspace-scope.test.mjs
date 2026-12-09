import test from "node:test";import assert from "node:assert/strict";
import {contentScope,readScopedPlan,writeScopedPlan} from "../public/v2-content-scope.js";
import {generateContentBrief} from "../src/v2/content/content-brief.js";
test("Content workspace isolates domain, country and language and never assigns legacy records",()=>{
 const values=new Map([["seo-pro-v2-content-plan",'[{"keyword":"legacy"}]']]),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 const a=contentScope({domain:"own.com",location_code:2840,language_code:"en"}),b=contentScope({domain:"own.com",location_code:2380,language_code:"it"}),c=contentScope({domain:"other.com",location_code:2840,language_code:"en"});
 assert.equal(readScopedPlan(storage,a).items.length,0);writeScopedPlan(storage,a,[{keyword:"gearbox"}],null);assert.equal(readScopedPlan(storage,a).items[0].keyword,"gearbox");assert.equal(readScopedPlan(storage,b).items.length,0);assert.equal(readScopedPlan(storage,c).items.length,0);assert.equal(contentScope({domain:"own.com"}),null);assert.ok(values.has("seo-pro-v2-content-plan"));
});
test("General content brief does not inject waterproofing industry and marks evidence unverified",()=>{
 const g=generateContentBrief({keyword:"dog harness",intent:"informational",target_language:"it"});assert.equal(g.evidence_status,"unverified");assert.equal(g.target_language,"it");assert.equal(g.draft_language,"en");assert.doesNotMatch(JSON.stringify(g),/waterproofing/i);assert.ok(g.evidence_checklist.length>=5);
 const w=generateContentBrief({keyword:"SBS membrane",intent:"transactional",industry_profile:"waterproofing"});assert.match(w.meta_description,/waterproofing/);
});
