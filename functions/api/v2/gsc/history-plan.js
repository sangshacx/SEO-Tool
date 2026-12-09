import {requireGscAccess,gscJson,gscMappedError} from "../../../../src/v2/gsc/http.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {getGscSiteMapping} from "../../../../src/v2/storage/gsc-search-analytics.js";
import {planGscHistory} from "../../../../src/v2/storage/gsc-history-plan.js";
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{actual_cost_usd:0,provider_requests:0}},status);
 if(!env?.DB)return fail("GSC_DB_MISSING","D1 required.",503);
 const q=new URL(request.url).searchParams,domain=normalizeRegistrableDomain(q.get("site_domain")),days=Number(q.get("days")??90),rowLimit=Number(q.get("row_limit")??2500);
 if(!domain||![28,56,90].includes(days)||![1000,2500,5000].includes(rowLimit))return fail("INVALID_HISTORY_PLAN","Select a site and supported window/row cap.",400);
 try{
 const mapping=await getGscSiteMapping(env.DB,domain);
 if(!mapping)return fail("GSC_SITE_NOT_MAPPED","Map Search Console property first.",409);
 return gscJson({ok:true,data:{site_domain:domain,property:mapping.property,...await planGscHistory(env.DB,{siteId:mapping.site_profile_id,property:mapping.property,days,includeJoint:q.get("joint")==="1",rowLimit})},meta:{actual_cost_usd:0,provider_requests:0}});
 }catch(error){return gscMappedError(error,"GSC_HISTORY_PLAN_FAILED");}
}
