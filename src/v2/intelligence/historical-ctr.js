// Property-global query+page historical baseline, not a market or industry benchmark.
export const CTR_BASELINE_VERSION = "historical-query-page-v1";
export const CTR_BANDS = ["1-2","3-4","5-7","8-10"];
export function ctrBand(position) {
  if (!Number.isFinite(position) || position < 1 || position > 10) return null;
  return position <= 2 ? "1-2" : position <= 4 ? "3-4" : position <= 7 ? "5-7" : "8-10";
}
export function wilsonBounds(clicks, impressions) {
  if (!Number.isFinite(clicks) || !Number.isFinite(impressions) || impressions <= 0 || clicks < 0 || clicks > impressions) return null;
  const p=clicks/impressions, z=1.96, z2=z*z;
  const center=(p+z2/(2*impressions))/(1+z2/impressions);
  const delta=z*Math.sqrt((p*(1-p)+z2/(4*impressions))/impressions)/(1+z2/impressions);
  return {lower:Math.max(0,center-delta),upper:Math.min(1,center+delta)};
}
export function buildCtrBaseline(rows = [], {days=0, propertyCount=0, start=null, end=null, truncated=false} = {}) {
  const bands = {};
  for(const row of rows) {
    if(!CTR_BANDS.includes(row.band))continue;
    const clicks=Number(row.clicks), impressions=Number(row.impressions), pairs=Number(row.pairs);
    const bound=wilsonBounds(clicks,impressions);
    const eligible=days===28 && propertyCount===1 && !truncated && pairs>=20 && impressions>=1000 && clicks>=20 && Boolean(bound);
    bands[row.band]={clicks,impressions,pairs,ctr:bound?clicks/impressions:null,eligible,
      floor:eligible?bound.lower*0.7:null};
  }
  return {version:CTR_BASELINE_VERSION,scope:"property_global",dimension:"query_page",days,property_count:propertyCount,
    start,end,truncated,bands,available:Object.values(bands).some(b=>b.eligible),
    disclaimer:"Historical observed CTR from stored top rows; not industry CTR, not adjusted for country, language, device, brand, or SERP layout. 70% of Wilson lower bound is a provisional conservative screening rule."};
}
export async function readHistoricalCtrBaseline(db,{siteId,property,window}) {
  if(!property||!window?.previous_start||!window?.previous_end||!window?.current_end) return buildCtrBaseline();
  const coverage=await db.prepare(`SELECT COUNT(DISTINCT CASE WHEN date BETWEEN ? AND ? THEN date END) AS days,
    COUNT(DISTINCT property) AS property_count FROM gsc_search_analytics_daily
    WHERE site_profile_id=? AND property=? AND dimension_set='query_page' AND date BETWEEN ? AND ?`)
    .bind(window.previous_start,window.previous_end,siteId,property,window.previous_start,window.current_end).first();
  // Latest sync record for each prior date; skip the learned baseline if its query-page rows were capped.
  const runs=await db.prepare(`SELECT r.target_date,r.status,r.truncated_sets_json FROM gsc_sync_runs r
    WHERE r.site_profile_id=? AND r.property=? AND r.target_date BETWEEN ? AND ?
      AND r.id=(SELECT MAX(s.id) FROM gsc_sync_runs s WHERE s.site_profile_id=r.site_profile_id AND s.property=r.property
        AND s.target_date=r.target_date AND EXISTS(SELECT 1 FROM json_each(s.dimension_sets_json) WHERE value='query_page'))
      AND EXISTS(SELECT 1 FROM json_each(r.dimension_sets_json) WHERE value='query_page')`)
    .bind(siteId,property,window.previous_start,window.previous_end).all();
  const complete=(runs.results??[]).length===28&&(runs.results??[]).every(r=>r.status==="success");
  const truncated=(runs.results??[]).some(row=>{try{return JSON.parse(row.truncated_sets_json).includes("query_page");}catch{return true;}});
  const result=await db.prepare(`WITH pairs AS (
      SELECT query_text,page_url,SUM(clicks) AS clicks,SUM(impressions) AS impressions,
      SUM(position*impressions)/SUM(impressions) AS pos
      FROM gsc_search_analytics_daily WHERE site_profile_id=? AND property=? AND dimension_set='query_page'
      AND date BETWEEN ? AND ? AND query_text<>'' AND page_url<>''
      AND impressions>0 AND clicks>=0 AND clicks<=impressions AND position>=1
      GROUP BY query_text,page_url HAVING SUM(impressions)>0
    ), banded AS (
      SELECT CASE WHEN pos<=2 THEN '1-2' WHEN pos<=4 THEN '3-4' WHEN pos<=7 THEN '5-7' WHEN pos<=10 THEN '8-10' END AS band,
        clicks,impressions FROM pairs
    ) SELECT band,COUNT(*) AS pairs,SUM(clicks) AS clicks,SUM(impressions) AS impressions
      FROM banded WHERE band IS NOT NULL GROUP BY band`)
    .bind(siteId,property,window.previous_start,window.previous_end).all();
  return buildCtrBaseline(result.results??[],{days:Number(coverage?.days??0),
    propertyCount:Number(coverage?.property_count??0),start:window.previous_start,end:window.previous_end,truncated:truncated||!complete});
}
