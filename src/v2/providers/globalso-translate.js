import {readBoundedJson} from "./bounded-json.js";
const LANGS=new Set("ab ace ach af ak alz am ar as awa ay az ba ban bbc be bem bew bg bho bik bm bn br bs bts btx bua ca ceb cgg chm ckb cnh co crh crs cs cv cy da de din doi dov dv dz ee el en eo es et eu fa ff fi fj fr fy ga gaa gd gl gn gom gu ha haw he hi hil hmn hr hrx ht hu hy id ig ilo is it iw ja jv jw ka kk km kn ko kri ktu ku ky la lb lg li lij lmo ln lo lt ltg luo lus lv mai mak mg mi min mk ml mn mni-Mtei mr ms ms-Arab mt my ne new nl no nr nso nus ny oc om or pa pa-Arab pag pam pap pl ps pt qu rn ro rom ru rw sa scn sd sg shn si sk sl sm sn so sq sr ss st su sv sw szl ta te tet tg th ti tk tl tn tr ts tt ug uk ur uz vi xh yi yo yua yue zh zh-CN zh-TW zu fil".split(" "));
export const TRANSLATION_LIMITS={batch:50,batch_chars:6000,daily_requests:20,daily_chars:10000};
export function normalizeTranslationInput(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["texts","source_language","allow_provider_request"].includes(k)))throw Error("INVALID_INPUT");
 const source=b.source_language;if(!LANGS.has(source))throw Error("UNSUPPORTED_LANGUAGE");
 if(!Array.isArray(b.texts)||!b.texts.length||b.texts.length>50||b.texts.some(t=>typeof t!=="string"||!t.trim()||[...t].length>400||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(t)))throw Error("INVALID_TEXT");
 const texts=[...new Set(b.texts)].sort(),chars=texts.reduce((n,t)=>n+[...t].length,0);
 if(chars>6000)throw Error("BATCH_TOO_LARGE");
 return {texts,chars,source,target:"zh",allow:b.allow_provider_request===true};
}
export async function globalsoTranslate({texts,source,target,apiKey,origin,fetchImpl=fetch}){
 const r=await fetchImpl("https://api.cmer.com/translate",{method:"POST",redirect:"error",headers:{"Content-Type":"application/json","X-CmerApi-Host":"ai_translate.p.cmer.com",apikey:apiKey,Referer:origin+"/"},body:JSON.stringify({texts,sl:source,tl:target}),signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel();throw Error("PROVIDER_HTTP_ERROR");}
 const p=await readBoundedJson(r,{maxBytes:128*1024});
 const result=Array.isArray(p?.texts)?p.texts:typeof p?.texts==="string"&&texts.length===1?[p.texts]:null;
 if(!result||result.length!==texts.length||result.some(t=>typeof t!=="string"||!t.trim()||t.length>4000))throw Error("INVALID_PROVIDER_RESPONSE");
 return result;
}
