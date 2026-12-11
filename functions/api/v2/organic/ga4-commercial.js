import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {parseGa4SiteConfig,getGa4ServiceToken,buildGa4Report,normalizeGa4Report,queryGa4Report} from "../../../../src/v2/providers/ga4-commercial.js";
const TTL=86400;
const fail=(code,message,status=400,requests=0)=>gscJson({ok:false,error:{code,message},meta:{provider_requests:requests,paid_seo_provider_requests:0}},status);
export async function onRequestPost({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 if(!env?.DB||!env?.CACHE)return fail("BINDINGS_MISSING","D1 and cache bindings required.",503);
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415);
 let b;try{b=await readBoundedJson(request,{maxBytes:8192});}catch{return fail("INVALID_JSON","Valid JSON up to 8 KB required.");}
 const domain=normalizeRegistrableDomain(b?.target);
 if(!domain||!["landing_page","country"].includes(b?.view)||![28,90].includes(b?.days))return fail("GA4_INVALID_INPUT","Select managed site, report view and 28 or 90 days.");
 if(Object.keys(b).some(k=>!["target","view","days","path","allow_google_request"].includes(k)))return fail("GA4_INVALID_INPUT","Report property and event are configured server-side.");
 let requests=0;
 try{
 const site=await env.DB.prepare("SELECT domain FROM site_profiles WHERE domain=? LIMIT 1").bind(domain).first();
 if(!site)return fail("MANAGED_SITE_REQUIRED","Select a saved site.",409);
 const cfg=parseGa4SiteConfig(env.GA4_SITE_CONFIG_JSON,domain);
 if(!cfg)return gscJson({ok:true,data:{available:false,note:"GA4 not mapped. Configure property ID and verified inquiry key event for this site."},meta:{source:"not_configured",provider_requests:0,paid_seo_provider_requests:0}});
 const opts={view:b.view,days:b.days,keyEvent:cfg.key_event,path:b.path??null};
 const report=buildGa4Report(opts);
 const identity=JSON.stringify([domain,cfg.property_id,cfg.key_event,b.view,b.days,opts.path]);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity)))).map(x=>x.toString(16).padStart(2,"0")).join("");
 const key="ga4-commercial:v1:"+digest;
 const cached=await env.CACHE.get(key,"json");
 const age=Date.now()-Date.parse(cached?.checked_at);
 if(cached?.identity===identity&&age>=0&&age<TTL*1000)return gscJson({ok:true,data:cached.data,meta:{source:"cache",checked_at:cached.checked_at,provider_requests:0,paid_seo_provider_requests:0}});
 if(b.allow_google_request!==true)return gscJson({ok:true,data:{available:false,key_event:cfg.key_event,note:"No fresh cache. Run one GA4 report explicitly."},meta:{source:"cache_miss",provider_requests:0,paid_seo_provider_requests:0}});
 const token=await getGa4ServiceToken(env.GA4_SERVICE_ACCOUNT_JSON);
 requests=1;
 const payload=await queryGa4Report({propertyId:cfg.property_id,accessToken:token,report});
 const data=normalizeGa4Report(payload,opts),checked_at=new Date().toISOString();
 try{await env.CACHE.put(key,JSON.stringify({identity,data,checked_at}),{expirationTtl:TTL});}catch{}
 return gscJson({ok:true,data,meta:{source:"google",checked_at,provider_requests:requests,paid_seo_provider_requests:0}});
 }catch(error){return fail(error?.code??"GA4_REPORT_FAILED","GA4 unavailable. Verify mapping, service account Viewer access, API, key event registration and quota.",[400,403,409,429,503].includes(error?.httpStatus)?error.httpStatus:502,requests);}
}
