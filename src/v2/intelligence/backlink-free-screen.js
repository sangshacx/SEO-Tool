// Manual review gates, not Google's quality score or a prediction of approval.
export function screenFreeProspect(prospect,research={},now=new Date()){
 const r=research??{},age=(now.getTime()-Date.parse(String(r.terms_checked_date??"")+"T00:00:00Z"))/86400000;
 const fresh=Number.isFinite(age)&&age>=0&&age<=90;
 const evidence=Boolean(r.evidence_url&&r.terms_quote&&r.evidence_note&&fresh);
 const hasFreeTier=["free","mixed"].includes(r.cost)&&["basic_listing","publication"].includes(r.fee_scope);
 const checks={terms_evidence:evidence,free_publication_tier:hasFreeTier,website_link_in_free_tier:r.website_link_terms==="permitted_in_free_tier",supplier_eligibility:r.eligibility==="eligible",topic_match:typeof prospect.relevance_score==="number"&&prospect.relevance_score>=60,quality_signal:typeof prospect.quality_score==="number"&&prospect.quality_score>=70,review_risk:!Array.isArray(prospect.outreach_risk_types)||prospect.outreach_risk_types.length>0||prospect.outreach_recommendation==="skip"};
 const reasons=[];
 let state="needs_research";
 if(evidence&&(r.eligibility==="not_eligible"||r.website_link_terms==="not_permitted"))state="not_eligible";
 else if(evidence&&(r.website_link_terms==="paid_only"||r.cost==="paid"))state="paid_or_membership";
 else if(evidence&&hasFreeTier&&checks.website_link_in_free_tier&&checks.supplier_eligibility){
  state=checks.topic_match&&checks.quality_signal&&!checks.review_risk?"prioritize_manual_review":"free_terms_reviewed";
 }else if(evidence&&hasFreeTier)state="free_listing_clue";
 else if(evidence&&r.fee_scope==="registration_only")state="registration_only";
 if(!checks.terms_evidence)reasons.push("需要近期官方条款原文和人工核查日期");
 if(!checks.free_publication_tier)reasons.push("未确认免费发布档位");
 if(!checks.website_link_in_free_tier)reasons.push("未确认免费档位包含官网链接");
 if(!checks.supplier_eligibility)reasons.push("未确认本企业符合地区及供应商资格");
 if(!checks.topic_match)reasons.push("行业相关性证据不足");
 if(!checks.quality_signal||checks.review_risk)reasons.push("质量或风险仍需人工核查");
 return {state,checks,reasons,note:"Manual terms review and provisional quality thresholds; not guaranteed free publication, live link, or search ranking benefit. Terms review expires after 90 days."};
}
