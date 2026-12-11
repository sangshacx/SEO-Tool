const validOutcomes=new Set(["observed","not_observed","page_missing","unavailable"]);
export function observationFromEvidence(record){
 const outcome=record.status==="static_anchor_observed"?"observed":record.status==="not_observed_in_static_html"?"not_observed":record.status==="unavailable"&&[404,410].includes(record.http_status)&&record.reason==="http_error"?"page_missing":"unavailable";
 const attributes=outcome==="observed"?(record.rows??[]).slice(0,20).map(x=>({anchor:String(x.anchor??"").slice(0,240),rel:[...new Set((x.rel??[]).filter(v=>typeof v==="string").map(v=>v.toLowerCase().slice(0,80)))].sort().slice(0,20)})):[];
 return {outcome,http_status:Number.isInteger(record.http_status)?record.http_status:null,reason:typeof record.reason==="string"?record.reason.slice(0,100):null,attributes};
}
function signature(r){return JSON.stringify([...new Set((r.attributes??[]).map(x=>JSON.stringify([x.anchor,[...new Set(x.rel??[])].sort()])))].sort());}
export function summarizeLinkObservations(rows,now=new Date()){
 const sorted=[...rows].filter(r=>validOutcomes.has(r.outcome)&&Number.isFinite(Date.parse(r.checked_at))).sort((a,b)=>Date.parse(b.checked_at)-Date.parse(a.checked_at));
 const latest=sorted[0]??null,firstObserved=sorted.filter(r=>r.outcome==="observed").at(-1)??null,lastObserved=sorted.find(r=>r.outcome==="observed")??null;
 const previousObserved=sorted.slice(1).find(r=>r.outcome==="observed")??null;
 const negatives=[];
 for(const row of sorted){if(row.outcome==="observed"||row.outcome==="unavailable")break;if(["not_observed","page_missing"].includes(row.outcome))negatives.push(row);}
 const span=negatives.length>=2?Date.parse(negatives[0].checked_at)-Date.parse(negatives.at(-1).checked_at):0;
 let state="not_checked";
 if(latest?.outcome==="observed")state="observed";
 else if(latest?.outcome==="unavailable")state="unavailable";
 else if(latest){state=lastObserved&&negatives.length>=2&&span>=86400000?"possible_loss_review":lastObserved?"recheck_required":"not_yet_observed";}
 const attributeChange=latest?.outcome==="observed"&&previousObserved?signature(latest)!==signature(previousObserved):null;
 const recovered=latest?.outcome==="observed"&&previousObserved&&["not_observed","page_missing"].includes(sorted[1]?.outcome);
 const age=latest?(now.getTime()-Date.parse(latest.checked_at))/86400000:null;
 return {state,latest_outcome:latest?.outcome??null,last_checked_at:latest?.checked_at??null,first_observed_in_sample:firstObserved?.checked_at??null,last_observed_at:lastObserved?.checked_at??null,consecutive_negative_checks:negatives.length,negative_span_hours:Math.round(span/3600000),anchor_or_rel_changed:attributeChange,reobserved_after_negative:Boolean(recovered),due_for_review:age===null||age>=7,observation_count:sorted.length,note:"Static HTML observations only. Repeated absence or 404/410 triggers review, not confirmed lost. Unavailable breaks the negative sequence. Seven-day review interval is a provisional manual reminder, not automated crawling."};
}
export async function saveLinkObservation(db,prospectId,record){
 const o=observationFromEvidence(record);
 await db.prepare("INSERT OR IGNORE INTO backlink_link_observations(prospect_id,source_url,target_url,checked_at,outcome,http_status,reason,attributes_json) VALUES(?,?,?,?,?,?,?,?)").bind(prospectId,record.page_url,record.target_url,record.checked_at,o.outcome,o.http_status,o.reason,JSON.stringify(o.attributes)).run();
}
export async function readLinkObservations(db,prospectId,source,target){
 const r=await db.prepare("SELECT checked_at,outcome,http_status,reason,attributes_json FROM backlink_link_observations WHERE prospect_id=? AND source_url=? AND target_url=? ORDER BY checked_at DESC,id DESC LIMIT 100").bind(prospectId,source,target).all();
 return (r.results??[]).map(({attributes_json,...x})=>({...x,attributes:JSON.parse(attributes_json)}));
}
