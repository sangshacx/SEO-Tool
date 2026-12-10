import test from "node:test";import assert from "node:assert/strict";
import {publicUrl,assessAnchors,readPublicHtml} from "../src/v2/intelligence/backlink-public-evidence.js";
import {dashboardDatabase,seedProfile,memoryCache} from "./dashboard-test-helpers.mjs";
import {onRequestPost} from "../functions/api/v2/backlinks/public-evidence.js";
test("Discovery uses actual same-host anchors and never guesses entry URLs or cost",()=>{
 const r=assessAnchors({pageUrl:"https://directory.com/",domain:"directory.com",anchors:[{href:"/write-for-us",text:"Write for us"},{href:"https://other.com/register",text:"Register"},{href:"javascript:alert(1)",text:"Contact"},{href:"/contact",text:"Contact us"},{href:"/news",text:"News"}]});
 assert.equal(r.status,"entry_candidates");assert.deepEqual(r.rows.map(x=>x.url),["https://directory.com/write-for-us","https://directory.com/contact"]);assert.ok(r.rows.every(x=>!Object.hasOwn(x,"cost")));
 assert.equal(publicUrl("https://directory.com.evil.com/","directory.com"),null);assert.equal(publicUrl("https://user@directory.com/","directory.com"),null);assert.equal(publicUrl("https://127.0.0.1/","127.0.0.1"),null);
});
test("Exact backlink URL and rel attributes; absence does not imply lost",()=>{
 const args={pageUrl:"https://directory.com/post",domain:"directory.com",targetUrl:"https://own.com/product",anchors:[{href:"https://own.com/product#details",text:"TPO",rel:"NOFOLLOW sponsored"},{href:"https://own.com/product2",text:"Other"}]};
 const r=assessAnchors(args);assert.equal(r.rows.length,1);assert.equal(r.status,"static_anchor_observed");assert.equal(r.rows[0].nofollow,true);assert.equal(r.rows[0].sponsored,true);assert.equal(assessAnchors({...args,anchors:[]}).status,"not_observed_in_static_html");
});
test("Public GET does not follow redirects and refuses non HTML and oversized responses",async()=>{
 let calls=0;const result=await readPublicHtml("https://directory.com/",async(u,o)=>{calls++;assert.equal(o.redirect,"manual");return new Response("",{status:302,headers:{location:"http://127.0.0.1/"}});});
 assert.equal(calls,1);assert.equal(result.reason,"redirect_not_followed");
 assert.equal((await readPublicHtml("https://directory.com/",async()=>new Response("x",{headers:{"content-type":"application/pdf"}}))).reason,"not_html");
 assert.equal((await readPublicHtml("https://directory.com/",async()=>new Response("x",{headers:{"content-type":"text/html","content-length":"999999"}}))).reason,"size_limit");
});
test("Endpoint requires managed saved prospect and explicit live request, reuses cache",async()=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"own.com"});await d1.prepare("INSERT INTO backlink_opportunities(own_domain,referring_domain) VALUES(?,?)").bind("own.com","directory.com").run();
 const env={DB:d1,CACHE:memoryCache()};let calls=0;
 const data={testPreview:true,fetchImpl:async()=>{calls++;return new Response("<a href='/register'>Register</a>",{headers:{"content-type":"text/html"}});},parseImpl:async()=>({anchors:[{href:"/register",text:"Register"}],baseHref:null})};
 const run=async(allow,auth=true,mode="discover")=>onRequestPost({request:new Request("https://preview.example/api/v2/backlinks/public-evidence",{method:"POST",headers:{"content-type":"application/json",...(auth?{"cf-access-jwt-assertion":"test"}:{})},body:JSON.stringify({own_domain:"own.com",referring_domain:"directory.com",mode,allow_public_fetch:allow})}),env,data});
 assert.equal((await (await run(false)).json()).data.status,"no_cache");assert.equal(calls,0);
 assert.equal((await (await run(true)).json()).data.status,"entry_candidates");assert.equal(calls,1);
 assert.equal((await (await run(true)).json()).meta.cached,true);assert.equal(calls,1);
 assert.equal((await run(true,false)).status,401);assert.equal((await run(true,true,"verify")).status,400);
});
