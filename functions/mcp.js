import {executeQuery} from '../src/mcp/paid-query.js'
import {queryResearch,researchTools} from '../src/mcp/research.js'

const schema={type:'object',additionalProperties:false,required:['keywords','scope'],properties:{
  keywords:{type:'array',minItems:1,maxItems:10,items:{type:'string',maxLength:80}},
  scope:{type:'string',enum:['worldwide','market']},
  location_code:{type:'integer',minimum:1},language_code:{type:'string'},
  allow_live_request:{type:'boolean',default:false}
}}
const tool={name:'seo_keywords',description:'DataForSEO Google keyword metrics. Worldwide volume across languages, or market volume and organic KD with location_code and language_code. Monthly connector cap USD 10 (Asia/Shanghai). First call without allow_live_request for cache or price. Set true only for authorized paid queries. Never infer worldwide KD from market data.',inputSchema:schema,
 annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true,idempotentHint:false}}

const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)))
export async function authorized(request,e,stage=()=>{}){
 stage('configuration')
 const {SEO_MCP_TEAM:team,SEO_MCP_AUD:aud,SEO_MCP_EMAIL:email,SEO_MCP_HOST:host}=e
 if(!team||!/^[a-z0-9-]+$/.test(team)||!email||!aud||new URL(request.url).origin!=='https://'+host) return false
 const origin=request.headers.get('Origin')
 if(origin && origin!=='https://'+host && origin!=='https://chatgpt.com') return false
 const parts=request.headers.get('Cf-Access-Jwt-Assertion')?.split('.')
 if(parts?.length!==3) return false
 stage("claims")
 const [h,b,s]=parts, header=parse(h),claims=parse(b),now=Date.now()/1000
 const issuer='https://'+team+'.cloudflareaccess.com'
 if(header.alg!=='RS256'||!header.kid||claims.iss!==issuer||claims.email!==email||
    !Array.isArray(claims.aud)||!claims.aud.includes(aud)||!Number.isFinite(claims.exp)||
    claims.exp<=now||(claims.nbf!==undefined&&!(claims.nbf<=now))) return false
 stage("certificate_service")
 let response
 try{response=await fetch(issuer+'/cdn-cgi/access/certs',{redirect:'manual',signal:AbortSignal.timeout(15000)})}catch(error){stage(error.name==='TimeoutError'?'cert_timeout':error.name==='TypeError'?'cert_transport':'cert_fetch');return false}
 if(!response.ok){stage("certificates_"+response.status);return false}
 stage("key_selection")
 const jwk=(await response.json()).keys.find(k=>k.kid===header.kid&&k.kty==='RSA')
 if(!jwk)return false
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}
 stage("key_import")
 const key=await crypto.subtle.importKey('jwk',jwk,alg,false,['verify'])
 stage("verify")
 return crypto.subtle.verify(alg,key,decode(s),new TextEncoder().encode(h+'.'+b))
}

export async function query(a,e,send=fetch,cache){
 const {scope,keywords,location_code:loc,language_code:lang,allow_live_request:live=false}=a
 const world=scope==='worldwide'
 if(Object.keys(a).some(k=>!Object.hasOwn(schema.properties,k))||typeof live!=='boolean'||
   !Array.isArray(keywords)||!keywords.length||keywords.length>10||
   keywords.some(k=>typeof k!=='string'||!k.trim()||k.length>80||k.split(/\s+/).length>10)||
   (world?loc!==undefined||lang!==undefined:scope!=='market'||!Number.isSafeInteger(loc)||loc<1||
   typeof lang!=='string'||!/^\w[\w-]{1,9}$/.test(lang))) throw Error('invalid input')
 const endpoint=world?'keywords_data/google_ads/search_volume/live':'dataforseo_labs/google/keyword_overview/live'
 const body=JSON.stringify([world?{keywords}:{keywords,location_code:loc,language_code:lang}])
 const meta={source:'DataForSEO '+endpoint,scope,location_code:loc??null,language_code:lang??null,
   period:'Provider monthly average; close variants may be grouped',task_count:0,actual_cost_usd:0}
 const price=world?0.09:(12000+120*keywords.length)/1000000
 return executeQuery({endpoint,body,meta,price,live,normalize:raw=>{
 const rows=raw
 const entries=world?rows:rows?.[0]?.items
 if(!Array.isArray(entries))return null
 const items=entries.map(row=>{
  const info=world?row:row.keyword_info
  return {keyword:row.keyword,search_volume:info?.search_volume??null,seo_kd:world?null:row.keyword_properties?.keyword_difficulty??null,
   ad_competition:info?.competition??null,cpc_usd:info?.cpc??null,updated_at:info?.last_updated_time??null,
   monthly_searches:info?.monthly_searches??null}
 })
 return {items}
 }},e,send,cache)
}

export async function onRequest({request,env}){
 if(!await authorized(request,env).catch(()=>false))return new Response(null,{status:403})
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}})
 if(request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return new Response(null,{status:415})
 const msg=await request.json().catch(()=>null)
 if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return new Response(null,{status:400})
 const {id,method,params}=msg
 if(id===undefined)return new Response(null,{status:202})
 const reply=payload=>Response.json({jsonrpc:'2.0',id,...payload},{headers:{'Cache-Control':'no-store'}})
 if(method==='initialize')return reply({result:{protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'seo-tool',version:'1.1.0'}}})
 if(method==='ping')return reply({result:{}})
 if(method==='tools/list')return reply({result:{tools:[tool,...researchTools]}})
 if(method!=='tools/call')return reply({error:{code:-32601,message:'Unknown method'}})
 if(params?.name!==tool.name&&!researchTools.some(t=>t.name===params?.name))return reply({error:{code:-32602,message:'Unknown tool'}})
 try{
  const value=await (params.name===tool.name?query(params.arguments,env,fetch,globalThis.caches?.default):queryResearch(params.name,params.arguments,env,fetch,globalThis.caches?.default))
  return reply({result:{isError:['disabled','provider_error','budget_unavailable','budget_exhausted'].includes(value.mode),content:[{type:'text',text:JSON.stringify(value)}]}})
 }catch{return reply({error:{code:-32602,message:'Invalid query or cache unavailable'}})}
}
