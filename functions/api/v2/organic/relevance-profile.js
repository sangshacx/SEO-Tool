import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {normalizeRelevanceProfile} from "../../../../src/v2/intelligence/site-relevance.js";
import {readSiteRelevance,saveSiteRelevance} from "../../../../src/v2/storage/site-relevance-profile.js";
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{provider_requests:0,actual_cost_usd:0}},status);
async function handle(request,env,write){
 const denied=requireGscAccess(request);if(denied)return denied;
 if(!env?.DB)return fail("DB_MISSING","D1 required.",503);
 let body={};
 if(write){if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415);try{body=await readBoundedJson(request,{maxBytes:32768});if(!body||Object.keys(body).some(k=>!["target","profile","expected_revision"].includes(k)))throw Error();}catch{return fail("INVALID_JSON","Invalid profile request.",400);}}
 const domain=normalizeRegistrableDomain(write?body.target:new URL(request.url).searchParams.get("target"));
 if(!domain)return fail("INVALID_SITE","Select a managed site.",400);
 let clean;
 if(write){try{if(!body.profile||!Number.isSafeInteger(body.expected_revision)||body.expected_revision<0)throw Error();clean=normalizeRelevanceProfile(body.profile);}catch{return fail("INVALID_RELEVANCE_PROFILE","Invalid profile or revision.",400);}}
 try{
 const site=await env.DB.prepare("SELECT id FROM site_profiles WHERE domain=?").bind(domain).first();
 if(!site)return fail("MANAGED_SITE_REQUIRED","Select a saved site.",409);
 const data=write?await saveSiteRelevance(env.DB,{siteId:site.id,profile:clean,expectedRevision:body.expected_revision}):await readSiteRelevance(env.DB,site.id);
 return gscJson({ok:true,data:{target:domain,...data},meta:{provider_requests:0,actual_cost_usd:0}});
 }catch(e){return e?.httpStatus===409?fail("RELEVANCE_REVISION_CONFLICT","Another session changed this profile; reload before saving.",409):fail("RELEVANCE_STORAGE_UNAVAILABLE","Profile storage unavailable. Apply migration 0026.",503);}
}
export const onRequestGet=({request,env})=>handle(request,env,false);
export const onRequestPost=({request,env})=>handle(request,env,true);
