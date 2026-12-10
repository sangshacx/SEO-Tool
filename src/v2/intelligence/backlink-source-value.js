import {buildOrganicKeywordsCacheKey} from "../organic/organic-keywords-cache.js";
const number=(v,max=Infinity)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=max?v:null;
const str=(v,n=500)=>typeof v==="string"&&v.trim()?v.slice(0,n):null;
export function sourcePageSignals(x){
 return {domain_rank:number(x.domain_from_rank,100),page_rank:number(x.page_from_rank,100),backlink_rank:number(x.rank,100),spam_score:number(x.spam_score,100),external_links:number(x.page_from_external_links),source_http_status:number(x.page_from_status_code,599),target_http_status:number(x.url_to_status_code,599),language:str(x.page_from_language,20),item_type:str(x.item_type,50),attributes:Array.isArray(x.attributes)?x.attributes.filter(a=>typeof a==="string").slice(0,10):null,context_before:str(x.text_pre),context_after:str(x.text_post),location:str(x.semantic_location,100),first_seen:str(x.first_seen,100)};
}
export async function cachedDomainTraffic(cache,{domain,locationCode,languageCode,now=new Date()}){
 const scope={domain,location_code:locationCode??null,language_code:languageCode??null,scope:"saved_site_default_market",source:"DataForSEO Organic Keywords cache"};
 const no=reason=>({...scope,status:reason,estimated_monthly_traffic:null,ranked_keywords:null,cached_at:null});
 if(!Number.isInteger(locationCode)||locationCode<=0||typeof languageCode!=="string"||!languageCode)return no("market_unavailable");
 const entries=[];
 for(const depth of [1000,500,100]){
  const k=buildOrganicKeywordsCacheKey({target:domain,locationCode,languageCode,historicalSerpMode:"live",depth});
  const entry=await cache.get(k,"json"),d=entry?.data??entry;
  if(d?.target!==domain||d.target_type!=="domain"||d.historical_serp_mode!=="live"||!d.organic)continue;
  const at=entry?.cached_at??d.generated_at,age=now.getTime()-Date.parse(at);
  if(!Number.isFinite(age)||age<0||age>7*86400000)continue;
  const etv=number(d.organic.estimated_monthly_traffic),ranked=number(d.organic.ranked_keywords);
  if(etv===null&&ranked===null)continue;
  entries.push({...scope,status:"cached_estimate",estimated_monthly_traffic:etv,ranked_keywords:ranked,cached_at:at,cache_depth:depth});
 }
 return entries.sort((a,b)=>Date.parse(b.cached_at)-Date.parse(a.cached_at)||b.cache_depth-a.cache_depth)[0]??no("no_fresh_compatible_cache");
}
