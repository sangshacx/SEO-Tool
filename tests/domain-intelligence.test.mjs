import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { describeAddressEvidence } from "../public/domain-intelligence-evidence.js";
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

test("resolver errors and truncated results use the alternate DNS source", async () => {
 const domains = await lookupDomain("example.com", { now, fetcher: async (url) => {
   const u = new URL(url);
   if (u.hostname === "dns.google") {
     return Response.json(u.searchParams.get("type") === "AAAA" ? { Status: 0, TC: true } : { Status: 2 });
   }
   if (u.hostname === "cloudflare-dns.com") return Response.json({ Status: 3 });
   return new Response(null, {status:503});
 } });
 assert.equal(domains.dns.ok, true);
 assert.ok(domains.dns.data.items.every((item) => item.source === "Cloudflare DNS" && item.status === "DNS 3"));
});

test("address evidence distinguishes no records, NXDOMAIN, partial and failure", () => {
 const dns = (a, aaaa) => ({ ok: true, data: { items: [
   { type: "A", status: a, records: [] }, { type: "AAAA", status: aaaa, records: [] },
 ] } });
 assert.equal(describeAddressEvidence(dns("ok","ok")).status, "no_address_records");
 assert.equal(describeAddressEvidence(dns("DNS 3","DNS 3")).status, "nxdomain");
 assert.equal(describeAddressEvidence(dns("ok","error")).status, "inconclusive");
 assert.equal(describeAddressEvidence(dns("error","error")).status, "lookup_failed");
 const partial=dns("ok","error");
 partial.data.items[0].records.push({ data: "192.0.2.1" });
 assert.equal(describeAddressEvidence(partial).status, "partial_addresses");
 assert.match(describeAddressEvidence(partial).label,/192\.0\.2\.1/);
});
