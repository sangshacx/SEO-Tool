// Strict observational audit, not a causal model or automated weight optimizer.
export const AUDIT_VERSION="opportunity-validation-v1.0";
const finite=x=>x!==null&&x!==undefined&&x!==""&&Number.isFinite(Number(x))?Number(x):null;
const change=(a,b)=>a>0?Math.round((b-a)/a*10000)/100:null;
export function summarizeAuditRow(row,days){
 const before={days:Number(row.before_days??0),synced_days:Number(row.before_synced??0),clicks:finite(row.before_clicks),impressions:finite(row.before_impressions)};
 const after={days:Number(row.after_days??0),synced_days:Number(row.after_synced??0),clicks:finite(row.after_clicks),impressions:finite(row.after_impressions)};
 const score=finite(row.start_score);
 const reasons=[];
 if(!row.start_at)reasons.push("missing_start_event");
 if(before.days!==days||after.days!==days||before.synced_days!==days||after.synced_days!==days)reasons.push("incomplete_or_capped_windows");
 if(row.overlap)reasons.push("overlapping_recorded_action");
 if(row.reopened)reasons.push("reopened_after_completion");
 if(before.clicks===null||after.clicks===null||before.impressions===null||after.impressions===null||before.impressions<100||after.impressions<100||before.clicks<10)reasons.push("insufficient_sample");
 const ready=reasons.length===0;
 const pct=ready?change(before.clicks,after.clicks):null;
 return {event_id:row.event_id,workflow_id:row.workflow_id,page:row.page_url,query:row.query_text||null,action:row.action_code,
  completed_at:row.completed_at,start_at:row.start_at??null,scope:row.query_text?"query_page":"page",
  score:score!==null&&score>=0&&score<=100?score:null,score_provenance:"unversioned_workflow_start_event",
  before,after,ready,reasons,clicks_change_percent:pct,
  observed:!ready?"not_evaluable":pct>=10?"increased":pct<=-10?"decreased":"stable"};
}
export function summarizeCalibration(rows){
 const bands=[{label:"0–39",min:0,max:40},{label:"40–59",min:40,max:60},{label:"60–79",min:60,max:80},{label:"80–100",min:80,max:101}].map(b=>{
  const xs=rows.filter(r=>r.ready&&r.score!==null&&r.score>=b.min&&r.score<b.max);
  const up=xs.filter(r=>r.observed==="increased").length,down=xs.filter(r=>r.observed==="decreased").length;
  return {band:b.label,n:xs.length,increased:up,decreased:down,stable:xs.length-up-down,observed_increase_rate:xs.length>=10?up/xs.length:null};
 });
 return {bands,ready:rows.filter(r=>r.ready).length,total:rows.length,score_sample:bands.reduce((n,b)=>n+b.n,0),
 status:"descriptive_only",note:"Selected completed tasks only; no untreated controls, no known historical algorithm version, no market segmentation. Minimum 10 per band for descriptive rate; not a probability, causal effect, or calibrated weight."};
}
