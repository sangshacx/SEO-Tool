import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {normalizeBacklinkDomain,isValidBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
const meta={provider_requests:0,actual_cost_usd:0};
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta},status);
const types=["contacted","follow_up","replied","declined","accepted","stop_contact"],channels=["email","contact_form","platform","other"];
export async function handle(request,env,write){
 const denied=requireGscAccess(request);if(denied)return denied;if(!env?.DB)return fail("DB_MISSING","Storage unavailable.",503);
 let b;try{if(write){if(!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415);b=await readBoundedJson(request,{maxBytes:8192});if(!b||Object.keys(b).some(k=>!["own_domain","referring_domain","client_event_id","event_type","channel","event_date","evidence_note"].includes(k)))throw Error();}else b=Object.fromEntries(new URL(request.url).searchParams);}catch{return fail("INVALID_INPUT","Invalid request.",400);}
 const own=normalizeBacklinkDomain(b.own_domain),source=normalizeBacklinkDomain(b.referring_domain);
 if(!isValidBacklinkDomain(own)||!isValidBacklinkDomain(source)||own===source)return fail("INVALID_DOMAIN","Choose managed site and saved prospect.",400);
 try{
 const p=await env.DB.prepare("SELECT p.id FROM backlink_opportunities p JOIN site_profiles s ON s.domain=p.own_domain WHERE p.own_domain=? AND p.referring_domain=?").bind(own,source).first();if(!p)return fail("PROSPECT_NOT_FOUND","Save prospect first.",404);
 if(write){
 const d=typeof b.event_date==="string"?new Date(b.event_date+"T00:00:00Z"):new Date(NaN),note=typeof b.evidence_note==="string"?b.evidence_note.trim():"";
 if(!/^[0-9a-f-]{36}$/i.test(b.client_event_id??"")||!types.includes(b.event_type)||!channels.includes(b.channel)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==b.event_date||b.event_date>new Date().toISOString().slice(0,10)||!note||note.length>1000)return fail("INVALID_EVENT","Provide actual event, date, channel and concise evidence note.",400);
 const stop=await env.DB.prepare("SELECT id FROM backlink_outreach_events WHERE prospect_id=? AND event_type='stop_contact' LIMIT 1").bind(p.id).first();
 if(stop&&["contacted","follow_up"].includes(b.event_type))return fail("CONTACT_STOPPED","Stop-contact recorded; no new outreach should be logged.",409);
 await env.DB.prepare("INSERT OR IGNORE INTO backlink_outreach_events(prospect_id,client_event_id,event_type,channel,event_date,evidence_note,created_at) VALUES(?,?,?,?,?,?,?)").bind(p.id,b.client_event_id,b.event_type,b.channel,b.event_date,note,new Date().toISOString()).run();
 }
 const result=await env.DB.prepare("SELECT event_type,channel,event_date,evidence_note,created_at FROM backlink_outreach_events WHERE prospect_id=? ORDER BY event_date DESC,id DESC LIMIT 100").bind(p.id).all();
 const counts=await env.DB.prepare("SELECT event_type,COUNT(*) AS count FROM backlink_outreach_events WHERE prospect_id=? GROUP BY event_type").bind(p.id).all();
 const totals=Object.fromEntries((counts.results??[]).map(x=>[x.event_type,Number(x.count)]));
 return gscJson({ok:true,data:{rows:result.results??[],totals,stop_contact:!!totals.stop_contact,limit:100,note:"Manually reported events; acceptance is not a verified backlink. No message was sent by this tool."},meta});
 }catch{return fail("OUTREACH_STORAGE_UNAVAILABLE","Apply migration 0031 before recording outreach.",503);}
}
export const onRequestGet=({request,env})=>handle(request,env,false);
export const onRequestPost=({request,env})=>handle(request,env,true);
