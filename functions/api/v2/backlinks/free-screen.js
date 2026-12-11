import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {normalizeBacklinkDomain,isValidBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {screenFreeProspect} from "../../../../src/v2/intelligence/backlink-free-screen.js";
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const meta={actual_cost_usd:0,provider_requests:0};
 const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta},status);
 const q=new URL(request.url).searchParams,own=normalizeBacklinkDomain(q.get("own_domain")),offset=Number(q.get("offset")??0);
 if(!isValidBacklinkDomain(own)||!Number.isSafeInteger(offset)||offset<0||offset>10000)return fail("INVALID_INPUT","Select managed site and valid offset.",400);
 if(!env?.DB)return fail("DB_MISSING","D1 required.",503);
 try{
 if(!await env.DB.prepare("SELECT id FROM site_profiles WHERE domain=?").bind(own).first())return fail("MANAGED_SITE_REQUIRED","Select a managed site.",409);
 const count=await env.DB.prepare("SELECT COUNT(*) AS n FROM backlink_opportunities WHERE own_domain=?").bind(own).first();
 const result=await env.DB.prepare("SELECT p.referring_domain,p.status,p.quality_score,p.relevance_score,p.outreach_recommendation,p.outreach_risk_types_json,r.research_json FROM backlink_opportunities p LEFT JOIN backlink_prospect_research r ON r.prospect_id=p.id WHERE p.own_domain=? ORDER BY p.referring_domain LIMIT 100 OFFSET ?").bind(own,offset).all();
 const rows=(result.results??[]).map(p=>{let r={},risks=null;try{r=JSON.parse(p.research_json??"{}")??{};risks=JSON.parse(p.outreach_risk_types_json??"null");}catch{}return {referring_domain:p.referring_domain,status:p.status,quality_score:p.quality_score,relevance_score:p.relevance_score,terms_url:r.evidence_url??null,terms_checked_date:r.terms_checked_date??null,...screenFreeProspect({...p,outreach_risk_types:risks},r)};});
 return gscJson({ok:true,data:{own_domain:own,rows,total:Number(count?.n??0),offset,has_next:offset+rows.length<Number(count?.n??0)},meta});
 }catch{return fail("SCREEN_UNAVAILABLE","Could not read saved research.",503);}
}
