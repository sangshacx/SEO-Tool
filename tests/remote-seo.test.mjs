import test from 'node:test'
import assert from 'node:assert/strict'
import {onRequest, query} from '../functions/mcp.js'

import {DatabaseSync} from 'node:sqlite'
const sql=new DatabaseSync(':memory:')
const db={prepare(stmt){return {bind(...params){return {
 run:async()=>sql.prepare(stmt).run(...params),first:async()=>sql.prepare(stmt).get(...params)
}},run:async()=>sql.exec(stmt)}}}
const args={keywords:['polyurea coating'],scope:'worldwide'}
const env={DB:db,DATAFORSEO_ENABLED:'true',DATAFORSEO_LOGIN:'dummy',DATAFORSEO_PASSWORD:'dummy',SEO_MCP_GLOBAL_USD:'1',SEO_MCP_MARKET_USD:'1'}
const noNet=()=>assert.fail('unexpected outbound request')
test('no identity no access',async()=>{
 const request=new Request('https://example.org/mcp',{method:'POST'})
 assert.equal((await onRequest({request,env})).status,403)
})
test('fail closed and quote first',async()=>{
 assert.equal((await query(args,env,noNet)).task_count,0)
 assert.equal((await query({...args,allow_live_request:true},{...env,DATAFORSEO_ENABLED:'false'},noNet)).task_count,0)
 await assert.rejects(query({...args,location_code:2840},env,noNet))
 await assert.rejects(query({...args,url:'https://example.org'},env,noNet))
})
test('worldwide excludes country, no fabricated KD',async()=>{
 const data=await query({...args,allow_live_request:true},env,async(url,opt)=>{
  assert.ok(url.endsWith('/google_ads/search_volume/live'))
  assert.deepEqual(JSON.parse(opt.body),[{keywords:args.keywords}])
  return Response.json({status_code:20000,cost:0.1,tasks:[{status_code:20000,result:[{keyword:args.keywords[0],search_volume:0}]}]})
 })
 assert.equal(data.items[0].search_volume,0)
 assert.equal(data.items[0].seo_kd,null)
 assert.equal(data.actual_cost_usd,0.1)
})
test('market separates paid competition and organic KD',async()=>{
 const result=await query({...args,scope:'market',location_code:2840,language_code:'en',allow_live_request:true},env,async(url,opt)=>{
  assert.equal(JSON.parse(opt.body)[0].location_code,2840)
  return Response.json({status_code:20000,tasks:[{status_code:20000,result:[{items:[{keyword:'polyurea coating',keyword_properties:{keyword_difficulty:12},keyword_info:{competition:0.8}}]}]}]})
 })
 assert.equal(result.items[0].seo_kd,12)
 assert.equal(result.items[0].ad_competition,0.8)
 assert.equal(result.actual_cost_usd,null)
})

test('verified owner can initialize and list, invalid signatures denied',async()=>{
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])}
 const pair=await crypto.subtle.generateKey(alg,true,['sign','verify'])
 const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey)
 const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
 const sign=async overrides=>{
  const prefix=encode({alg:'RS256',kid:'test'})+'.'+encode({email:'owner@example.org',aud:['app'],exp:Date.now()/1000+120,iss:'https://test.cloudflareaccess.com',...overrides})
  return prefix+'.'+Buffer.from(await crypto.subtle.sign(alg,pair.privateKey,Buffer.from(prefix))).toString('base64url')
 }
 const old=globalThis.fetch
 try{
  globalThis.fetch=async()=>Response.json({keys:[{...jwk,kid:'test'}]})
  const call=(token,method)=>onRequest({env:{SEO_MCP_HOST:'example.org',SEO_MCP_TEAM:'test',SEO_MCP_EMAIL:'owner@example.org',SEO_MCP_AUD:'app'},
   request:new Request('https://example.org/mcp',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method})})})
  const token=await sign({})
  assert.equal((await (await call(token,'initialize')).json()).result.serverInfo.name,'seo-tool')
  assert.equal((await (await call(token,'tools/list')).json()).result.tools[0].name,'seo_keywords')
  for(const bad of [token+'x',await sign({aud:['other']}),await sign({exp:1}),await sign({email:'other@example.org'})])
   assert.equal((await call(bad,'initialize')).status,403)
 }finally{globalThis.fetch=old}
})
test('cached quotes do not bill again and different identities miss',async()=>{
 const store=new Map(), cache={match:key=>store.get(key)?.clone(),put:(key,value)=>store.set(key,value)}
 const e={...env,SEO_MCP_EMAIL:'owner@example.org',SEO_MCP_HOST:'example.org'}
 await query({...args,allow_live_request:true},e,async()=>Response.json({status_code:20000,cost:0.09,tasks:[{status_code:20000,result:[{keyword:'a'}]}]}),cache)
 const hit=await query(args,{...e,DATAFORSEO_ENABLED:'false'},noNet,cache)
 assert.equal(hit.mode,'cache')
 assert.equal(hit.actual_cost_usd,0)
 assert.equal((await query(args,{...e,SEO_MCP_EMAIL:'other@example.org'},noNet,cache)).mode,'quote')
})

test('D1 atomic cap, no refund on unknown charge, next Shanghai month opens fresh',async()=>{
 const real=Date.now
 let calls=0
 const send=async()=>{calls++;throw Error('timeout')}
 try{
  Date.now=()=>Date.parse('2032-01-31T15:59:00Z')
  const results=await Promise.all(Array.from({length:120},()=>query({...args,allow_live_request:true},env,send)))
  assert.equal(calls,100)
  assert.equal(results.filter(x=>x.mode==='budget_exhausted').length,20)
  Date.now=()=>Date.parse('2032-01-31T16:00:00Z')
  await query({...args,allow_live_request:true},env,send)
  assert.equal(calls,101)
 }finally{Date.now=real}
})
test('missing billing store blocks live request',async()=>{
 const r=await query({...args,allow_live_request:true},{...env,DB:null},noNet)
 assert.equal(r.mode,'budget_unavailable')
})
