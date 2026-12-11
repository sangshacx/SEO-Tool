import {AUDIT_VERSION,summarizeAuditRow,summarizeCalibration} from "../intelligence/opportunity-validation.js";
export async function saveScoreSnapshot(db,{siteId,locationCode,languageCode,data,relevanceProfile,now=new Date()}){
 const at=now.toISOString(),day=at.slice(0,10),version=data.formula?.version??"unknown";
 const items=(data.action_queue??[]).filter(x=>x.workstream!=="architecture"&&["optimize","recover","reclaim","ctr_opportunity","scale","protect"].includes(x.action)&&typeof x.priority_score==="number"&&x.priority_score>=0&&x.priority_score<=100&&x.page).slice(0,25);
 if(!items.length)return {captured:0,day,version};
 const statements=items.map(x=>db.prepare(`INSERT OR IGNORE INTO seo_opportunity_score_snapshots(site_profile_id,capture_day,captured_at,location_code,language_code,engine_version,page_url,action_code,query_text,priority_score,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)`).bind(siteId,day,at,locationCode,languageCode,version,x.page,x.action,x.query??"",x.priority_score,JSON.stringify({source:"server_computed_cache",scope:data.recommendation_scope??"mixed_dfs_market_gsc_global",sources:data.sources??{},relevance_profile:relevanceProfile??null,query_source:x.query_source??null,confidence:x.confidence??null})));
 const results=await db.batch(statements);return {captured:results.reduce((n,r)=>n+Number(r.meta?.changes??0),0),day,version};
}
export async function readOpportunityValidation(db,{siteId,property,days}){
 if(![7,28,90].includes(days))throw Error("INVALID_WINDOW");
 // GSC calendar uses Pacific time; completion timestamps in DB are UTC. Conservative boundary: omit completion UTC day and adjacent dates.
 const preEnd="-2 days",preStart="-"+(days+1)+" days",postStart="+2 days",postEnd="+"+(days+1)+" days";
 const results=await db.prepare(`WITH done AS (
 SELECT e.id AS event_id,e.workflow_id,e.page_url,e.query_text,e.action_code,e.created_at AS completed_at,
 (SELECT MAX(s.id) FROM seo_action_workflow_events s WHERE s.workflow_id=e.workflow_id AND s.id<e.id AND s.to_status='in_progress' AND COALESCE(s.from_status,'')<>'in_progress'
 AND NOT EXISTS(SELECT 1 FROM seo_action_workflow_events d WHERE d.workflow_id=e.workflow_id AND d.id>s.id AND d.id<e.id AND d.to_status='done' AND COALESCE(d.from_status,'')<>'done')) AS start_id
 FROM seo_action_workflow_events e WHERE e.site_profile_id=? AND e.to_status='done' AND COALESCE(e.from_status,'')<>'done'
 AND e.action_code IN ('optimize','recover','reclaim','ctr_opportunity','scale','protect')
 AND NOT EXISTS(SELECT 1 FROM seo_action_workflow_events newer WHERE newer.workflow_id=e.workflow_id AND newer.id>e.id AND newer.to_status='done' AND COALESCE(newer.from_status,'')<>'done')
 ORDER BY e.id DESC LIMIT 25
 ), cohort AS (
 SELECT d.*,s.created_at AS start_at,s.priority_score AS start_score,
 CASE WHEN d.query_text='' THEN 'page' ELSE 'query_page' END AS dim,
 date(s.created_at,?) AS pre_start,date(s.created_at,?) AS pre_end,date(d.completed_at,?) AS post_start,date(d.completed_at,?) AS post_end,
 EXISTS(SELECT 1 FROM seo_action_workflow_events x WHERE x.site_profile_id=? AND x.page_url=d.page_url AND x.workflow_id<>d.workflow_id
 AND x.to_status IN ('in_progress','done') AND COALESCE(x.from_status,'')<>x.to_status AND date(x.created_at) BETWEEN date(s.created_at,?) AND date(d.completed_at,?)) AS overlap,
 EXISTS(SELECT 1 FROM seo_action_workflow_events x WHERE x.workflow_id=d.workflow_id AND x.id>d.event_id AND x.to_status<>'done') AS reopened
 FROM done d LEFT JOIN seo_action_workflow_events s ON s.id=d.start_id
 ), runs AS (
 SELECT r.target_date,r.status,r.truncated_sets_json, j.value AS dim,
 ROW_NUMBER() OVER(PARTITION BY r.target_date,j.value ORDER BY r.id DESC) AS rn
 FROM gsc_sync_runs r,json_each(r.dimension_sets_json) j WHERE r.site_profile_id=? AND r.property=? AND j.value IN ('page','query_page')
 ), agg AS (
 SELECT c.event_id,
 COUNT(DISTINCT CASE WHEN a.date BETWEEN c.pre_start AND c.pre_end THEN a.date END) AS before_days,
 COUNT(DISTINCT CASE WHEN a.date BETWEEN c.post_start AND c.post_end THEN a.date END) AS after_days,
 SUM(CASE WHEN a.date BETWEEN c.pre_start AND c.pre_end THEN a.clicks END) AS before_clicks,
 SUM(CASE WHEN a.date BETWEEN c.post_start AND c.post_end THEN a.clicks END) AS after_clicks,
 SUM(CASE WHEN a.date BETWEEN c.pre_start AND c.pre_end THEN a.impressions END) AS before_impressions,
 SUM(CASE WHEN a.date BETWEEN c.post_start AND c.post_end THEN a.impressions END) AS after_impressions
 FROM cohort c LEFT JOIN gsc_search_analytics_daily a ON a.site_profile_id=? AND a.property=? AND a.dimension_set=c.dim AND a.page_url=c.page_url
 AND (c.dim='page' OR a.query_text=c.query_text) AND (a.date BETWEEN c.pre_start AND c.pre_end OR a.date BETWEEN c.post_start AND c.post_end)
 GROUP BY c.event_id
 )
 SELECT c.*,a.before_days,a.after_days,a.before_clicks,a.after_clicks,a.before_impressions,a.after_impressions,
 (SELECT COUNT(*) FROM runs r WHERE r.rn=1 AND r.status='success' AND r.dim=c.dim AND r.target_date BETWEEN c.pre_start AND c.pre_end AND NOT EXISTS(SELECT 1 FROM json_each(r.truncated_sets_json) WHERE value=c.dim)) AS before_synced,
 (SELECT COUNT(*) FROM runs r WHERE r.rn=1 AND r.status='success' AND r.dim=c.dim AND r.target_date BETWEEN c.post_start AND c.post_end AND NOT EXISTS(SELECT 1 FROM json_each(r.truncated_sets_json) WHERE value=c.dim)) AS after_synced
 FROM cohort c JOIN agg a ON a.event_id=c.event_id ORDER BY c.event_id DESC`).bind(siteId,preStart,preEnd,postStart,postEnd,siteId,preStart,postEnd,siteId,property,siteId,property).all();
 const rows=(results.results??[]).map(r=>({...summarizeAuditRow(r,days),windows:{before_start:r.pre_start,before_end:r.pre_end,after_start:r.post_start,after_end:r.post_end}}));
 let snapshot_count=null;
 try{snapshot_count=Number((await db.prepare("SELECT COUNT(*) AS n FROM seo_opportunity_score_snapshots WHERE site_profile_id=?").bind(siteId).first())?.n??0);}catch{}
 return {version:AUDIT_VERSION,scope:"property_global",property,days,rows,summary:summarizeCalibration(rows),snapshot_count,
 note:"Before start and after completion, equal windows, one-day buffer on each side for timezone ambiguity. Require recorded successful uncapped sync and observed rows every day; no zero imputation or page fallback. Only latest 25 completed search tasks. Overlap checks only recorded actions. No changes to scores."};
}
