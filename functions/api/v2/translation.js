import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {normalizeTranslationInput,globalsoTranslate,TRANSLATION_LIMITS as L} from "../../../../src/v2/providers/globalso-translate.js";
const preview="https://audit-opportunities-v05.seo-tool-dme.pages.dev";
const fail=(code,message,status,extra={})=>gscJson({ok:false,error:{code,message},meta:{...extra}},status);
function config(request,env){
 const origin=new URL(request.url).origin;
 return {origin,enabled:origin===preview&&env?.GLOBALSO_TRANSLATE_ENABLED==="true"&&env?.GLOBALSO_TRANSLATE_ALLOWED_ORIGIN===origin&&typeof env?.GLOBALSO_TRANSLATE_API_KEY==="string"&&Boolean(env.GLOBALSO_TRANSLATE_API_KEY.trim())};
}
async function usage(db,day){const r=await db.prepare("SELECT attempted_requests,attempted_characters,successful_requests FROM translation_daily_usage WHERE utc_day=?").bind(day).first();return r??{attempted_requests:0,attempted_characters:0,successful_requests:0};}
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const c=config(request,env);let u=null;try{if(env?.DB)u=await usage(env.DB,new Date().toISOString().slice(0,10));}catch{}
 return gscJson({ok:true,data:{enabled:c.enabled,limits:L,usage:u,provider:"Globalso",billing_status:"unverified_external_authorization",note:"Only explicit keyword translation; no dataforseo calls. Provider can see submitted texts and key-associated usage."}});
}
export async function onRequestPost({request,env,data={}}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const c=config(request,env);if(!c.enabled)return fail("TRANSLATION_DISABLED","翻译未启用。请先确认独立工具授权并配置预览环境密钥。",503,{provider_requests:0});
 if(!env.DB||!env.CACHE)return fail("BINDINGS_MISSING","Storage unavailable.",503,{provider_requests:0});
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415,{provider_requests:0});
 let input;try{input=normalizeTranslationInput(await readBoundedJson(request,{maxBytes:32*1024}));}catch{return fail("INVALID_INPUT","Choose a supported language and at most 50 keywords / 6000 characters.",400,{provider_requests:0});}
 const {texts,chars,source,target,allow}=input,day=new Date().toISOString().slice(0,10);
 if(source===target)return gscJson({ok:true,data:{translations:texts.map(text=>({text,translation:text})),source_language:source,target_language:target},meta:{provider_requests:0,submitted_characters:0,cached:false,identity:true}});
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([c.origin,source,target,texts])));
 const key="v2:translation:globalso:v1:"+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const reply=(translated,cached)=>gscJson({ok:true,data:{translations:texts.map((text,i)=>({text,translation:translated[i]})),source_language:source,target_language:target},meta:{cached,provider_requests:cached?0:1,submitted_characters:cached?0:chars,billing_status:"provider_terms_unverified"}});
 try{
 const cached=await env.CACHE.get(key,"json");if(Array.isArray(cached)&&cached.length===texts.length&&cached.every(x=>typeof x==="string"&&x.trim()))return reply(cached,true);
 if(!allow)return fail("PROVIDER_CONFIRMATION_REQUIRED","Missing cache; explicit consent to transmit keywords is required.",409,{provider_requests:0});
 // Atomic reservation before any outbound request; failures count conservatively, no retries.
 const res=await env.DB.prepare("INSERT INTO translation_daily_usage(utc_day,attempted_requests,attempted_characters) VALUES(?,1,?) ON CONFLICT(utc_day) DO UPDATE SET attempted_requests=attempted_requests+1,attempted_characters=attempted_characters+excluded.attempted_characters WHERE attempted_requests<? AND attempted_characters+excluded.attempted_characters<=?").bind(day,chars,L.daily_requests,L.daily_chars).run();
 if(Number(res.meta?.changes??0)!==1)return fail("DAILY_BUDGET_EXCEEDED","Daily translation limit reached (UTC).",429,{provider_requests:0});
 }catch{return fail("TRANSLATION_STORAGE_UNAVAILABLE","Translation storage unavailable; no request sent.",503,{provider_requests:0});}
 let translated;try{translated=await globalsoTranslate({texts,source,target,apiKey:env.GLOBALSO_TRANSLATE_API_KEY,origin:c.origin,fetchImpl:data.fetchImpl??fetch});}catch{return fail("TRANSLATION_PROVIDER_FAILED","Translation provider failed or response incomplete. No automatic retry.",502,{provider_requests:1,submitted_characters:chars});}
 try{await env.DB.prepare("UPDATE translation_daily_usage SET successful_requests=successful_requests+1 WHERE utc_day=?").bind(day).run();}catch{}
 try{await env.CACHE.put(key,JSON.stringify(translated),{expirationTtl:30*86400});}catch{}
 return reply(translated,false);
}
