import {readBoundedJson} from "./bounded-json.js";
const num=x=>typeof x==="number"&&Number.isFinite(x)?x:null;
const str=x=>typeof x==="string"?x.slice(0,1000):null;
const fail=(code,status=502)=>Object.assign(new Error(code),{code,httpStatus:status});
export function normalizeTechnical(kind,payload){
 if(kind==="inspection"){
   const i=payload?.inspectionResult?.indexStatusResult;
   if(!i)throw fail("GOOGLE_INVALID_RESPONSE");
   return {source:"google_url_inspection",scope:"google_index_snapshot",verdict:str(i.verdict),coverage_state:str(i.coverageState),indexing_state:str(i.indexingState),robots_txt_state:str(i.robotsTxtState),page_fetch_state:str(i.pageFetchState),last_crawl_time:str(i.lastCrawlTime),google_canonical:str(i.googleCanonical),user_canonical:str(i.userCanonical),crawled_as:str(i.crawledAs),note:"Google index record, not a live indexability test or indexing request."};
 }
 if(kind==="pagespeed"){
   const l=payload?.lighthouseResult;
   if(!l||l.runtimeError||num(l.categories?.performance?.score)===null)throw fail("LIGHTHOUSE_RESULT_UNAVAILABLE");
   const audits=l.audits??{};
   const metrics=Object.fromEntries(["largest-contentful-paint","cumulative-layout-shift","total-blocking-time","first-contentful-paint","speed-index"].map(k=>[k,{value:num(audits[k]?.numericValue),unit:str(audits[k]?.numericUnit)}]));
   const findings=Object.entries(audits).filter(([,a])=>num(a.score)!==null&&a.score<0.9&&["numeric","binary","metricSavings","opportunity"].includes(a.scoreDisplayMode)).map(([id,a])=>({id,title:str(a.title),score:a.score,display_value:str(a.displayValue)})).sort((a,b)=>a.score-b.score).slice(0,15);
   return {source:"google_pagespeed_lighthouse",scope:"lab_single_run",performance_score:Math.round(l.categories.performance.score*100),requested_url:str(l.requestedUrl),final_url:str(l.finalDisplayedUrl??l.finalUrl),fetch_time:str(l.fetchTime),metrics,findings,note:"Synthetic Lighthouse run. TBT is not real-user INP; lab results vary. Findings are diagnostic, not proof of ranking loss."};
 }
 const r=payload?.record;
 if(!r?.key||!r.metrics)throw fail("GOOGLE_INVALID_RESPONSE");
 const names=["largest_contentful_paint","interaction_to_next_paint","cumulative_layout_shift"];
 const metrics={};
 for(const k of names){const m=r.metrics[k];if(!m)continue;const raw=m.percentiles?.p75;const p75=typeof raw==="number"?num(raw):typeof raw==="string"&&raw.trim()!==""?num(Number(raw)):null;metrics[k]={p75,unit:k==="cumulative_layout_shift"?"unitless":"ms",histogram:Array.isArray(m.histogram)?m.histogram.slice(0,3):[]};}
 return {source:"google_crux",scope:"field_url",url:str(r.key.url),form_factor:str(r.key.formFactor),collection_period:r.collectionPeriod??null,metrics,note:"Real-user aggregated data for the returned URL/device. No origin fallback. Missing metrics are not zero."};
}
export async function queryTechnical({kind,page,device,property,accessToken,apiKey,fetcher=globalThis.fetch}){
 let url,options={headers:{accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(45000)};
 if(kind==="inspection"){
   url=new URL("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
   options={...options,method:"POST",headers:{...options.headers,"content-type":"application/json",authorization:"Bearer "+accessToken},body:JSON.stringify({inspectionUrl:page,siteUrl:property,languageCode:"en-US"})};
 }else{
   if(!apiKey)throw fail("GOOGLE_PERFORMANCE_API_KEY_MISSING",503);
   if(kind==="pagespeed"){
     url=new URL("https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed");url.searchParams.set("url",page);url.searchParams.set("strategy",device.toLowerCase());url.searchParams.set("category","performance");url.searchParams.set("key",apiKey);
   }else{
     url=new URL("https://chromeuxreport.googleapis.com/v1/records:queryRecord");url.searchParams.set("key",apiKey);
     options={...options,method:"POST",headers:{...options.headers,"content-type":"application/json"},body:JSON.stringify({url:page,formFactor:device==="MOBILE"?"PHONE":device,metrics:["largest_contentful_paint","interaction_to_next_paint","cumulative_layout_shift"]})};
   }
 }
 let response;
 try {
   response=await fetcher(url.href,options);
 } catch(error) {
   if(kind!=="inspection")throw fail("GOOGLE_REQUEST_FAILED");
   if(error?.name==="TimeoutError"||options.signal.aborted)throw fail("GOOGLE_INSPECTION_TIMEOUT");
   throw fail("GOOGLE_INSPECTION_TRANSPORT_ERROR");
 }
 if(response.type==="opaqueredirect"||(response.status>=300&&response.status<400)){
   throw fail("GOOGLE_TECHNICAL_UNEXPECTED_REDIRECT");
 }
 if(kind==="crux"&&response.status===404)return {source:"google_crux",scope:"field_url",available:false,note:"No URL/device record returned. This is not a failing score or zero traffic."};
 if(!response.ok){
   if(response.status===429)throw fail("GOOGLE_QUOTA_EXCEEDED",429);
   if(response.status===403)throw fail("GOOGLE_PERMISSION_OR_API_DISABLED",403);
   if(kind==="inspection"){
     if(response.status===400)throw fail("GOOGLE_INSPECTION_INPUT_REJECTED",400);
     if(response.status===401)throw fail("GOOGLE_INSPECTION_AUTH_REJECTED",401);
     if(response.status>=500)throw fail("GOOGLE_INSPECTION_UPSTREAM_ERROR");
   }
   throw fail("GOOGLE_REQUEST_FAILED");
 }
 const data=normalizeTechnical(kind,await readBoundedJson(response));
 return {...data,available:true};
}
