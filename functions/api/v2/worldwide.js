// Website and MCP are separate Cloudflare Access applications.
// Only accept same-origin JSON from the protected production dashboard.
// Pin the fingerprint of the dashboard's public application ID independently.
import {authorized, query} from '../../mcp.js'

const dashboardId = 'b9ba4d0a7cdace109920c2aa48ef92b711119c8ad0cd37cbc0eb5e8877e21122'
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})

export async function onRequestPost({request,env}) {
  const origin='https://'+env.SEO_MCP_HOST
  if(new URL(request.url).origin!==origin || request.headers.get('Origin')!==origin ||
    request.headers.get('Sec-Fetch-Site')!=='same-origin' ||
    request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return json({error:'origin'},403)
  const email=request.headers.get('Cf-Access-Authenticated-User-Email')
  if(!email || email!==env.SEO_MCP_EMAIL)return json({error:'website_login'},401)
  let id,stage="assertion"
  try {
    const encoded=request.headers.get('Cf-Access-Jwt-Assertion').split('.')[1]
    const payload=JSON.parse(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')))
    stage="token_type"
    if(payload.type!=='app')throw Error()
    stage='application_list'
    if(!Array.isArray(payload.aud)||payload.aud.length!==1||
      !/^[a-f0-9]{64}$/.test(payload.aud[0]))throw Error()
    const audience=payload.aud[0]
    stage='signature'
    if(!await authorized(request,{...env,SEO_MCP_AUD:audience},name=>{stage=name}))throw Error()
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(audience))
    id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
  }catch{return json({error:'website_identity_'+stage},403)}
  if(id!==dashboardId)return json({error:'application'},403)
  const body=await request.json().catch(()=>null)
  if(!Array.isArray(body?.keywords)||typeof body.allow_live_request!=='boolean'||
    Object.keys(body).some(k=>!['keywords','allow_live_request','scope','location_code','language_code'].includes(k)))return json({error:'invalid'},400)
  if(!['worldwide','market'].includes(body.scope??'worldwide')||
    (body.scope!=='market'&&(body.location_code!=null||body.language_code!=null)))return json({error:'scope'},400)
  try {
    const result=await query({scope:'worldwide',...body},env,fetch,globalThis.caches?.default)
    return json(result)
  }catch{return json({error:'invalid_or_unavailable'},400)}
}
