import test from "node:test";import assert from "node:assert/strict";
import {gscCountryForLocation,matchedCountryEvidence} from "../src/v2/intelligence/country-evidence.js";
test("Country evidence must match current market keyword and URL, full fresh coverage and all devices",()=>{
 assert.equal(gscCountryForLocation(2380),"ITA");assert.equal(gscCountryForLocation(2840),"USA");assert.equal(gscCountryForLocation(99999),null);
 const now=new Date("2026-12-09T00:00:00Z"),country="ITA",page="https://example.com/it/p/";
 const row={query:"tpo",page,clicks:0,impressions:120,position:5,ctr:0};
 const d={scope:{country,device:null},coverage:{current_days:28},window:{end:"2026-12-06"},rows:[row,{...row,query:"other"},{...row,page:"https://example.com/hr/p/"}]};
 const args={country,diagnostic:d,keywordRows:[{keyword:"TPO",ranking_url:page}],now};
 assert.equal(matchedCountryEvidence(args).matched_rows,1);
 assert.equal(matchedCountryEvidence({...args,diagnostic:{...d,coverage:{current_days:27}}}).available,false);
 assert.equal(matchedCountryEvidence({...args,diagnostic:{...d,scope:{country:"USA",device:null}}}).available,false);
 assert.equal(matchedCountryEvidence({...args,diagnostic:{...d,scope:{country,device:"MOBILE"}}}).available,false);
 assert.equal(matchedCountryEvidence({...args,diagnostic:{...d,window:{end:"2026-11-01"}}}).available,false);
});
