import {defaultGscSyncDate,GSC_DIMENSION_SETS} from "../gsc/sync-plan.js";
export const HISTORY_SETS=["query","page","query_page"];
const dateOffset=(value,delta)=>{const d=new Date(value+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);};
const safeJson=(x)=>{try{const v=JSON.parse(x);return Array.isArray(v)?v:null;}catch{return null;}};
export async function readGscPartitionHistory(db,{siteId,property,start,end}){
 const result=await db.prepare(`SELECT target_date,dimension_sets_json,truncated_sets_json,row_limit_per_set,status,error_code FROM gsc_sync_runs WHERE site_profile_id=? AND property=? AND target_date BETWEEN ? AND ? ORDER BY id DESC`).bind(siteId,property,start,end).all();
 const map=new Map();
 for(const r of result.results??[]){
   const sets=safeJson(r.dimension_sets_json),truncated=safeJson(r.truncated_sets_json);
   if(!sets)continue;
   for(const set of sets){
     if(!Object.hasOwn(GSC_DIMENSION_SETS,set))continue;
     const key=r.target_date+"|"+set;
     if(map.has(key))continue;
     map.set(key,{date:r.target_date,dimension_set:set,row_limit:Number(r.row_limit_per_set)||0,status:r.status==="success"&&truncated?(truncated.includes(set)?"capped":"synced"):"retry",error_code:r.error_code??null});
   }
 }
 return map;
}
export async function planGscHistory(db,{siteId,property,days=90,includeJoint=false,rowLimit=2500,now=new Date(),batchSize=7}){
 if(![28,56,90].includes(days)||![1000,2500,5000].includes(rowLimit)||!Number.isInteger(batchSize)||batchSize<0||batchSize>21)throw new Error("INVALID_HISTORY_PLAN");
 const end=defaultGscSyncDate(now),start=dateOffset(end,1-days);
 const sets=[...HISTORY_SETS,...(includeJoint?["query_page_country_device"]:[])];
 const records=await readGscPartitionHistory(db,{siteId,property,start,end});
 const counts={synced:0,capped:0,retry:0,missing:0,needs_higher_cap:0};
 const partitions=[],next=[];
 for(let i=0;i<days;i++){
   const date=dateOffset(end,-i);
   for(const dimension_set of sets){
     const r=records.get(date+"|"+dimension_set)??{date,dimension_set,status:"missing",row_limit:0,error_code:null};
     // An uncapped success does not need a deeper request. Never downgrade a previously deeper partition.
     const eligible=r.status==="missing"||r.status==="retry"&&r.row_limit<=rowLimit||r.status==="capped"&&r.row_limit<rowLimit;
     const state=r.status==="retry"&&r.row_limit>rowLimit?"needs_higher_cap":r.status;
     counts[state]++;partitions.push({...r,status:state,eligible});
     if(eligible)next.push({target_date:date,dimension_set,row_limit_per_set:rowLimit});
   }
 }
 // Prefer filling missing/retry partitions, then improving capped ones.
 const byKey=new Map(partitions.map(r=>[r.date+"|"+r.dimension_set,r]));
 next.sort((a,b)=>Number(byKey.get(a.target_date+"|"+a.dimension_set).status==="capped")-Number(byKey.get(b.target_date+"|"+b.dimension_set).status==="capped"));
 const fullySyncedDays=Array.from({length:days},(_,i)=>dateOffset(end,-i)).filter(d=>sets.every(set=>records.get(d+"|"+set)?.status==="synced")).length;
 return {start,end,days,dimension_sets:sets,row_limit_per_set:rowLimit,total:days*sets.length,counts,fully_synced_days:fullySyncedDays,remaining_eligible:next.length,next_batch:next.slice(0,batchSize),partitions,
 note:"Based on latest sync ledger for this property. Synced means successful without recorded row cap, not complete Google data; capped/failed partitions are not full coverage. Each batch requires a click, up to the selected 7/14/21 partitions subject to server daily budget, plus OAuth refreshes. No automatic retry or background sync."};
}
