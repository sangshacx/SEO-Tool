import {readFreshSerpCompetitors} from "../../../../src/v2/storage/serp-competitors.js";
import {normalizeMarketRequest} from "../../../../src/v2/markets/request-market.js";
import {normalizeRelevantPagesDomain} from "../../../../src/v2/providers/dataforseo-relevant-pages.js";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(code,message,status=400)=>json({ok:false,error:{code,message},meta:{actual_cost_usd:0,provider_requests:0}},status);
function httpUrl(raw){
 try{const u=new URL(raw);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch{return null;}
}
function ownUrl(url,site){
 const h=url.hostname.toLowerCase(),d=site.domain;
 return h===d||h==="www."+d||(Number(site.include_subdomains)===1&&h.endsWith("."+d));
}
function urlKey(value){const u=httpUrl(value);if(!u)return null;u.hash="";return u.href;}
export async function onRequestPost({request,env}){
 if(!request.headers.get("cf-access-jwt-assertion")?.trim())return fail("ACCESS_AUTHENTICATION_REQUIRED","Cloudflare Access required.",401);
 const origin=request.headers.get("origin"),fetchSite=request.headers.get("sec-fetch-site");
 if((origin&&origin!==new URL(request.url).origin)||(fetchSite&&!["same-origin","none"].includes(fetchSite)))return fail("CROSS_ORIGIN_FORBIDDEN","Cross-origin access forbidden.",403);
 if(!env?.DB)return fail("BINDING_MISSING","D1 binding unavailable.",503);
 let body;try{
   if(Number(request.headers.get("content-length")||0)>8192)return fail("PAYLOAD_TOO_LARGE","Maximum request size 8 KB.",413);
   const reader=request.body?.getReader();if(!reader)throw new Error("empty");
   const decoder=new TextDecoder();let raw="",bytes=0;
   while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192){await reader.cancel();return fail("PAYLOAD_TOO_LARGE","Maximum request size 8 KB.",413);}raw+=decoder.decode(value,{stream:true});}
   body=JSON.parse(raw+decoder.decode());
 }catch{return fail("INVALID_JSON","Valid JSON required.");}
 const domain=normalizeRelevantPagesDomain(body?.target),page=httpUrl(body?.page);
 const keyword=typeof body?.keyword==="string"?body.keyword.trim().replace(/\s+/g," "):"";
 if(!domain||!page||!keyword||keyword.length>80||keyword.split(" ").length>10)return fail("INVALID_INPUT","Select a managed site, page URL and keyword (max 80 characters / 10 words).");
 let market;try{market=normalizeMarketRequest(body);}catch{return fail("INVALID_MARKET","Unsupported country and language.");}
 try{
 const site=await env.DB.prepare("SELECT domain,include_subdomains FROM site_profiles WHERE domain=? LIMIT 1").bind(domain).first();
 if(!site||!ownUrl(page,site))return fail("MANAGED_SITE_REQUIRED","The page must belong to the selected managed site.",409);
 const snapshot=await readFreshSerpCompetitors({db:env.DB,normalizedKeyword:keyword.toLowerCase(),languageCode:market.languageCode,locationCode:market.locationCode});
 const items=(snapshot?.items??[]).filter(x=>httpUrl(x.url)).slice(0,10).map(x=>({...x,own_site:ownUrl(httpUrl(x.url),site),exact_page:urlKey(x.url)===urlKey(page.href)}));
 return json({ok:true,data:{version:"page-evidence-v0.8.1",page:page.href,keyword,available:Boolean(snapshot),scope:{location_code:market.locationCode,language_code:market.languageCode,device:"desktop",os:"windows"},checked_at:snapshot?.checked_at??null,fetched_at:snapshot?.fetched_at??null,serp_features:snapshot?.serp_features??[],items,
  exact_page_positions:items.filter(x=>x.exact_page).map(x=>x.position),own_site_positions:items.filter(x=>x.own_site).map(x=>x.position),
  note:snapshot?"Cached organic title links and snippets only. Missing from this snapshot is not proof of deindexing. Actual content, search intent, backlinks and ranking causes are not verified.":"No fresh matching SERP cache (7-day TTL). Use the existing SERP module separately to request data; this diagnostic never calls providers."},
  meta:{actual_cost_usd:0,provider_requests:0,source:"d1_cache_only"}});
 }catch(error){console.error(JSON.stringify({message:"Page evidence cache read failed",error:error instanceof Error?error.message:String(error)}));return fail("EVIDENCE_UNAVAILABLE","SERP evidence unavailable.",503);}
}
