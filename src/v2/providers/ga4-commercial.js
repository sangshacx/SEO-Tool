import {readBoundedJson} from "./bounded-json.js";
const err=(code,status=502)=>Object.assign(new Error(code),{code,httpStatus:status});
const scope="https://www.googleapis.com/auth/analytics.readonly";
const tokenEndpoint="https://oauth2.googleapis.com/token";
const encoder=new TextEncoder();
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
export function parseGa4SiteConfig(raw,domain){
 let cfg;try{cfg=JSON.parse(raw??"{}");}catch{throw err("GA4_CONFIG_INVALID",503);}
 if(!cfg||typeof cfg!=="object"||Array.isArray(cfg))throw err("GA4_CONFIG_INVALID",503);
 const item=Object.hasOwn(cfg,domain)?cfg[domain]:null;
 if(!item)return null;
 if(!/^[1-9]\d{0,19}$/.test(String(item.property_id??""))||typeof item.key_event!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(item.key_event)||item.single_site_property!==true)throw err("GA4_CONFIG_INVALID",503);
 // Avoid ambiguous path-level attribution and accidental property sharing.
 if(Object.entries(cfg).some(([d,v])=>d!==domain&&String(v?.property_id)===String(item.property_id)))throw err("GA4_SHARED_PROPERTY_UNSUPPORTED",409);
 return {property_id:String(item.property_id),key_event:item.key_event};
}
export async function getGa4ServiceToken(raw,{fetcher=globalThis.fetch,now=Date.now()}={}){
 let cfg;try{cfg=JSON.parse(raw??"");}catch{throw err("GA4_SERVICE_ACCOUNT_REQUIRED",503);}
 if(cfg?.type!=="service_account"||typeof cfg.client_email!=="string"||!cfg.client_email.endsWith(".gserviceaccount.com")||typeof cfg.private_key!=="string")throw err("GA4_SERVICE_ACCOUNT_REQUIRED",503);
 let key;
 try{const pem=cfg.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);}catch{throw err("GA4_SERVICE_KEY_INVALID",503);}
 const iat=Math.floor(now/1000);
 const jwt=b64url(encoder.encode(JSON.stringify({alg:"RS256",typ:"JWT"})))+"."+b64url(encoder.encode(JSON.stringify({iss:cfg.client_email,scope,aud:tokenEndpoint,iat,exp:iat+600})));
 const assertion=jwt+"."+b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,encoder.encode(jwt))));
 let response;try{response=await fetcher(tokenEndpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});}catch{throw err("GA4_TOKEN_REQUEST_FAILED");}
 if(!response.ok)throw err("GA4_TOKEN_REQUEST_FAILED",503);
 const result=await readBoundedJson(response,{maxBytes:65536});
 if(typeof result.access_token!=="string"||!result.access_token)throw err("GA4_TOKEN_REQUEST_FAILED");
 return result.access_token;
}
export function buildGa4Report({view,days,keyEvent,path=null}){
 if(!["landing_page","country"].includes(view)||![28,90].includes(days)||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(keyEvent))throw err("GA4_INVALID_REPORT",400);
 const dim=view==="landing_page"?"landingPage":"country";
 const exact=(fieldName,value)=>({filter:{fieldName,stringFilter:{matchType:"EXACT",value,caseSensitive:true}}});
 const filters=[exact("sessionDefaultChannelGroup","Organic Search")];
 if(path!==null){if(typeof path!=="string"||!path.startsWith("/")||path.startsWith("//")||path.length>1000||/[?#\u0000-\u001f]/.test(path))throw err("GA4_INVALID_PATH",400);filters.push(exact("landingPage",path));}
 return {dimensions:[{name:dim}],metrics:[{name:"sessions"},{name:"engagedSessions"},{name:"engagementRate"},{name:"sessionKeyEventRate:"+keyEvent}],
 dateRanges:[{startDate:(days+2)+"daysAgo",endDate:"3daysAgo"}],dimensionFilter:filters.length===1?filters[0]:{andGroup:{expressions:filters}},
 orderBys:[{metric:{metricName:"sessions"},desc:true},{dimension:{dimensionName:dim}}],limit:"100",keepEmptyRows:false,returnPropertyQuota:true};
}
const numeric=(value,min=0,max=Infinity)=>{if(value===null||value===undefined||String(value).trim()==="")return null;const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null;};
export function normalizeGa4Report(payload,{view,days,keyEvent,path}){
 const dim=view==="landing_page"?"landingPage":"country";
 const wanted=["sessions","engagedSessions","engagementRate","sessionKeyEventRate:"+keyEvent];
 const headers=(payload?.metricHeaders??[]).map(h=>h.name);
 if(payload?.dimensionHeaders?.[0]?.name!==dim||wanted.some(n=>!headers.includes(n)))throw err("GA4_INVALID_RESPONSE");
 const meta=payload.metadata??{};
 const quality={thresholded:meta.subjectToThresholding===true,other_row_loss:meta.dataLossFromOtherRow===true,sampled:Array.isArray(meta.samplingMetadatas)&&meta.samplingMetadatas.length>0,
 truncated:Number(payload.rowCount??0)>(payload.rows??[]).length,restricted:Array.isArray(meta.schemaRestrictionResponse?.activeMetricRestrictions)&&meta.schemaRestrictionResponse.activeMetricRestrictions.length>0};
 const incomplete=Object.values(quality).some(Boolean);
 const rows=(payload.rows??[]).slice(0,100).map(row=>{
   const label=String(row.dimensionValues?.[0]?.value??"").slice(0,1000);
   const get=n=>row.metricValues?.[headers.indexOf(n)]?.value;
   const sessions=numeric(get("sessions")),engaged=numeric(get("engagedSessions")),rate=numeric(get("sessionKeyEventRate:"+keyEvent),0,1);
   return {label,sessions,engaged_sessions:engaged,engagement_rate:numeric(get("engagementRate"),0,1),key_event_session_rate:rate,
     review:label==="(not set)"||label==="(other)"||incomplete||sessions===null||sessions<100||rate===null?"insufficient_or_limited_evidence":"review_observed_rate"};
 });
 return {version:"ga4-commercial-evidence-v0.9",source:"google_analytics_data_api",view,days,path:path??null,key_event:keyEvent,channel:"Organic Search",window:{start:(days+2)+"daysAgo",end:"3daysAgo",property_timezone:meta.timeZone??null},available:rows.length>0,rows,row_count:Number(payload.rowCount??rows.length),quality,
 note:"Session-scoped organic search landing-page/country report, not Google-only traffic or keyword attribution. Rate is the share of sessions with the configured key event, not unique leads or revenue. 100-session review floor is provisional. Top 100 rows; missing/thresholded data is not zero. Single-site property is operator-confirmed, not independently verified."};
}
export async function queryGa4Report({propertyId,accessToken,report,fetcher=globalThis.fetch}){
 if(!/^[1-9]\d{0,19}$/.test(propertyId))throw err("GA4_INVALID_PROPERTY",400);
 let r;try{r=await fetcher("https://analyticsdata.googleapis.com/v1beta/properties/"+propertyId+":runReport",{method:"POST",redirect:"error",signal:AbortSignal.timeout(30000),headers:{authorization:"Bearer "+accessToken,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(report)});}catch{throw err("GA4_REPORT_FAILED");}
 if(!r.ok)throw err(r.status===429?"GA4_QUOTA_EXCEEDED":r.status===403?"GA4_PROPERTY_PERMISSION_OR_API_DISABLED":r.status===400?"GA4_METRIC_OR_EVENT_UNAVAILABLE":"GA4_REPORT_FAILED",[400,403,429].includes(r.status)?r.status:502);
 return readBoundedJson(r);
}
