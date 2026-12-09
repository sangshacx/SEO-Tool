import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {isValidBacklinkDomain,normalizeBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {normalizeResearch,emptyResearch,cachedChannelHints} from "../../../../src/v2/intelligence/backlink-prospect-research.js";
import {screenFreeProspect} from "../../../../src/v2/intelligence/backlink-free-screen.js";
const meta={actual_cost_usd:0,provider_requests:0};
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta},status);
async function handle(request,env,write){
 const denied=requireGscAccess(request);if(denied)return denied;if(!env?.DB)return fail("DB_MISSING","D1 required.",503);
 let b;try{if(write){if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return fail("INVALID_CONTENT_TYPE","JSON required.",415);b=await readBoundedJson(request,{maxBytes:24576});if(!b||Object.keys(b).some(k=>!["own_domain","referring_domain","research","expected_revision"].includes(k)))throw Error();}else{b=Object.fromEntries(new URL(request.url).searchParams);}}catch{return fail("INVALID_JSON","Invalid request.",400);}
 const own=normalizeBacklinkDomain(b?.own_domain),source=normalizeBacklinkDomain(b?.referring_domain);
 if(!isValidBacklinkDomain(own)||!isValidBacklinkDomain(source)||own===source)return fail("INVALID_DOMAINS","Choose valid domains.",400);
 let clean;if(write){try{if(!Number.isSafeInteger(b.expected_revision)||b.expected_revision<0)throw Error();clean=normalizeResearch(b.research,{source,own});}catch{return fail("INVALID_RESEARCH","Use matching-domain HTTP(S) URLs; known channel/cost/difficulty requires evidence URL and note; checked links require both URLs, date and note.",400);}}
 try{
 const prospect=await env.DB.prepare("SELECT p.id,p.quality_score,p.relevance_score,p.outreach_recommendation,p.outreach_risk_types_json FROM backlink_opportunities p JOIN site_profiles s ON s.domain=p.own_domain WHERE p.own_domain=? AND p.referring_domain=?").bind(own,source).first();
 if(!prospect)return fail("PROSPECT_NOT_FOUND","Save a prospect for a managed site first.",404);
 let risks=null;try{risks=JSON.parse(prospect.outreach_risk_types_json);}catch{}
 const screen=r=>screenFreeProspect({...prospect,outreach_risk_types:risks},r);
 if(write){
 const revision=b.expected_revision,at=new Date().toISOString(),j=JSON.stringify(clean);
 const stmt=revision===0?env.DB.prepare("INSERT OR IGNORE INTO backlink_prospect_research(prospect_id,research_json,revision,updated_at) VALUES(?,?,1,?)").bind(prospect.id,j,at):env.DB.prepare("UPDATE backlink_prospect_research SET research_json=?,revision=revision+1,updated_at=? WHERE prospect_id=? AND revision=?").bind(j,at,prospect.id,revision);
 const result=await stmt.run();if(Number(result.meta?.changes??0)!==1)return fail("RESEARCH_REVISION_CONFLICT","Another session changed the record. Reload before saving.",409);
 return gscJson({ok:true,data:{own_domain:own,referring_domain:source,research:clean,screening:screen(clean),revision:revision+1,updated_at:at},meta});
 }
 const r=await env.DB.prepare("SELECT research_json,revision,updated_at FROM backlink_prospect_research WHERE prospect_id=?").bind(prospect.id).first();
 let cached=null;try{cached=await env.CACHE?.get("v2:backlink-relevance-evidence:v1:"+source,"json");}catch{}
 return gscJson({ok:true,data:{own_domain:own,referring_domain:source,research:r?{...emptyResearch(),...JSON.parse(r.research_json)}:emptyResearch(),screening:screen(r?JSON.parse(r.research_json):{}),revision:r?.revision??0,updated_at:r?.updated_at??null,homepage_hints:cachedChannelHints(cached),hint_cached_at:cached?.fetched_at??null,note:"Hints from cached homepage are not confirmed entry points or permission. Saved information is manually reported, not verified by the tool."},meta});
 }catch{return fail("RESEARCH_STORAGE_UNAVAILABLE","Research storage unavailable. Apply migration 0028.",503);}
}
export const onRequestGet=({request,env})=>handle(request,env,false);
export const onRequestPost=({request,env})=>handle(request,env,true);
