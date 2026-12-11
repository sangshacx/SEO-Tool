import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {getGscSiteMapping} from "../../../../src/v2/storage/gsc-search-analytics.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {readOpportunityValidation} from "../../../../src/v2/storage/opportunity-validation.js";
export async function onRequestPost({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{provider_requests:0,actual_cost_usd:0}},status);
 if(!env?.DB)return fail("BINDING_MISSING","D1 required.",503);
 let b;try{b=await readBoundedJson(request,{maxBytes:8192});}catch{return fail("INVALID_JSON","Valid JSON required.",400);}
 const domain=normalizeRegistrableDomain(b?.target),days=b?.days;
 if(!domain||![7,28,90].includes(days))return fail("INVALID_INPUT","Choose site and 7, 28 or 90 days.",400);
 try{
 const mapping=await getGscSiteMapping(env.DB,domain);
 if(!mapping)return fail("GSC_SITE_NOT_MAPPED","Map a Search Console property first.",409);
 return gscJson({ok:true,data:await readOpportunityValidation(env.DB,{siteId:mapping.site_profile_id,property:mapping.property,days}),meta:{provider_requests:0,actual_cost_usd:0,source:"d1"}});
 }catch{return fail("VALIDATION_UNAVAILABLE","Historical audit unavailable. Check stored GSC data and migrations.",503);}
}
