import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {getGscAccessToken} from "../../../../src/v2/gsc/connection-service.js";
import {getGscSiteMapping} from "../../../../src/v2/storage/gsc-search-analytics.js";
import {normalizeRegistrableDomain} from "../../../../src/v2/storage/registrable-domain.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {queryTechnical} from "../../../../src/v2/providers/google-technical.js";
const TTL=86400;
const inspectionErrorMessages={
 GOOGLE_INSPECTION_INPUT_REJECTED:"Google rejected the inspection request. Verify the exact Search Console property and URL.",
 GOOGLE_INSPECTION_AUTH_REJECTED:"Google did not accept the authorization for URL Inspection. Check the connected account.",
 GOOGLE_INSPECTION_UPSTREAM_ERROR:"Google URL Inspection returned a server error.",
 GOOGLE_INSPECTION_TIMEOUT:"The request to Google URL Inspection timed out.",
 GOOGLE_INSPECTION_TRANSPORT_ERROR:"The app could not complete the connection to Google URL Inspection.",
};
const fail=(code,message,status=400,requests=0)=>gscJson({ok:false,error:{code,message},meta:{provider_requests:requests,paid_seo_provider_requests:0}},status);
export function propertyContains(property,page){
 if(typeof property!=="string")return false;
 if(property.startsWith("sc-domain:")){const h=property.slice(10).toLowerCase();return page.hostname===h||page.hostname.endsWith("."+h);}
 try{const p=new URL(property);return p.origin===page.origin&&page.href.startsWith(p.href);}catch{return false;}
}
export async function onRequestPost({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 if(!env?.DB||!env?.CACHE)return fail("BINDINGS_MISSING","D1 and cache bindings required.",503);
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415);
 let b;try{b=await readBoundedJson(request,{maxBytes:8192});}catch{return fail("INVALID_JSON","Valid JSON up to 8 KB required.");}
 const domain=normalizeRegistrableDomain(b?.target),kind=b?.kind;
 let page;try{page=new URL(b?.page);page.hash="";}catch{return fail("INVALID_PAGE","Valid HTTPS page required.");}
 if(!domain||page.protocol!=="https:"||page.username||page.password||page.port||page.href.length>2048||page.search||!["inspection","pagespeed","crux"].includes(kind))return fail("INVALID_INPUT","Use a managed public HTTPS URL without query parameters and a valid diagnostic.");
 const device=kind==="inspection"?null:b.device;
 if(kind!=="inspection"&&!["MOBILE","DESKTOP"].includes(device))return fail("INVALID_DEVICE","Choose MOBILE or DESKTOP.");
 let requests=0;
 try{
 const site=await env.DB.prepare("SELECT domain,include_subdomains FROM site_profiles WHERE domain=? LIMIT 1").bind(domain).first();
 const h=page.hostname;
 if(!site||!(h===domain||h==="www."+domain||(Number(site.include_subdomains)===1&&h.endsWith("."+domain))))return fail("MANAGED_SITE_REQUIRED","URL must belong to the selected site.",409);
 const mapping=kind==="inspection"?await getGscSiteMapping(env.DB,domain):null;
 if(kind==="inspection"&&(!mapping||!propertyContains(mapping.property,page)))return fail("GSC_PROPERTY_MISMATCH","Map the exact Search Console property before inspection.",409);
 const identity=JSON.stringify([domain,page.href,kind,device,mapping?.property??null]);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity)))).map(x=>x.toString(16).padStart(2,"0")).join("");
 const key="technical-evidence:v1:"+digest;
 const cached=await env.CACHE.get(key,"json");
 if(cached?.identity===identity&&Number.isFinite(Date.parse(cached.checked_at))&&Date.now()-Date.parse(cached.checked_at)>=0&&Date.now()-Date.parse(cached.checked_at)<TTL*1000)
   return gscJson({ok:true,data:cached.data,meta:{source:"cache",checked_at:cached.checked_at,provider_requests:0,paid_seo_provider_requests:0}});
 if(b.allow_google_request!==true)return gscJson({ok:true,data:{available:false,note:"No fresh cache. Explicitly run one Google diagnostic to collect evidence."},meta:{source:"cache_miss",provider_requests:0,paid_seo_provider_requests:0}});
 const apiKey=env.GOOGLE_PERFORMANCE_API_KEY;
 if(kind!=="inspection"&&!apiKey)return fail("GOOGLE_PERFORMANCE_API_KEY_MISSING","Configure server-side GOOGLE_PERFORMANCE_API_KEY and enable PageSpeed/CrUX APIs.",503);
 let token=null;if(kind==="inspection")token=await getGscAccessToken(env);
 requests=1;
 const data=await queryTechnical({kind,page:page.href,device,property:mapping?.property,accessToken:token?.accessToken,apiKey});
 const checked_at=new Date().toISOString();
 const result={...data,requested_page:page.href,device,property:mapping?.property??null};
 try{await env.CACHE.put(key,JSON.stringify({identity,checked_at,data:result}),{expirationTtl:TTL});}catch{/* diagnosis still valid; no retry */}
 return gscJson({ok:true,data:result,meta:{source:"google",checked_at,provider_requests:requests,paid_seo_provider_requests:0}});
 }catch(error){
   const code=typeof error?.code==="string"?error.code:"TECHNICAL_DIAGNOSTIC_FAILED";
   const message=kind==="inspection"&&Object.hasOwn(inspectionErrorMessages,code)
     ?inspectionErrorMessages[code]
     :"Diagnostic unavailable. Check API enablement, access, quota and configuration.";
   return fail(code,message,[400,401,403,409,429,503].includes(error?.httpStatus)?error.httpStatus:502,requests);
 }
}
