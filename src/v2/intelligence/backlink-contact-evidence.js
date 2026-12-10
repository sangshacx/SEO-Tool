import {assessAnchors} from "./backlink-public-evidence.js";
// Only published role-address mailto links on the inspected page; no guessed or personal addresses.
export function contactEvidence({anchors,baseHref,pageUrl,domain}){
 const found=new Map();
 const role=/^(?:info|contact|editor|editorial|submissions|press|media|partnerships|partners|membership|sales|marketing|support|enquiries|inquiries|office|business|listing|listings)(?:[._-][a-z]{2,8})?$/i;
 for(const a of anchors??[]){
  if(typeof a.href!=="string"||!/^mailto:/i.test(a.href))continue;
  let email;try{email=decodeURIComponent(a.href.slice(7).split("?")[0]).trim().toLowerCase();}catch{continue;}
  const m=email.match(/^([a-z0-9._-]+)@([a-z0-9.-]+)$/i);
  if(!m||!role.test(m[1])||!(m[2]===domain||m[2].endsWith("."+domain))||email.length>254)continue;
  if(found.size<20)found.set(email,{kind:"published_role_mailto",email,source_page:pageUrl,anchor:String(a.text??"").slice(0,240)});
 }
 const links=assessAnchors({anchors,baseHref,pageUrl,domain}).rows.filter(x=>["contact","registration","guest_article","directory","association","partner","resource"].includes(x.channel)).map(x=>({...x,kind:"contact_or_entry_link"}));
 const rows=[...found.values(),...links].slice(0,30);
 return {status:rows.length?"contact_clues":"no_contact_clues",rows,note:"Published role mailbox or link on one static page. Not verified deliverable, not consent to contact, no guessed addresses or form submissions."};
}
