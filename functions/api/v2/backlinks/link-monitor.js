import {requireGscAccess,gscJson} from "../../../../src/v2/gsc/http.js";
import {normalizeBacklinkDomain,isValidBacklinkDomain} from "../../../../src/v2/backlinks/domain.js";
import {publicUrl} from "../../../../src/v2/intelligence/backlink-public-evidence.js";
import {readLinkObservations,summarizeLinkObservations} from "../../../../src/v2/intelligence/backlink-link-monitor.js";
export async function onRequestGet({request,env}){
 const denied=requireGscAccess(request);if(denied)return denied;
 const meta={provider_requests:0,actual_cost_usd:0};
 const fail=(code,message,status)=>gscJson({ok:false,error:{code,message},meta},status);
 const q=new URL(request.url).searchParams,own=normalizeBacklinkDomain(q.get("own_domain")),source=normalizeBacklinkDomain(q.get("referring_domain"));
 if(!isValidBacklinkDomain(own)||!isValidBacklinkDomain(source)||own===source)return fail("INVALID_INPUT","Choose valid domains.",400);
 if(!env?.DB)return fail("DB_MISSING","Storage unavailable.",503);
 try{
 const p=await env.DB.prepare("SELECT p.id,r.research_json FROM backlink_opportunities p JOIN site_profiles s ON s.domain=p.own_domain LEFT JOIN backlink_prospect_research r ON r.prospect_id=p.id WHERE p.own_domain=? AND p.referring_domain=?").bind(own,source).first();
 if(!p)return fail("PROSPECT_NOT_FOUND","Save prospect first.",404);
 const r=JSON.parse(p.research_json??"{}"),from=publicUrl(r.acquired_source_url,source),to=publicUrl(r.acquired_target_url,own,{httpsOnly:false});
 if(!from||!to||new URL(from).search)return fail("SAVED_URL_REQUIRED","Save valid source and target URLs first.",400);
 const rows=await readLinkObservations(env.DB,p.id,from,to);
 return gscJson({ok:true,data:{source_url:from,target_url:to,summary:summarizeLinkObservations(rows),rows,limit:100},meta});
 }catch{return fail("HISTORY_UNAVAILABLE","Observation history unavailable; migration 0030 required.",503);}
}
