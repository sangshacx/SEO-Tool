import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {backlinkDetailsCacheKey,isValidBacklinkDomain,normalizeBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {sourcePageSignals,cachedDomainTraffic} from "../../../../src/v2/intelligence/backlink-source-value.js";
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{actual_cost_usd:0,provider_requests:0}},status);
function url(value,domain){
 try{const u=new URL(value);if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.port)return null;const h=u.hostname.toLowerCase();return h===domain||h.endsWith("."+domain)?u.href:null;}catch{return null;}
}
export async function onRequestPost({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 if(!env?.CACHE||!env?.DB)return fail("BINDINGS_MISSING","Storage unavailable.",503);
 let b;try{b=await readBoundedJson(request,{maxBytes:4096});}catch{return fail("INVALID_JSON","Invalid input.",400);}
 const own=normalizeBacklinkDomain(b?.own_domain),source=normalizeBacklinkDomain(b?.referring_domain),competitors=[...new Set((Array.isArray(b?.competitor_domains)?b.competitor_domains:[]).map(normalizeBacklinkDomain))];
 if(![own,source,...competitors].every(isValidBacklinkDomain)||competitors.length<1||competitors.length>3||competitors.includes(own)||competitors.includes(source)||source===own)return fail("INVALID_DOMAINS","Choose valid source and competitor domains.",400);
 const site=await env.DB.prepare("SELECT id,location_code,language_code FROM site_profiles WHERE domain=?").bind(own).first();if(!site)return fail("MANAGED_SITE_REQUIRED","Select a saved own site.",409);
 const found=new Map();let cachePages=0,checked=0;
 // Only first cached page of common sort/size combinations. Never calls a provider.
 for(const competitor of competitors)for(const limit of [25,50,100])for(const sort of ["rank","domain_rank","page_rank"]){
  const key=backlinkDetailsCacheKey({domain:competitor,limit,offset:0,sort,status:"live",follow:"all"});checked++;
  const p=await env.CACHE.get(key,"json");if(!p||p.target!==competitor||!Array.isArray(p.items))continue;cachePages++;
  for(const x of p.items){
   const from=url(x.url_from,source),to=url(x.url_to,competitor);
   if(!from||!to||x.is_lost===true||x.is_broken===true)continue;
   const k=from+"|"+to+"|"+String(x.anchor??"");if(found.has(k))continue;
   if(found.size>=30)continue;
   found.set(k,{competitor,source_url:from,target_url:to,title:typeof x.page_from_title==="string"?x.page_from_title.slice(0,500):null,anchor:typeof x.anchor==="string"?x.anchor.slice(0,500):null,dofollow:typeof x.dofollow==="boolean"?x.dofollow:null,last_seen:x.last_seen??null,cached_at:p.generated_at??null,...sourcePageSignals(x)});
  }
 }
 let traffic;try{traffic=await cachedDomainTraffic(env.CACHE,{domain:source,locationCode:site.location_code,languageCode:site.language_code});}catch{traffic={status:"cache_unavailable",estimated_monthly_traffic:null,ranked_keywords:null};}
 return gscJson({ok:true,data:{referring_domain:source,traffic,rows:[...found.values()],cache_pages:cachePages,checked_keys:checked,status:found.size?"cached_evidence":cachePages?"not_found_in_sample":"no_cached_details",note:"Cached source links are historical observations, not current verification or proof that you can publish there. No result does not establish absence. First cached pages only; max 30 rows."},meta:{actual_cost_usd:0,provider_requests:0}});
}
