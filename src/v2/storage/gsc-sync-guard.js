// Application-local safety budget, NOT Google's actual quota.
// All standard Search Analytics sync requests using this module share one D1 lease.
export const SYNC_LIMITS=Object.freeze({global_daily:120,property_daily:60,request_max:28,lease_ms:900000});
const error=(code,message,httpStatus)=>Object.assign(new Error(message),{code,httpStatus});
const changes=r=>Number(r?.meta?.changes??0);
const dayOf=now=>new Date(now).toISOString().slice(0,10);
const scope="search_analytics_sync";
export async function acquireSyncLease(db,{now=Date.now(),owner=crypto.randomUUID()}={}){
 const r=await db.prepare(`INSERT INTO gsc_sync_leases(scope,owner,expires_at) VALUES(?,?,?)
 ON CONFLICT(scope) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at WHERE gsc_sync_leases.expires_at<=?`).bind(scope,owner,now+SYNC_LIMITS.lease_ms,now).run();
 if(changes(r)!==1)throw error("GSC_SYNC_BUSY","Another sync is running in this environment. Retry after it finishes.",409);
 return owner;
}
export async function renewSyncLease(db,owner,now=Date.now()){
 const r=await db.prepare("UPDATE gsc_sync_leases SET expires_at=? WHERE scope=? AND owner=? AND expires_at>?").bind(now+SYNC_LIMITS.lease_ms,scope,owner,now).run();
 if(changes(r)!==1)throw error("GSC_SYNC_LEASE_LOST","Sync lease expired or changed. Reload progress before retrying.",409);
}
export async function releaseSyncLease(db,owner){
 await db.prepare("DELETE FROM gsc_sync_leases WHERE scope=? AND owner=?").bind(scope,owner).run();
}
export async function readSyncBudget(db,property,now=Date.now()){
 const day=dayOf(now);
 const r=await db.prepare("SELECT COUNT(*) AS global_used,COALESCE(SUM(CASE WHEN property=? THEN 1 ELSE 0 END),0) AS property_used FROM gsc_sync_request_attempts WHERE utc_day=?").bind(property,day).first();
 const lock=await db.prepare("SELECT expires_at FROM gsc_sync_leases WHERE scope=? AND expires_at>?").bind(scope,now).first();
 const globalUsed=Number(r?.global_used??0),propertyUsed=Number(r?.property_used??0);
 return {utc_day:day,global_limit:SYNC_LIMITS.global_daily,property_limit:SYNC_LIMITS.property_daily,global_used:globalUsed,property_used:propertyUsed,remaining:Math.max(0,Math.min(SYNC_LIMITS.global_daily-globalUsed,SYNC_LIMITS.property_daily-propertyUsed)),busy:Boolean(lock),reset_at:new Date(Date.parse(day+"T00:00:00Z")+86400000).toISOString()};
}
export async function reserveSyncAttempt(db,{owner,property,now=Date.now()}){
 const day=dayOf(now);
 // Single SQL write atomically checks the shared lease and both daily limits.
 const r=await db.prepare(`INSERT INTO gsc_sync_request_attempts(utc_day,property,owner,created_at)
 SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM gsc_sync_leases WHERE scope=? AND owner=? AND expires_at>?)
 AND (SELECT COUNT(*) FROM gsc_sync_request_attempts WHERE utc_day=?)<?
 AND (SELECT COUNT(*) FROM gsc_sync_request_attempts WHERE utc_day=? AND property=?)<?`).bind(day,property,owner,new Date(now).toISOString(),scope,owner,now,day,SYNC_LIMITS.global_daily,day,property,SYNC_LIMITS.property_daily).run();
 if(changes(r)!==1){
   const active=await db.prepare("SELECT owner FROM gsc_sync_leases WHERE scope=? AND owner=? AND expires_at>?").bind(scope,owner,now).first();
   if(!active)throw error("GSC_SYNC_LEASE_LOST","Sync lease lost. Reload progress.",409);
   throw error("GSC_LOCAL_BUDGET_EXHAUSTED","Daily application query budget exhausted; resets at 00:00 UTC.",429);
 }
}
