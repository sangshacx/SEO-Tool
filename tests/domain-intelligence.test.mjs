import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const code=await readFile(new URL("../functions/api/domain-intelligence.js",import.meta.url),"utf8");
const {normalizeDomain,summarizeRdap,lookupDomain}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const now=Date.parse("2026-12-08T08:33:00Z");
const fixture={objectClassName:"domain",ldhName:"SLEWINGDRIVES.COM",events:[{eventAction:"registration",eventDate:"2021-02-01T06:06:16Z"},{eventAction:"expiration",eventDate:"2027-02-01T06:06:16Z"}]};
test("normalize URLs; reject IP addresses and credentials",()=>{
 assert.equal(normalizeDomain("https://www.slewingdrives.com/path"),"slewingdrives.com");
 assert.throws(()=>normalizeDomain("127.0.0.1"));
 assert.throws(()=>normalizeDomain("https://user:pass@example.com"));
});
test("dates from known registration fixture; missing values stay null",()=>{
 const d=summarizeRdap(fixture,now);
 assert.equal(d.ageDays,2136);assert.equal(d.expiresInDays,54);
 assert.equal(summarizeRdap({},now).ageDays,null);
 assert.equal(summarizeRdap({events:[{eventAction:"registration",eventDate:"invalid"}]},now).ageDays,null);
});
test("independent public sources and partial failure",async()=>{
 const seen=[];
 const fetcher=async(url)=>{
   seen.push(url);
   if(url.includes("data.iana.org"))return Response.json({services:[[["com"],["https://rdap.verisign.com/com/v1/"]]]});
   if(url.startsWith("https://rdap.verisign.com/"))return Response.json(fixture);
   if(url.startsWith("https://dns.google/"))return Response.json({Status:0,Answer:[{name:"slewingdrives.com.",type:1,data:"192.0.2.1",TTL:60}]});
   if(url.startsWith("https://archive.org/"))return new Response(null,{status:503});
   throw Error("Unexpected destination");
 };
 const d=await lookupDomain("slewingdrives.com",{fetcher,now});
 assert.equal(d.rdap.data.registration,fixture.events[0].eventDate);
 assert.equal(d.dns.data.items.find(x=>x.type==="A").records[0].data,"192.0.2.1");
 assert.equal(d.archive.ok,false);
 assert.ok(seen.every(u=>u.startsWith("https://")));
});
