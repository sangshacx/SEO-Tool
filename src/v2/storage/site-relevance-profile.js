import {normalizeRelevanceProfile} from "../intelligence/site-relevance.js";
export async function readSiteRelevance(db,siteId){
 const r=await db.prepare("SELECT profile_json,revision,updated_at FROM seo_site_relevance_profiles WHERE site_profile_id=?").bind(siteId).first();
 return r?{profile:normalizeRelevanceProfile(JSON.parse(r.profile_json)),revision:Number(r.revision),updated_at:r.updated_at}:{profile:normalizeRelevanceProfile(null),revision:0,updated_at:null};
}
export async function saveSiteRelevance(db,{siteId,profile,expectedRevision}){
 const clean=normalizeRelevanceProfile(profile);
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Object.assign(Error("INVALID_REVISION"),{httpStatus:400});
 const at=new Date().toISOString(),json=JSON.stringify(clean);
 const statement=expectedRevision===0?db.prepare("INSERT OR IGNORE INTO seo_site_relevance_profiles(site_profile_id,profile_json,revision,updated_at) VALUES(?,?,1,?)").bind(siteId,json,at):db.prepare("UPDATE seo_site_relevance_profiles SET profile_json=?,revision=revision+1,updated_at=? WHERE site_profile_id=? AND revision=?").bind(json,at,siteId,expectedRevision);
 const result=await statement.run();
 if(Number(result.meta?.changes??0)!==1)throw Object.assign(Error("RELEVANCE_REVISION_CONFLICT"),{httpStatus:409});
 return {profile:clean,revision:expectedRevision+1,updated_at:at};
}
