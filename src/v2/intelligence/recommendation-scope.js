import {localePathHint} from "./cannibalization-actions.js";
import {classifyRelevance} from "./site-relevance.js";
export const RECOMMENDATION_POLICY_VERSION="scope-triage-v1.1";
// A domain-shaped token can be a brand, competitor, or navigational query, not proven spam.
export function domainQueryNeedsReview(query,profile){
 return classifyRelevance(query,profile).status!=="matched" && /(?:^|[^\p{L}\p{N}])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?=$|[^\p{L}\p{N}])/iu.test(String(query??""));
}
export function localeMismatch(url,language){
 const locale=localePathHint(url);
 return Boolean(locale&&locale.split("-")[0]!==String(language??"").toLowerCase().split("-")[0]);
}
export function partitionRecommendationEvidence({scope,language,profile,keywordRows=[],pageRows=[],gscPageRows=[],gscQueryPageRows=[],overlapRows=[]}){
 const review=[];let reviewCount=0;
 const hold=(page,query,reason,source)=>{reviewCount++;if(review.length<50)review.push({page,query:query||null,reason,source});return false;};
 const check=(page,query,source)=>{
   if(classifyRelevance(query,profile).status==="excluded")return false; // core counts explicit exclusions separately
   if(scope==="market"&&localeMismatch(page,language))return true;
   if(query&&domainQueryNeedsReview(query,profile))return true;
   return false;
 };
 const filter=(rows,extract,source)=>rows.filter(r=>{
   const [page,query]=extract(r);
   if(!check(page,query,source))return true;
   return hold(page,query,scope==="market"&&localeMismatch(page,language)?"url_locale_hint_differs":"domain_like_query_unverified",source);
 });
 const kws=scope==="market"?filter(keywordRows,r=>[r.ranking_url,r.keyword],"dataforseo_cache"):[];
 const pages=scope==="market"?filter(pageRows,r=>[r.url,null],"dataforseo_cache"):[];
 const queries=scope==="global_gsc"?filter(gscQueryPageRows,r=>[r.secondary_key??r.page_url??r.url,r.primary_key??r.query],"gsc_query_page"):[];
 const gpages=scope==="global_gsc"?gscPageRows:[];
 const overlap=scope==="global_gsc"?overlapRows.filter(r=>{
   const a=r.primary_page?.page_url,b=r.competing_page?.page_url;
   if(classifyRelevance(r.query,profile).status==="excluded")return false;
   const x=localePathHint(a),y=localePathHint(b);
   if(x&&y&&x!==y)return hold(a,r.query,"cross_locale_overlap_hreflang_review","gsc_query_page");
   if(domainQueryNeedsReview(r.query,profile))return hold(a,r.query,"domain_like_query_unverified","gsc_query_page");
   return true;
 }):[];
 return {keywordRows:kws,pageRows:pages,gscPageRows:gpages,gscQueryPageRows:queries,overlapRows:overlap,review,review_count:reviewCount};
}
