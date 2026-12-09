import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {readBoundedJson} from "../../../../src/v2/providers/bounded-json.js";
import {isValidBacklinkDomain,normalizeBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {publicUrl,assessAnchors,parseStaticAnchors,readPublicHtml} from "../../../../src/v2/intelligence/backlink-public-evidence.js";
import {feeEvidence,parseFeeBlocks} from "../../../../src/v2/intelligence/backlink-fee-evidence.js";
import {saveLinkObservation} from "../../../../src/v2/intelligence/backlink-link-monitor.js";
import {contactEvidence} from "../../../../src/v2/intelligence/backlink-contact-evidence.js";
const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta:{actual_cost_usd:0,provider_requests:0}},status);
const reply=(data,cached,webRequests)=>gscJson({ok:true,data,meta:{cached,web_requests:webRequests,actual_cost_usd:0,provider_requests:0}});
export async function onRequestPost({request,env,data={}}){
 const denied=requireGscAccess(request);if(denied)return denied;
 if(!env?.DB||!env?.CACHE)return fail("BINDINGS_MISSING","Storage required.",503);
 let b;try{b=await readBoundedJson(request,{maxBytes:4096});if(!b||Object.keys(b).some(k=>!["own_domain","referring_domain","mode","allow_public_fetch"].includes(k)))throw Error();}catch{return fail("INVALID_JSON","Invalid input.",400);}
 const own=normalizeBacklinkDomain(b.own_domain),source=normalizeBacklinkDomain(b.referring_domain),mode=b.mode;
 if(!isValidBacklinkDomain(own)||!isValidBacklinkDomain(source)||own===source||!["discover","verify","price","contact"].includes(mode))return fail("INVALID_INPUT","Choose saved prospect and mode.",400);
 try{
 const p=await env.DB.prepare("SELECT p.id,r.research_json FROM backlink_opportunities p JOIN site_profiles s ON s.domain=p.own_domain LEFT JOIN backlink_prospect_research r ON r.prospect_id=p.id WHERE p.own_domain=? AND p.referring_domain=?").bind(own,source).first();
 if(!p)return fail("PROSPECT_NOT_FOUND","Save prospect first.",404);
 const saved=p.research_json?JSON.parse(p.research_json):{};
 const pageUrl=publicUrl(mode==="discover"?"https://"+source+"/":mode==="price"?saved.entry_url:mode==="contact"?(saved.contact_url||"https://"+source+"/"):saved.acquired_source_url,source);
 const target=mode==="verify"?publicUrl(saved.acquired_target_url,own,{httpsOnly:false}):null;
 if(!pageUrl||(mode==="verify"&&!target))return fail("SAVED_URL_REQUIRED","Save valid HTTPS entry URL for fee checks, or source and target URLs for link checks (root or www host only).",400);
 // No fetch of URL queries, fragments, arbitrary subdomains, or redirect destinations.
 if(new URL(pageUrl).search)return fail("SOURCE_QUERY_NOT_SUPPORTED","Source URL query strings require manual review.",400);
 const key="v2:backlink-public-evidence:v1:"+await (async()=>{const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([own,source,mode,pageUrl,target])));return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,"0")).join("");})();
 const cached=await env.CACHE.get(key,"json");if(cached)return reply(cached,true,0);
 if(b.allow_public_fetch!==true)return reply({status:"no_cache",rows:[],page_url:pageUrl,target_url:target},false,0);
 // Live fetch restricted to this audited Pages preview; production release requires separate review.
 if(new URL(request.url).hostname!=="audit-opportunities-v05.seo-tool-dme.pages.dev"&&data.testPreview!==true)return fail("PREVIEW_ONLY","Live public checks only on verified preview alias.",403);
 if(mode==="verify"){try{await env.DB.prepare("SELECT id FROM backlink_link_observations WHERE prospect_id=? LIMIT 1").bind(p.id).first();}catch{return fail("HISTORY_UNAVAILABLE","Apply migration 0030 before live link checks.",503);}}
 const result=await readPublicHtml(pageUrl,data.fetchImpl??fetch);
 let evidence;
 if(result.status==="html"){
  try{if(mode==="price"){evidence=feeEvidence(await (data.parseFeeImpl??parseFeeBlocks)(result.html));}else{const parsed=await (data.parseImpl??parseStaticAnchors)(result.html);
  evidence=mode==="contact"?contactEvidence({...parsed,pageUrl,domain:source}):assessAnchors({...parsed,pageUrl,domain:source,targetUrl:target});
  if(parsed.truncated&&evidence.status!=="static_anchor_observed"&&evidence.status!=="entry_candidates"&&evidence.status!=="contact_clues")evidence={status:"unavailable",reason:"anchor_limit",rows:[]};}
  }catch{evidence={status:"unavailable",reason:"parse_failed",rows:[]};}
 }else evidence={status:"unavailable",reason:result.reason,rows:[]};
 const record={...evidence,page_url:pageUrl,target_url:target,http_status:result.http_status??null,checked_at:new Date().toISOString(),note:"One static public HTML page; no JavaScript rendering, no submission, no permission/cost guarantee, no automatic lost-link decision."};
 if(mode==="verify"){try{await saveLinkObservation(env.DB,p.id,record);record.history_saved=true;}catch{record.history_saved=false;}}
 // Cache successful observations for 24h; transient failures for 5 minutes.
 try{await env.CACHE.put(key,JSON.stringify(record),{expirationTtl:record.status==="unavailable"?300:86400});}catch{}
 return reply(record,false,1);
 }catch{return fail("PUBLIC_EVIDENCE_UNAVAILABLE","Could not read or check public evidence.",503);}
}
