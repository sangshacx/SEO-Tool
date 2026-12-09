export function contentScope(market){
 const domain=String(market?.domain??"").toLowerCase().trim(),location=Number(market?.location_code),language=String(market?.language_code??"").toLowerCase().trim();
 if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)||!Number.isSafeInteger(location)||location<=0||!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(language))return null;
 return {domain,location_code:location,language_code:language,key:[domain,location,language].join(":")};
}
export function readScopedPlan(storage,scope){
 if(!scope)return {items:[],clusters:null};
 try{const v=JSON.parse(storage.getItem("seo-pro-v2-content-workspace:"+scope.key)||"null");return {items:Array.isArray(v?.items)?v.items:[],clusters:v?.clusters??null};}catch{return {items:[],clusters:null};}
}
export function writeScopedPlan(storage,scope,items,clusters){
 if(!scope)throw Error("Choose a site and market first.");
 storage.setItem("seo-pro-v2-content-workspace:"+scope.key,JSON.stringify({items,clusters}));
}
