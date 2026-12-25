import {isDataForSeoDisabled} from '../v2/providers/dataforseo-switch.js'

// All remote tools use this single transport, cache namespace and existing D1 ledger.
// The bounded allowlisted request costs fit the existing conservative $0.10 reservation.
export async function executeQuery({endpoint,body,meta,price,live,normalize},e,send=fetch,cache){
 let key
 if(cache){
  const bytes=new TextEncoder().encode(JSON.stringify([e.SEO_MCP_AUD,e.SEO_MCP_EMAIL,endpoint,body]))
  key='https://'+e.SEO_MCP_HOST+'/mcp/cache/'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
  const hit=await cache.match(key)
  if(hit)return {...await hit.json(),mode:'cache',reserved_usd:0,actual_cost_usd:0,task_count:0}
 }
 if(isDataForSeoDisabled(e)||e.DATAFORSEO_ENABLED!=='true'||!e.DATAFORSEO_LOGIN||!e.DATAFORSEO_PASSWORD||
    !(price>0&&price<=0.10&&Number.isFinite(price)))return {...meta,mode:'disabled'}
 meta.estimated_cost_usd=price
 meta.monthly_limit_usd=10
 // One atomic insert serializes concurrent reservations across all edge locations.
 // Charge the Shanghai calendar month in which the request is admitted.
 const month=new Date(Date.now()+28800000).toISOString().slice(0,7)
 meta.budget_month=month
 if(!live)return {...meta,mode:'quote',planned_tasks:1,planned_reservation_usd:0.10}
 const id=crypto.randomUUID()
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
 let normalized
 try{normalized=normalize(data.tasks[0].result)}catch{return {...meta,mode:'provider_error',retry:'Check billing before retry'}}
 if(!normalized)return {...meta,mode:'no_data'}
 const result={...meta,mode:'live',retrieved_at:new Date().toISOString(),...normalized}
 if(cache&&result.items?.length&&!meta.settlement_pending&&!meta.reserved_usd){
  try{await cache.put(key,Response.json(result,{headers:{'Cache-Control':'max-age=86400'}}))}
  catch{result.cache_write_failed=true}
 }
 return result
}
