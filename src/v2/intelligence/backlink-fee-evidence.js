// Quote-only fee evidence; never returns confirmed free or confirmed paid.
const patterns=[
 ["pricing_on_request",/\b(?:contact us for (?:pricing|rates|a quote)|pricing (?:on|upon) request|request a quote)\b/i],
 ["membership_fee_clue",/\b(?:premium membership|annual membership|membership dues)\b/i],
 ["website_field_clue",/\b(?:website link|link to your (?:own )?website|add your website|website URL)\b/i],
 ["free_profile_claim",/\b(?:free (?:company |business |supplier )?profile|listing is free|list your business for free|company profile at no cost)\b/i],
 ["free_registration",/\b(?:free (?:registration|account|sign[- ]?up|trial)|register for free|sign up for free|create a free account)\b/i],
 ["free_listing_claim",/\b(?:free (?:business |company |supplier |basic )?listing|list your (?:business|company) for free|submit (?:your |a )?(?:listing|article|guest post) for free|no (?:listing|publication|submission) fee)\b/i],
 ["fee_claim",/\b(?:(?:listing|submission|publication|placement|membership|sponsorship|advertising) (?:fee|price|cost|rates?|plans?)|paid (?:listing|placement|submission|guest post|membership)|sponsored (?:post|placement|listing))\b/i],
 ["price_literal",/(?:US\$|USD\s*|EUR\s*|GBP\s*|[$€£])\s*\d[\d,.]*(?:\s*(?:\/|per)\s*(?:month|year|listing|article|post))?/i]
];
export function feeEvidence(blocks){
 const rows=[];const seen=new Set();
 for(const block of blocks??[]){
  const s=String(block??"").replace(/\s+/g," ").trim().slice(0,600);if(!s||seen.has(s))continue;seen.add(s);
  const kinds=patterns.filter(([,re])=>re.test(s)).map(([k])=>k);
  if(kinds.length&&rows.length<20)rows.push({quote:s,kinds});
 }
 return {status:rows.length?"fee_text_clues":"no_fee_text_evidence",cost:"unknown",rows,note:"Quoted static page text only. Free account, free trial, membership or a general price do not establish the cost of publishing a backlink. Confirm eligibility and link terms separately."};
}
export async function parseFeeBlocks(html){
 if(typeof HTMLRewriter!=="function")throw Error("HTML_PARSER_UNAVAILABLE");
 const blocks=[];let active=null;
 const rewriter=new HTMLRewriter().on("p,li,h1,h2,h3,h4,td,button,label",{element(e){if(blocks.length>=500){active=null;return;}const row={text:""};blocks.push(row);active=row;e.onEndTag(()=>{if(active===row)active=null;});},text(t){if(active&&active.text.length<600)active.text=(active.text+t.text).slice(0,600);}});
 await rewriter.transform(new Response(html,{headers:{"content-type":"text/html; charset=utf-8"}})).arrayBuffer();
 return blocks.map(x=>x.text);
}
