import test from "node:test";import assert from "node:assert/strict";
import {dashboardDatabase,seedProfile} from "./dashboard-test-helpers.mjs";
import {acquireSyncLease,renewSyncLease,releaseSyncLease,readSyncBudget,reserveSyncAttempt,SYNC_LIMITS} from "../src/v2/storage/gsc-sync-guard.js";
import {onRequestPost} from "../functions/api/v2/gsc/sync.js";
import {saveGscMapping} from "../src/v2/storage/gsc-connections.js";
test("Atomic lease refuses parallel requests, expired owner cannot release new lease",async()=>{
 const {d1}=await dashboardDatabase();const now=Date.parse("2026-12-09T00:00:00Z");
 const a=await acquireSyncLease(d1,{now,owner:"a"});await assert.rejects(acquireSyncLease(d1,{now,owner:"b"}),/Another sync/);
 await renewSyncLease(d1,a,now+10);
 const later=now+SYNC_LIMITS.lease_ms+20;
 const b=await acquireSyncLease(d1,{now:later,owner:"b"});
 await releaseSyncLease(d1,a);await assert.rejects(renewSyncLease(d1,a,later),/expired/);
 await assert.rejects(acquireSyncLease(d1,{now:later,owner:"c"}),/Another sync/);
 await releaseSyncLease(d1,b);assert.equal((await readSyncBudget(d1,"p",later)).busy,false);
});
test("Budget counts attempts, isolates property cap and enforces global cap, resets UTC",async()=>{
 const {d1}=await dashboardDatabase();const now=Date.parse("2026-12-09T00:00:00Z");
 const owner=await acquireSyncLease(d1,{now});
 for(let i=0;i<90;i++)await reserveSyncAttempt(d1,{owner,property:"a",now});
 await assert.rejects(reserveSyncAttempt(d1,{owner,property:"a",now}),{code:"GSC_LOCAL_BUDGET_EXHAUSTED"});
 assert.equal((await readSyncBudget(d1,"b",now)).remaining,30);
 for(let i=0;i<30;i++)await reserveSyncAttempt(d1,{owner,property:"b",now});
 await assert.rejects(reserveSyncAttempt(d1,{owner,property:"c",now}),/budget exhausted/);
 const b=await readSyncBudget(d1,"a",now);assert.equal(b.property_used,90);assert.equal(b.global_used,120);assert.equal(b.remaining,0);
 assert.equal((await readSyncBudget(d1,"a",now+86400000)).remaining,90);
});
test("Sync endpoint rejects concurrent call before OAuth or Google",async ctx=>{
 const {d1}=await dashboardDatabase();await seedProfile(d1,{domain:"example.com"});
 await saveGscMapping(d1,{siteDomain:"example.com",property:"sc-domain:example.com",propertyType:"domain",permissionLevel:"siteOwner"});
 const owner=await acquireSyncLease(d1);let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error("unexpected");};ctx.after(()=>globalThis.fetch=old);
 const request=new Request("https://preview.example/api/v2/gsc/sync",{method:"POST",headers:{"content-type":"application/json","cf-access-jwt-assertion":"test"},body:JSON.stringify({site_domain:"example.com"})});
 const r=await onRequestPost({request,env:{DB:d1}});assert.equal(r.status,409);assert.equal((await r.json()).error.code,"GSC_SYNC_BUSY");assert.equal(calls,0);await releaseSyncLease(d1,owner);
});
