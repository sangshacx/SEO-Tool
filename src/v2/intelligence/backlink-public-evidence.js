import {isValidBacklinkDomain} from "../backlinks/domain.js";
const blocked=/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example|onion)$/i;
export function publicUrl(value,domain,{sameDomain=true,httpsOnly=true}={}){
 try{const u=new URL(value);if(!(httpsOnly?u.protocol==="https:":["https:","http:"].includes(u.protocol))||u.username||u.password||u.port||!isValidBacklinkDomain(u.hostname)||blocked.test(u.hostname))return null;
 if(sameDomain&&u.hostname!==domain&&u.hostname!=="www."+domain)return null;
 u.hash="";return u.href;}catch{return null;}
}
const rules=[
 ["guest_article",/\b(?:write for us|guest post|submit (?:an |your )?article|contributor guidelines|write-for-us|guest-post|submit-article)\b/i],
 ["directory",/\b(?:submit (?:a |your )?(?:listing|business|company)|add (?:your )?(?:business|listing)|supplier registration|add-listing|submit-listing|add-business)\b/i],
 ["association",/\b(?:become a member|membership application|join us|membership-application)\b/i],
 ["partner",/\b(?:become a partner|partner program|dealer application|become-a-partner)\b/i],
 ["resource",/\b(?:suggest a resource|submit a resource|submit-resource)\b/i],
 ["contact",/\b(?:contact us|contact the editor|contact|editorial inquiries)\b/i],
 ["registration",/\b(?:register|registration|sign up|sign-up|signup)\b/i]
];
function resolved(raw,base){try{return new URL(raw,base).href;}catch{return null;}}
export function assessAnchors({anchors,baseHref,pageUrl,domain,targetUrl=null}){
 const base=baseHref?resolved(baseHref,pageUrl):pageUrl;
 if(!base)return {status:"unavailable",reason:"invalid_base",rows:[]};
 const candidates=new Map(),matches=[];
 const target=targetUrl?publicUrl(targetUrl,null,{sameDomain:false,httpsOnly:false}):null;
 for(const a of anchors){
  if(typeof a.href!=="string"||!a.href.trim())continue;
  const raw=resolved(a.href,base);
  if(!raw)continue;
  const text=String(a.text??"").replace(/\s+/g," ").trim().slice(0,240);
  if(target){
   const href=publicUrl(raw,null,{sameDomain:false,httpsOnly:false});
   if(href!==target)continue;
   const rel=String(a.rel??"").toLowerCase().split(/\s+/).filter(Boolean).slice(0,20);
   if(matches.length<20)matches.push({url:href,anchor:text,rel,nofollow:rel.includes("nofollow"),sponsored:rel.includes("sponsored"),ugc:rel.includes("ugc")});
  }else{
   const href=publicUrl(raw,domain);
   if(!href||href===pageUrl)continue;
   let label=text+" "+String(a.label??"").slice(0,240);
   try{label+=" "+decodeURIComponent(new URL(href).pathname);}catch{}
   const rule=rules.find(([,r])=>r.test(label));if(!rule||candidates.has(href)||candidates.size>=20)continue;
   candidates.set(href,{url:href,channel:rule[0],anchor:text,source_page:pageUrl});
  }
 }
 return target?{status:matches.length?"static_anchor_observed":"not_observed_in_static_html",rows:matches}:{status:candidates.size?"entry_candidates":"no_entry_candidates_in_static_html",rows:[...candidates.values()]};
}
export async function parseStaticAnchors(html){
 if(typeof HTMLRewriter!=="function")throw Error("HTML_PARSER_UNAVAILABLE");
 const anchors=[];let active=null,baseHref=null,baseSeen=false,truncated=false;
 const rewriter=new HTMLRewriter().on("base[href]",{element(e){if(!baseSeen){baseSeen=true;baseHref=e.getAttribute("href");}}})
 .on("a[href]",{element(e){if(anchors.length>=4000){active=null;truncated=true;return;}
 const row={href:e.getAttribute("href"),rel:e.getAttribute("rel"),label:e.getAttribute("aria-label")??e.getAttribute("title"),text:""};anchors.push(row);active=row;e.onEndTag(()=>{if(active===row)active=null;});},text(t){if(active&&active.text.length<240)active.text=(active.text+t.text).slice(0,240);}});
 await rewriter.transform(new Response(html,{headers:{"content-type":"text/html; charset=utf-8"}})).arrayBuffer();
 return {anchors,baseHref,truncated};
}
export async function readPublicHtml(url,fetchImpl=fetch){
 try{
 const r=await fetchImpl(url,{method:"GET",redirect:"manual",headers:{Accept:"text/html,application/xhtml+xml","User-Agent":"SEO-Pro-BacklinkEvidence/1.0"},signal:AbortSignal.timeout(8000)});
 if(r.status>=300&&r.status<400){await r.body?.cancel();return {status:"unavailable",reason:"redirect_not_followed",http_status:r.status};}
 if(!r.ok){await r.body?.cancel();return {status:"unavailable",reason:"http_error",http_status:r.status};}
 if(!/text\/html|application\/xhtml\+xml/i.test(r.headers.get("content-type")??"")){await r.body?.cancel();return {status:"unavailable",reason:"not_html",http_status:r.status};}
 const max=512*1024;if(Number(r.headers.get("content-length")??0)>max){await r.body?.cancel();return {status:"unavailable",reason:"size_limit",http_status:r.status};}
 if(!r.body)return {status:"unavailable",reason:"empty_body",http_status:r.status};
 const reader=r.body.getReader();let total=0;const decoder=new TextDecoder();let html="";
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();return {status:"unavailable",reason:"size_limit",http_status:r.status};}html+=decoder.decode(value,{stream:true});}
 html+=decoder.decode();
 if(!html.trim()||/cf-chl-|challenge-platform|verify you are human|captcha/i.test(html.slice(0,16000)))return {status:"unavailable",reason:"possible_challenge_or_empty",http_status:r.status};
 return {status:"html",html,http_status:r.status};
 }catch{return {status:"unavailable",reason:"network_or_timeout"};}
}
