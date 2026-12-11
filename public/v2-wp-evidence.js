import {inspectPastedHtml} from "./v2-page-evidence.js";
const plain=(s,doc=globalThis.document)=>{const t=doc.createElement("template");t.innerHTML=String(s??"");return (t.content.textContent??"").replace(/\s+/g," ").trim();};
const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
const tokens=s=>new Set(norm(s).match(/[\p{L}\p{N}]{2,}/gu)??[]);
function publicPage(value,domain){
 let u;try{u=new URL(value);}catch{return null;}
 const host=u.hostname.toLowerCase(),d=String(domain??"").toLowerCase().replace(/^www\./,"");
 if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)||/\.(?:local|internal|localhost|test|invalid|onion)$/.test(d))return null;
 if(u.protocol!=="https:"||u.username||u.password||u.port||!(host===d||host==="www."+d))return null;
 u.hash="";return u;
}
function samePage(a,b){return a&&b&&a.origin===b.origin&&a.pathname.replace(/\/+$/,"")===b.pathname.replace(/\/+$/,"")&&a.search===b.search;}
function records(value,domain,doc){
 if(!Array.isArray(value)||value.length>100)throw Error("Import an array of up to 100 published WordPress REST records.");
 return value.flatMap(r=>{
   const url=publicPage(r?.link,domain);
   if(!url||r.status!=="publish"||!Number.isInteger(r.id))return [];
   const content=typeof r.content?.rendered==="string"&&!r.content.protected&&r.content.rendered.length<=500000?r.content.rendered:null;
   const title=plain(r.title?.rendered,doc).slice(0,300);
   return [{id:r.id,url:url.href,title,modified:r.modified_gmt??r.modified??null,content}];
 });
}
export function importPublicWpRecords(json,domain,doc=globalThis.document){
 if(typeof json!=="string"||json.length>2000000)throw Error("Maximum import size 2 million characters.");
 return records(JSON.parse(json),domain,doc);
}
async function readBoundedJson(response){
 if(!response.ok)throw Error("Public WordPress REST API unavailable (HTTP "+response.status+").");
 const reader=response.body?.getReader();if(!reader)throw Error("No response body.");
 const decoder=new TextDecoder();let total=0,raw="";
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2000000){await reader.cancel();throw Error("Public REST response exceeded 2 MB.");}raw+=decoder.decode(value,{stream:true});}
 return JSON.parse(raw+decoder.decode());
}
export async function readPublicWpEvidence({domain,page,keyword,fetcher=globalThis.fetch,doc=globalThis.document}){
 const u=publicPage(page,domain);if(!u)throw Error("Use an HTTPS page on the selected website (root or www only).");
 const slug=u.pathname.split("/").filter(Boolean).at(-1);
 if(!slug)throw Error("Homepage mapping is not inferred; import its published REST record instead.");
 const read=async(type,params)=>{
   const endpoint=new URL("/wp-json/wp/v2/"+type,u.origin);
   for(const [k,v] of Object.entries(params))endpoint.searchParams.set(k,v);
   const r=await fetcher(endpoint.href,{method:"GET",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-store",signal:AbortSignal.timeout(15000)});
   return records(await readBoundedJson(r),domain,doc);
 };
 const query={slug:decodeURIComponent(slug),status:"publish",per_page:"10",_fields:"id,link,status,title,content,modified,modified_gmt"};
 const found=await Promise.allSettled(["pages","posts"].map(type=>read(type,query)));
 const matches=found.flatMap(r=>r.status==="fulfilled"?r.value:[]).filter(r=>samePage(publicPage(r.url,domain),u)&&r.content!==null);
 if(matches.length!==1)throw Error("No unique published page/post with matching URL and rendered body. REST may be restricted, redirected, or blocked by CORS. Import a published record or paste HTML.");
 const search=String(keyword??"").trim().slice(0,80);
 const candidates=search?await Promise.allSettled(["pages","posts"].map(type=>read(type,{search,status:"publish",per_page:"20",_fields:"id,link,status,title,modified,modified_gmt"}))):[];
 return {records:[matches[0],...candidates.flatMap(r=>r.status==="fulfilled"?r.value:[])],catalog_partial:!search||candidates.some(r=>r.status!=="fulfilled"),source:"public_wordpress_rest"};
}
export function buildWpBrief({domain,page,keyword,records,source="imported_public_wp_records",catalog_partial=true,doc=globalThis.document}){
 const url=publicPage(page,domain);if(!url)throw Error("Page must belong to the selected website.");
 const matched=records.filter(r=>samePage(publicPage(r.url,domain),url)&&r.content!==null);
 if(matched.length!==1)throw Error("A unique matching published record with content.rendered is required.");
 const own=matched[0],body=inspectPastedHtml(own.content,own.url,doc);
 // REST body is a fragment. Never infer missing head metadata from it.
 const linked=new Set(body.internal_links.map(v=>{const u=publicPage(v,domain);return u?u.href.replace(/\/+$/,""):v;}));
 const queryTerms=tokens(keyword),seen=new Set();
 const candidates=records.flatMap(r=>{
   const u=publicPage(r.url,domain);if(!u||samePage(u,url)||seen.has(u.href)||!r.title)return [];
   seen.add(u.href);const overlap=[...tokens(r.title)].filter(t=>queryTerms.has(t));
   return overlap.length?[{url:r.url,title:r.title,matched_terms:overlap,already_observed_in_body:linked.has(u.href.replace(/\/+$/,""))}]:[];
 }).sort((a,b)=>b.matched_terms.length-a.matched_terms.length||a.url.localeCompare(b.url)).slice(0,15);
 return {version:"wp-evidence-brief-v0.8.2",source,page:own.url,keyword,wordpress_title:own.title,modified:own.modified,
  body_headings:body.headings,body_heading_count:body.heading_count,body_images:body.images,body_internal_link_count:body.internal_link_count,
  observed_review_flags:body.flags.filter(s=>!/(title|meta description|canonical|hreflang|noindex)/i.test(s)),
  internal_link_candidates:candidates,catalog_partial,
  brief:{existing_structure:body.headings.map(h=>h.text).filter(Boolean),review_tasks:[
   {task:"Verify main content heading and accessibility in rendered page",evidence:"Observed body headings; theme heading not included."},
   {task:"Review image alternatives in context",evidence:"Observed body images: "+body.images.total+", missing alt: "+body.images.missing_alt+", empty alt: "+body.images.empty_alt+". Empty alt may be appropriate for decoration."},
   ...candidates.filter(x=>!x.already_observed_in_body).map(x=>({task:"Review whether this link helps the reader",evidence:x.url+" · title token matches: "+x.matched_terms.join(", ")}))
  ],unverified:["search intent","semantic content gap","full-page head/canonical/hreflang","Google index status","performance","actual business value"]},
  note:"Published REST body fragment and sampled site directory only. Title overlap is a candidate, not semantic relevance. No automatic write, no paid SEO request."};
}
