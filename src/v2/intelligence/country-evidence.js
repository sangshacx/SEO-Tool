import {findLocation} from "../markets/catalog.js";
// ISO alpha-2 to alpha-3 for supported major markets. Unknown codes fail closed.
const ISO3=Object.freeze({AL:"ALB",DZ:"DZA",AO:"AGO",AZ:"AZE",AR:"ARG",AU:"AUS",AT:"AUT",BH:"BHR",BD:"BGD",AM:"ARM",BE:"BEL",BO:"BOL",BA:"BIH",BR:"BRA",BG:"BGR",CA:"CAN",CL:"CHL",CN:"CHN",CO:"COL",CR:"CRI",HR:"HRV",CY:"CYP",CZ:"CZE",DK:"DNK",DO:"DOM",EC:"ECU",EG:"EGY",EE:"EST",FI:"FIN",FR:"FRA",GE:"GEO",DE:"DEU",GH:"GHA",GR:"GRC",GT:"GTM",HK:"HKG",HU:"HUN",IS:"ISL",IN:"IND",ID:"IDN",IQ:"IRQ",IE:"IRL",IL:"ISR",IT:"ITA",JP:"JPN",JO:"JOR",KZ:"KAZ",KE:"KEN",KW:"KWT",LV:"LVA",LB:"LBN",LT:"LTU",LU:"LUX",MY:"MYS",MT:"MLT",MX:"MEX",MA:"MAR",NL:"NLD",NZ:"NZL",NG:"NGA",NO:"NOR",OM:"OMN",PK:"PAK",PE:"PER",PH:"PHL",PL:"POL",PT:"PRT",QA:"QAT",RO:"ROU",RU:"RUS",SA:"SAU",RS:"SRB",SG:"SGP",SK:"SVK",SI:"SVN",ZA:"ZAF",KR:"KOR",ES:"ESP",LK:"LKA",SE:"SWE",CH:"CHE",TW:"TWN",TH:"THA",TN:"TUN",TR:"TUR",UA:"UKR",AE:"ARE",GB:"GBR",US:"USA",UY:"URY",VE:"VEN",VN:"VNM",ZW:"ZWE",TT:"TTO"});
export function gscCountryForLocation(code){return ISO3[findLocation(code)?.country_iso_code]??null;}
const key=(page,query)=>{try{const u=new URL(page);u.hash="";return u.href+"|"+String(query??"").normalize("NFKC").trim().toLowerCase();}catch{return null;}};
export function matchedCountryEvidence({diagnostic,keywordRows,country,now=new Date()}){
 const no=(reason)=>({country,available:false,reason,matched_rows:0,rows:[],baseline:null});
 if(!country)return no("country_mapping_unavailable");
 if(diagnostic?.scope?.country!==country||diagnostic.scope.device)return no("country_scope_unavailable");
 if(diagnostic.coverage?.current_days!==28)return no("requires_28_successful_uncapped_days");
 const age=(now.getTime()-Date.parse(diagnostic.window?.end+"T00:00:00Z"))/86400000;
 if(!Number.isFinite(age)||age<0||age>7)return no("stale_or_invalid_window");
 const keys=new Set(keywordRows.map(x=>key(x.ranking_url,x.keyword)).filter(Boolean));
 const rows=(diagnostic.rows??[]).filter(x=>{const k=key(x.page,x.query);return k&&keys.has(k);}).map(x=>({primary_key:x.query,secondary_key:x.page,clicks:x.clicks,impressions:x.impressions,position:x.position,ctr:x.ctr,clicks_change_percent:null}));
 return {country,available:rows.length>0,reason:rows.length?"matched_country_query_page":"no_exact_market_keyword_page_match",matched_rows:rows.length,rows,baseline:diagnostic.ctr_baseline??null,window:diagnostic.window,coverage:diagnostic.coverage};
}
