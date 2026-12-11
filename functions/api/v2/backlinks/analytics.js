import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {normalizeBacklinkDomain,isValidBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {publicUrl} from "../../../../src/v2/intelligence/backlink-public-evidence.js";
import {summarizeLinkObservations} from "../../../../src/v2/intelligence/backlink-link-monitor.js";
import {classifyRecovery,outreachRates,pageMetrics} from "../../../../src/v2/intelligence/backlink-analytics.js";
const PAGE=25,meta={provider_requests:0,actual_cost_usd:0};
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta},status);
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const q=new URL(request.url).searchParams,own=normalizeBacklinkDomain(q.get("own_domain")),offset=Number(q.get("offset")??0);
 if(!isValidBacklinkDomain(own)||!Number.isSafeInteger(offset)||offset<0||offset>10000)return fail("INVALID_INPUT","Choose managed domain and offset.",400);
 if(!env?.DB)return fail("DB_MISSING","Storage unavailable.",503);
 const db=env.DB;
 try{
 if(!await db.prepare("SELECT id FROM site_profiles WHERE domain=?").bind(own).first())return fail("MANAGED_SITE_REQUIRED","Choose a managed site.",409);
 const totals=await db.prepare(`WITH events AS (
 SELECT p.id,MIN(CASE WHEN e.event_type='contacted' THEN e.event_date END) AS first_contact,
 MAX(CASE WHEN e.event_type='replied' THEN e.event_date END) AS last_reply,
 MAX(CASE WHEN e.event_type='accepted' THEN e.event_date END) AS last_acceptance,
 MAX(CASE WHEN e.event_type='stop_contact' THEN 1 ELSE 0 END) AS stopped
 FROM backlink_opportunities p LEFT JOIN backlink_outreach_events e ON e.prospect_id=p.id WHERE p.own_domain=? GROUP BY p.id
 ) SELECT COUNT(*) AS saved_domains, COALESCE(SUM(first_contact IS NOT NULL),0) AS contacted_domains,
 COALESCE(SUM(first_contact IS NOT NULL AND last_reply>=first_contact),0) AS contacted_with_reply,
 COALESCE(SUM(first_contact IS NOT NULL AND last_acceptance>=first_contact),0) AS contacted_with_acceptance,
 COALESCE(SUM(stopped),0) AS stopped_domains FROM events`).bind(own).first();
 const result=await db.prepare(`SELECT p.id,p.referring_domain,p.status,p.quality_score,p.relevance_score,r.research_json,
 EXISTS(SELECT 1 FROM backlink_outreach_events e WHERE e.prospect_id=p.id AND e.event_type='stop_contact') AS stopped
 FROM backlink_opportunities p LEFT JOIN backlink_prospect_research r ON r.prospect_id=p.id WHERE p.own_domain=? ORDER BY p.referring_domain LIMIT ? OFFSET ?`).bind(own,PAGE,offset).all();
 const rows=[],pairs=[];
 for(const p of result.results??[]){
 const r=JSON.parse(p.research_json??"{}")??{},from=publicUrl(r.acquired_source_url,p.referring_domain),to=publicUrl(r.acquired_target_url,own,{httpsOnly:false});
 const compatible=Boolean(from&&to&&!new URL(from).search);
 const row={referring_domain:p.referring_domain,status:p.status,quality_score:p.quality_score,relevance_score:p.relevance_score,stop_contact:Boolean(p.stopped),compatible_pair:compatible,source_url:compatible?from:null,target_url:compatible?to:null,summary:null};
 rows.push(row);if(compatible)pairs.push({row,id:p.id});
 }
 // At most 25 bounded queries in one batch; exact current pair only.
 if(pairs.length){
 const data=await db.batch(pairs.map(({row,id})=>db.prepare("SELECT checked_at,outcome,http_status,reason,attributes_json FROM backlink_link_observations WHERE prospect_id=? AND source_url=? AND target_url=? ORDER BY checked_at DESC,id DESC LIMIT 100").bind(id,row.source_url,row.target_url)));
 for(let i=0;i<pairs.length;i++)pairs[i].row.summary=summarizeLinkObservations((data[i].results??[]).map(({attributes_json,...x})=>({...x,attributes:JSON.parse(attributes_json)})));
 }
 // Require observation schema even if no eligible pair.
 else await db.prepare("SELECT id FROM backlink_link_observations WHERE prospect_id=? LIMIT 1").bind(-1).first();
 for(const row of rows)row.recovery=classifyRecovery({summary:row.summary,savedUrls:row.compatible_pair,stopContact:row.stop_contact,quality:row.quality_score,relevance:row.relevance_score});
 return gscJson({ok:true,data:{own_domain:own,all_site:{...totals,...outreachRates(totals)},current_page:pageMetrics(rows),rows,offset,limit:PAGE,has_next:offset+rows.length<Number(totals.saved_domains),roi:{status:"not_measured",acquisition_cost:null,referral_sessions:null,qualified_leads:null,revenue:null,note:"No complete cost ledger or attributed referral/conversion data. No ROI claim."}},meta});
 }catch{return fail("ANALYTICS_UNAVAILABLE","Backlink analytics needs migrations 0030 and 0031; no external requests made.",503);}
}
