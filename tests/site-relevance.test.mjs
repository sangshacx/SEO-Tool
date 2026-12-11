import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeRelevanceProfile,classifyRelevance} from "../src/v2/intelligence/site-relevance.js";
test("Whole-token matching and explicit exclusion precedence",()=>{
 const p=normalizeRelevanceProfile({product_terms:["SBS","waterproof membrane"],buyer_terms:["supplier"],exclude_terms:["betonn.sbs"]});
 assert.equal(classifyRelevance("betonn.sbs supplier",p).status,"excluded");
 assert.equal(classifyRelevance("SBS supplier",p).status,"matched");
 assert.equal(classifyRelevance("asbsx",p).status,"unknown");
 assert.deepEqual(classifyRelevance("SBS supplier",p).buyer_matches,["supplier"]);
 assert.equal(classifyRelevance("unfamiliar query",p).status,"unknown");
});
test("Profiles isolated, bounded and Unicode aware",()=>{
 const a=normalizeRelevanceProfile({product_terms:["防水卷材"]});
 const b=normalizeRelevanceProfile({product_terms:["gearbox"]});
 assert.equal(classifyRelevance("采购防水卷材",a).status,"matched");
 assert.equal(classifyRelevance("采购防水卷材",b).status,"unknown");
 assert.throws(()=>normalizeRelevanceProfile({exclude_terms:"bad"}));
 assert.throws(()=>normalizeRelevanceProfile({product_terms:Array(81).fill("x")}));
 assert.throws(()=>normalizeRelevanceProfile({product_terms:["!!!"]}));
});
