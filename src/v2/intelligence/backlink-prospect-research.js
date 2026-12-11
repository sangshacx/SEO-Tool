export const CHANNELS=["unknown","directory","guest_article","editorial","association","partner","resource","other"];
export const COSTS=["unknown","free","paid","mixed"];
export const DIFFICULTIES=["unknown","low","medium","high"];
export const LINK_STATES=["unknown","observed","not_found"];
const fail=()=>{throw Error("INVALID_RESEARCH");};
const bounded=(v,n)=>{if(typeof v!=="string"||v.length>n)return fail();return v.trim();};
function onDomain(value,domain){
 const raw=bounded(value,2048);if(!raw)return "";
 try{const u=new URL(raw);if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.port)return fail();if(u.hostname!==domain&&!u.hostname.endsWith("."+domain))return fail();return u.href;}catch{return fail();}
}
const choice=(v,options)=>options.includes(v)?v:fail();
export const emptyResearch=()=>({channel:"unknown",cost:"unknown",difficulty:"unknown",entry_url:"",contact_url:"",evidence_url:"",evidence_note:"",acquired_source_url:"",acquired_target_url:"",link_state:"unknown",checked_date:"",fee_scope:"unknown",website_link_terms:"unknown",eligibility:"unknown",terms_checked_date:"",terms_quote:""});
export function normalizeResearch(input,{source,own,now=new Date()}){
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(emptyResearch(),k)))return fail();
 const v={...emptyResearch(),...input};
 const r={channel:choice(v.channel,CHANNELS),cost:choice(v.cost,COSTS),difficulty:choice(v.difficulty,DIFFICULTIES),
 entry_url:onDomain(v.entry_url,source),contact_url:onDomain(v.contact_url,source),evidence_url:onDomain(v.evidence_url,source),
 evidence_note:bounded(v.evidence_note,2000),acquired_source_url:onDomain(v.acquired_source_url,source),acquired_target_url:onDomain(v.acquired_target_url,own),
 link_state:choice(v.link_state,LINK_STATES),checked_date:bounded(v.checked_date,10),fee_scope:choice(v.fee_scope,["unknown","registration_only","basic_listing","publication","membership","other"]),website_link_terms:choice(v.website_link_terms,["unknown","permitted_in_free_tier","paid_only","not_permitted"]),eligibility:choice(v.eligibility,["unknown","eligible","not_eligible"]),terms_checked_date:bounded(v.terms_checked_date,10),terms_quote:bounded(v.terms_quote,1200)};
 if((r.channel!=="unknown"||r.cost!=="unknown"||r.difficulty!=="unknown")&&(!r.evidence_url||!r.evidence_note))return fail();
 if(r.checked_date){const d=new Date(r.checked_date+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(r.checked_date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==r.checked_date||r.checked_date>now.toISOString().slice(0,10))return fail();}
 if(r.terms_checked_date){const d=new Date(r.terms_checked_date+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(r.terms_checked_date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==r.terms_checked_date||r.terms_checked_date>now.toISOString().slice(0,10))return fail();}
 if((r.fee_scope!=="unknown"||r.website_link_terms!=="unknown"||r.eligibility!=="unknown")&&(!r.evidence_url||!r.terms_quote||!r.terms_checked_date||!r.evidence_note))return fail();
 if(r.link_state!=="unknown"&&(!r.acquired_source_url||!r.acquired_target_url||!r.checked_date||!r.evidence_note))return fail();
 return r;
}
// These are phrase hints from an already cached public homepage. No inferred URLs, cost, or approval.
export function cachedChannelHints(e){
 if(!e||e.unavailable_reason)return [];
 const s=[e.title,e.description,e.text].filter(x=>typeof x==="string").join(" ").slice(0,13000);
 const tests=[["directory",/\b(?:submit (?:a |your )?(?:listing|business|company)|add (?:your )?(?:business|listing)|business directory|supplier directory)\b/i],["guest_article",/\b(?:write for us|submit (?:an |your )?article|guest post|contributor guidelines)\b/i],["association",/\b(?:become a member|membership application|member directory)\b/i],["partner",/\b(?:become a partner|partner program|dealer application)\b/i],["resource",/\b(?:suggest a resource|submit a resource)\b/i],["contact",/\b(?:contact us|contact the editor|editorial inquiries)\b/i]];
 return tests.flatMap(([channel,re])=>{const m=s.match(re);return m?[{channel,phrase:m[0]}]:[];});
}
