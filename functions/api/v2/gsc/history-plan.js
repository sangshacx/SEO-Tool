import {requireGscAccess,gscJson,gscMappedError} from "../../../../src/v2/gsc/http.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {getGscSiteMapping} from "../../../../src/v2/storage/gsc-search-analytics.js";
import {readSyncBudget} from "../../../../src/v2/storage/gsc-sync-guard.js";
import {planGscHistory} from "../../../../src/v2/storage/gsc-history-plan.js";
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{actual_cost_usd:0,provider_requests:0}},status);
 if(!env?.DB)return fail("GSC_DB_MISSING","D1 required.",503);
 const q=new URL(request.url).searchParams,domain=normalizeRegistrableDomain(q.get("site_domain")),days=Number(q.get("days")??90),rowLimit=Number(q.get("row_limit")??2500);
 if(!domain||![28,56,90].includes(days)||![1000,2500,5000].includes(rowLimit))return fail("INVALID_HISTORY_PLAN","Select a site and supported window/row cap.",400);
 try{
 const batchSize=Number(q.get("batch_size")??7);if(![7,14,21].includes(batchSize))return fail("INVALID_HISTORY_PLAN","Batch size must be 7, 14 or 21.",400);
 const mapping=await getGscSiteMapping(env.DB,domain);
 if(!mapping)return fail("GSC_SITE_NOT_MAPPED","Map Search Console property first.",409);
 let budget;try{budget=await readSyncBudget(env.DB,mapping.property);}catch{return fail("GSC_SYNC_GUARD_UNAVAILABLE","Apply migration 0027 to enable history sync budgets.",503);}
 const p=await planGscHistory(env.DB,{siteId:mapping.site_profile_id,property:mapping.property,days,includeJoint:q.get("joint")==="1",rowLimit,batchSize:Math.min(batchSize,budget.remaining)});
 return gscJson({ok:true,data:{site_domain:domain,property:mapping.property,...p,budget,batch_size:batchSize},meta:{actual_cost_usd:0,provider_requests:0}});
 }catch(error){return gscMappedError(error,"GSC_HISTORY_PLAN_FAILED");}
}
