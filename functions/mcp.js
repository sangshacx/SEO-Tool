import {isDataForSeoDisabled} from '../src/v2/providers/dataforseo-switch.js'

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
 let key
 if(cache){
  const bytes=new TextEncoder().encode(JSON.stringify([e.SEO_MCP_AUD,e.SEO_MCP_EMAIL,endpoint,body]))
  key='https://'+e.SEO_MCP_HOST+'/mcp/cache/'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
  const hit=await cache.match(key)
  if(hit)return {...await hit.json(),mode:'cache',reserved_usd:0,actual_cost_usd:0,task_count:0}
 }
 const price=world?0.09:(12000+120*keywords.length)/1000000
 if(isDataForSeoDisabled(e)||e.DATAFORSEO_ENABLED!=='true'||!e.DATAFORSEO_LOGIN||!e.DATAFORSEO_PASSWORD||
    !(price>0&&Number.isFinite(price)))return {...meta,mode:'disabled'}
 meta.estimated_cost_usd=price
 if(!live)return {...meta,mode:'quote',planned_tasks:1}
 // One atomic insert serializes concurrent reservations across all edge locations.
 // Charge the Shanghai calendar month in which the request is admitted.
 const month=new Date(Date.now()+28800000).toISOString().slice(0,7)
 const id=crypto.randomUUID()
 meta.budget_month=month
 meta.monthly_limit_usd=10
 try{
  await e.DB.prepare(`CREATE TABLE IF NOT EXISTS seo_mcp_charges_v1 (
    month TEXT NOT NULL, id TEXT NOT NULL, micros INTEGER NOT NULL CHECK(micros>=0),
    settled INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(month,id))`).run()
  const admitted=await e.DB.prepare(`INSERT INTO seo_mcp_charges_v1(month,id,micros)
    SELECT ?,?,100000 WHERE (SELECT COALESCE(SUM(micros),0)
    FROM seo_mcp_charges_v1 WHERE month=?) <= 9900000 RETURNING id`).bind(month,id,month).first()
  if(!admitted)return {...meta,mode:'budget_exhausted'}
 }catch{return {...meta,mode:'budget_unavailable'}}
 meta.reserved_usd=0.10
 meta.task_count=1
 meta.actual_cost_usd=null
 let data
 try{
  const r=await send('https://api.dataforseo.com/v3/'+endpoint,{method:'POST',body,redirect:'manual',
   headers:{'Content-Type':'application/json',Authorization:'Basic '+btoa(e.DATAFORSEO_LOGIN+':'+e.DATAFORSEO_PASSWORD)},
   signal:AbortSignal.timeout(45000)})
  if(r.status>=300&&r.status<400)throw Error('redirect')
  data=await r.json()
  if(typeof data.cost==='number'&&Number.isFinite(data.cost)&&data.cost>=0){
   meta.actual_cost_usd=data.cost
   const billed=Math.ceil(data.cost*1000000)
   try{
    await e.DB.prepare('UPDATE seo_mcp_charges_v1 SET micros=?,settled=1 WHERE month=? AND id=? AND settled=0')
      .bind(billed>100000?10000000:billed,month,id).run()
    meta.reserved_usd=0
    if(billed>100000)meta.pricing_alert=true
   }catch{meta.settlement_pending=true}
  }
  if(!r.ok||data.status_code!==20000||data.tasks?.[0]?.status_code!==20000)throw Error()
 }catch{return {...meta,mode:'provider_error',code:data?.tasks?.[0]?.status_code??data?.status_code??null,retry:'Check billing before retry'}}
 const rows=data.tasks[0].result
 const entries=world?rows:rows?.[0]?.items
 if(!Array.isArray(entries))return {...meta,mode:'no_data'}
 const items=entries.map(row=>{
  const info=world?row:row.keyword_info
  return {keyword:row.keyword,search_volume:info?.search_volume??null,seo_kd:world?null:row.keyword_properties?.keyword_difficulty??null,
   ad_competition:info?.competition??null,cpc_usd:info?.cpc??null,updated_at:info?.last_updated_time??null,
   monthly_searches:info?.monthly_searches??null}
 })
 const result={...meta,mode:'live',retrieved_at:new Date().toISOString(),items}
 if(cache&&items.length&&!meta.settlement_pending&&!meta.reserved_usd){
  try{await cache.put(key,Response.json(result,{headers:{'Cache-Control':'max-age=86400'}}))}
  catch{result.cache_write_failed=true}
 }
 return result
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
 if(method==='initialize')return reply({result:{protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'seo-tool',version:'1.0.0'}}})
 if(method==='ping')return reply({result:{}})
 if(method==='tools/list')return reply({result:{tools:[tool]}})
 if(method!=='tools/call')return reply({error:{code:-32601,message:'Unknown method'}})
 if(params?.name!==tool.name)return reply({error:{code:-32602,message:'Unknown tool'}})
 try{
  const value=await query(params.arguments,env,fetch,globalThis.caches?.default)
  return reply({result:{isError:['disabled','provider_error','budget_unavailable','budget_exhausted'].includes(value.mode),content:[{type:'text',text:JSON.stringify(value)}]}})
 }catch{return reply({error:{code:-32602,message:'Invalid query or cache unavailable'}})}
}
