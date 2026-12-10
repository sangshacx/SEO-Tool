import {summarizeLinkObservations} from "./backlink-link-monitor.js";
export function outreachRates(counts){
 const contacted=Number(counts.contacted_domains??0),replied=Number(counts.contacted_with_reply??0),accepted=Number(counts.contacted_with_acceptance??0);
 const pct=(n,d)=>d>0?Math.round(n/d*1000)/10:null;
 return {reply_rate_pct:pct(replied,contacted),acceptance_rate_pct:pct(accepted,contacted),note:"All-time distinct referring domains with a manually logged contact and a reply/acceptance on or after the first logged contact; not a cohort-adjusted conversion rate."};
}
export function classifyRecovery({summary,savedUrls,stopContact,quality,relevance,now=new Date()}){
 if(!savedUrls)return {action:"save_url_pair",reason:"No compatible saved source/target URL pair."};
 if(!summary||summary.state==="not_checked")return {action:"initial_check",reason:"No independent observation for this URL pair."};
 const age=(now.getTime()-Date.parse(summary.last_checked_at))/86400000;
 if(summary.state==="unavailable")return {action:"access_review",reason:"Access failure is not loss; inspect source page manually."};
 if(summary.state==="not_yet_observed")return {action:"verify_claim",reason:"No previous observed link in retained sample; do not call it lost."};
 if(summary.state==="recheck_required")return {action:"recheck",reason:"One negative observation; verify again later."};
 if(summary.state==="possible_loss_review"){
  if(stopContact)return {action:"manual_review_no_contact",reason:"Stop-contact recorded; review internally without outreach."};
  if(!Number.isFinite(age)||age>=7)return {action:"recheck_stale",reason:"Negative evidence is stale; recheck before considering contact."};
  if(typeof quality!=="number"||quality<70||typeof relevance!=="number"||relevance<60)return {action:"review_value",reason:"Loss suspected; quality or relevance insufficient or unknown."};
  return {action:"reclamation_review",reason:"Previously observed, repeated recent negative checks; confirm manually before contacting."};
 }
 if(summary.anchor_or_rel_changed)return {action:"attribute_review",reason:"Anchor or rel attributes changed; no assumption of ranking loss."};
 if(summary.reobserved_after_negative)return {action:"reobserved",reason:"Link observed after previous negative check."};
 return {action:summary.due_for_review?"routine_recheck":"monitor",reason:summary.due_for_review?"Suggested seven-day review due.":"Recently observed."};
}
export function pageMetrics(rows){
 const counts={saved:rows.length,compatible_pair:0,ever_observed_in_sample:0,latest_observed:0,possible_loss:0,unavailable:0,not_checked:0,manual_won:0,manual_won_without_observation:0};
 for(const r of rows){const s=r.summary;if(r.compatible_pair)counts.compatible_pair++;if(s?.last_observed_at)counts.ever_observed_in_sample++;if(s?.state==="observed")counts.latest_observed++;if(s?.state==="possible_loss_review")counts.possible_loss++;if(s?.state==="unavailable")counts.unavailable++;if(!s||s.state==="not_checked")counts.not_checked++;if(r.status==="won"){counts.manual_won++;if(s?.state!=="observed")counts.manual_won_without_observation++;}}
 return counts;
}
