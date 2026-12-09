import {buildCtrBaseline} from "../intelligence/historical-ctr.js";
import {ctrScreen} from "../intelligence/organic-opportunities.js";
import {buildGscCannibalizationCandidates} from "../gsc/cannibalization.js";

export function normalizeGscMarketScope(raw) {
  if(raw==null)return null;
  if(typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>!["country","device"].includes(k)))throw new Error("INVALID_GSC_MARKET_SCOPE");
  const country=String(raw.country??"").trim().toUpperCase(),device=String(raw.device??"").trim().toUpperCase();
  if(country&&!/^[A-Z]{3}$/.test(country)||device&&!["MOBILE","DESKTOP","TABLET"].includes(device)||!country&&!device)
    throw new Error("INVALID_GSC_MARKET_SCOPE");
  return {country:country||null,device:device||null};
}
function dateOffset(value,days) {
 const date=new Date(value+"T00:00:00Z");date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
export async function readGscMarketDiagnostics(db,{siteId,property,scope}) {
 const empty={scope,language:null,available:false,rows:[],overlap_candidates:[],note:"No joint GSC data; explicitly sync query/page/country/device first. No global fallback."};
 if(!property||!scope)return empty;
 const latest=await db.prepare("SELECT MAX(date) AS latest FROM gsc_query_page_market_daily WHERE site_profile_id=? AND property=?").bind(siteId,property).first();
 if(!latest?.latest)return empty;
 const end=latest.latest,start=dateOffset(end,-27),previousEnd=dateOffset(start,-1),previousStart=dateOffset(previousEnd,-27);
 const filters=(scope.country?" AND UPPER(country)=?":"")+(scope.device?" AND UPPER(device)=?":"");
 const scopeValues=[...(scope.country?[scope.country]:[]),...(scope.device?[scope.device]:[])];
 const runs=await db.prepare(`SELECT r.target_date,r.status,r.truncated_sets_json FROM gsc_sync_runs r
   WHERE r.site_profile_id=? AND r.property=? AND r.target_date BETWEEN ? AND ?
   AND EXISTS(SELECT 1 FROM json_each(r.dimension_sets_json) WHERE value='query_page_country_device')
   AND r.id=(SELECT MAX(s.id) FROM gsc_sync_runs s WHERE s.site_profile_id=r.site_profile_id AND s.property=r.property
     AND s.target_date=r.target_date AND EXISTS(SELECT 1 FROM json_each(s.dimension_sets_json) WHERE value='query_page_country_device'))`)
   .bind(siteId,property,previousStart,end).all();
 const records=runs.results??[];
 const complete=(a,b)=>records.filter(r=>r.target_date>=a&&r.target_date<=b&&r.status==="success"&&
   (()=>{try{return !JSON.parse(r.truncated_sets_json).includes("query_page_country_device");}catch{return false;}})()).length;
 const currentDays=complete(start,end),previousDays=complete(previousStart,previousEnd);
 const query=`SELECT query_text,page_url,SUM(impressions) AS impressions,SUM(clicks) AS clicks,
  SUM(position*impressions)/SUM(impressions) AS position FROM gsc_query_page_market_daily
  WHERE site_profile_id=? AND property=? AND date BETWEEN ? AND ? AND impressions>0
  AND position>=1 AND clicks>=0 AND clicks<=impressions${filters} GROUP BY query_text,page_url HAVING SUM(impressions)>0`;
 const current=await db.prepare(query+" ORDER BY impressions DESC, query_text, page_url LIMIT 200")
   .bind(siteId,property,start,end,...scopeValues).all();
 const hist=await db.prepare(`WITH pairs AS (${query}), banded AS (
   SELECT CASE WHEN position<=2 THEN '1-2' WHEN position<=4 THEN '3-4' WHEN position<=7 THEN '5-7' WHEN position<=10 THEN '8-10' END AS band, clicks,impressions FROM pairs)
   SELECT band,COUNT(*) AS pairs,SUM(clicks) AS clicks,SUM(impressions) AS impressions FROM banded WHERE band IS NOT NULL GROUP BY band`)
   .bind(siteId,property,previousStart,previousEnd,...scopeValues).all();
 const baseline=buildCtrBaseline(hist.results??[],{days:previousDays,propertyCount:1,start:previousStart,end:previousEnd,truncated:previousDays!==28});
 // Reuse statistical function but report scope explicitly; never reuse the global baseline.
 const rows=(current.results??[]).map(r=>{
   const screen=currentDays===28?ctrScreen(r,baseline):null;
   return {query:r.query_text,page:r.page_url,clicks:r.clicks,impressions:r.impressions,position:r.position,
     ctr:r.clicks/r.impressions,ctr_screen:screen?{...screen,scope:"country_device"}:null};
 });
 return {scope,language:null,available:rows.length>0,window:{start,end,previous_start:previousStart,previous_end:previousEnd},
   coverage:{current_days:currentDays,previous_days:previousDays,requested_days:28},
   rows,ctr_baseline:{...baseline,scope:"country_device",country:scope.country,device:scope.device,
     disclaimer:"Selected country/device stored top rows; query language unknown. Not a calibrated CTR benchmark."},
   overlap_candidates:currentDays===28?buildGscCannibalizationCandidates(current.results??[],{limit:20}).map(x=>({...x,scope:"country_device",requires_hreflang_review:true})):[],
   note:"Separate GSC-only diagnostic, not fused with DataForSEO scores. Up to 200 query-page pairs; Google top-row omissions remain. CTR recommendations require 28 successful uncapped days. Language and hreflang are not verified."};
}
