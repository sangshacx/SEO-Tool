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
  const call=(token,method,params)=>onRequest({env:{...env,SEO_MCP_HOST:'example.org',SEO_MCP_TEAM:'test',SEO_MCP_EMAIL:'owner@example.org',SEO_MCP_AUD:'app'},
   request:new Request('https://example.org/mcp',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})})
  const token=await sign({})
  assert.equal((await (await call(token,'initialize')).json()).result.serverInfo.name,'seo-tool')
  assert.deepEqual((await (await call(token,'tools/list')).json()).result.tools.map(t=>t.name),['seo_keywords','seo_competitor_keywords','seo_keyword_ideas','seo_keyword_suggestions','seo_search_intent'])
  const quoted=await (await call(token,'tools/call',{name:'seo_search_intent',arguments:{keywords:['bottle machine']}})).json()
  assert.equal(JSON.parse(quoted.result.content[0].text).mode,'quote')
  assert.equal((await (await call(token,'tools/call',{name:'other',arguments:{}})).json()).error.code,-32602)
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

test('Labs research quotes, exposes bounded prices and rejects unsupported paid parameters',async()=>{
 const {queryResearch, researchTools}=await import('../src/mcp/research.js')
 assert.equal(researchTools.length,4)
 const market={location_code:2840,language_code:'en'}
 const cases=[
  ['seo_competitor_keywords',{domain:'example.org',...market,limit:100},0.024],
  ['seo_keyword_ideas',{keywords:['bottle machine'],...market,limit:100},0.024],
  ['seo_keyword_suggestions',{keyword:'bottle machine',...market,limit:100},0.024],
  ['seo_search_intent',{keywords:['bottle machine']},0.01212]
 ]
 for(const [name,a,cost] of cases){
  const quote=await queryResearch(name,a,env,noNet)
  assert.equal(quote.mode,'quote')
  assert.equal(quote.estimated_cost_usd,cost)
  assert.equal(quote.task_count,0)
  assert.equal((await queryResearch(name,{...a,allow_live_request:true},{...env,DATAFORSEO_ENABLED:'false'},noNet)).mode,'disabled')
  await assert.rejects(queryResearch(name,{...a,include_clickstream_data:true},env,noNet))
 }
 await assert.rejects(queryResearch('seo_competitor_keywords',{domain:'https://example.org/a',...market},env,noNet))
 await assert.rejects(queryResearch('seo_keyword_ideas',{keywords:['bottle'],...market,limit:201},env,noNet))
 await assert.rejects(queryResearch('seo_search_intent',{keywords:['bottle'],...market},env,noNet))
 await assert.rejects(queryResearch('seo_keyword_suggestions',{keyword:'bottle'},env,noNet))
})

test('Labs maps competitor rankings and market metrics without inventing values',async()=>{
 const {queryResearch}=await import('../src/mcp/research.js')
 const result=await queryResearch('seo_competitor_keywords',{domain:'EXAMPLE.org',location_code:2840,language_code:'en',limit:2,allow_live_request:true},env,async(url,opt)=>{
  assert.ok(url.endsWith('/google/ranked_keywords/live'))
  assert.deepEqual(JSON.parse(opt.body),[{target:'example.org',location_code:2840,language_code:'en',limit:2,item_types:['organic'],order_by:['keyword_data.keyword_info.search_volume,desc']}])
  return Response.json({status_code:20000,cost:0.01224,tasks:[{status_code:20000,result:[{total_count:10,items:[{keyword_data:{keyword:'bottle',keyword_info:{search_volume:0,last_updated_time:'2026-10-01'},keyword_properties:{keyword_difficulty:0},search_intent_info:{main_intent:'commercial'}},ranked_serp_element:{last_updated_time:'2026-11-01',serp_item:{type:'organic',rank_group:3,rank_absolute:5,url:'https://example.org/bottle',etv:0}}}]}]}]})
 })
 assert.equal(result.mode,'live')
 assert.equal(result.total_count,10)
 assert.equal(result.loaded_count,1)
 assert.equal(result.items[0].organic_rank,3)
 assert.equal(result.items[0].search_volume,0)
 assert.equal(result.items[0].seo_kd,0)
 assert.equal(result.items[0].ad_competition,null)
 assert.equal(result.items[0].estimated_monthly_traffic,0)
 assert.equal(result.items[0].main_intent,'commercial')
})

test('ideas, suggestions and intent use distinct endpoints and retain source scope',async()=>{
 const {queryResearch}=await import('../src/mcp/research.js')
 const market={location_code:2840,language_code:'en',limit:10,allow_live_request:true}
 for(const [name,endpoint,input] of [['seo_keyword_ideas','keyword_ideas',{keywords:['bottle']}],['seo_keyword_suggestions','keyword_suggestions',{keyword:'bottle'}]]){
  const result=await queryResearch(name,{...input,...market},env,async(url,opt)=>{
   assert.ok(url.endsWith('/google/'+endpoint+'/live'))
   assert.deepEqual(JSON.parse(opt.body),[{...input,location_code:2840,language_code:'en',limit:10}])
   return Response.json({status_code:20000,cost:0.01212,tasks:[{status_code:20000,result:[{total_count:5,items:[{keyword:'bottle machine',keyword_info:{search_volume:100,cpc:2},search_intent_info:{main_intent:'commercial',foreign_intent:['transactional']}}]}]}]})
  })
  assert.equal(result.items[0].search_volume,100)
  assert.equal(result.items[0].seo_kd,null)
  assert.equal(result.items[0].main_intent,'commercial')
  assert.equal(result.location_code,2840)
 }
 const intent=await queryResearch('seo_search_intent',{keywords:['bottle'],allow_live_request:true},env,async(url,opt)=>{
  assert.ok(url.endsWith('/google/search_intent/live'))
  assert.deepEqual(JSON.parse(opt.body),[{keywords:['bottle']}])
  return Response.json({status_code:20000,cost:0.01212,tasks:[{status_code:20000,result:[{items:[{keyword:'bottle',keyword_intent:{label:'commercial',probability:0.8},secondary_keyword_intents:[{label:'informational',probability:0.1}]}]}]}]})
 })
 assert.equal(intent.scope,'provider_intent')
 assert.equal(intent.location_code,null)
 assert.equal(intent.items[0].intent_probability,0.8)
 assert.equal(intent.items[0].secondary_intents[0].label,'informational')
})

test('new Labs and original keyword tools share the monthly ledger and cache',async()=>{
 const {queryResearch}=await import('../src/mcp/research.js')
 const before=Date.now
 const store=new Map(),cache={match:key=>store.get(key)?.clone(),put:(key,value)=>store.set(key,value)}
 const e={...env,SEO_MCP_HOST:'example.org',SEO_MCP_EMAIL:'owner@example.org',SEO_MCP_AUD:'app'}
 const a={keywords:['bottle'],allow_live_request:true}
 try{
  Date.now=()=>Date.parse('2033-01-01T00:00:00Z')
  await queryResearch('seo_search_intent',a,e,async()=>Response.json({status_code:20000,cost:0.01212,tasks:[{status_code:20000,result:[{items:[{keyword:'bottle'}]}]}]}),cache)
  const hit=await queryResearch('seo_search_intent',{keywords:['bottle']},{...e,DATAFORSEO_ENABLED:'false'},noNet,cache)
  assert.equal(hit.mode,'cache')
  assert.equal(hit.actual_cost_usd,0)
  assert.equal((await queryResearch('seo_search_intent',{keywords:['bottle']},{...e,SEO_MCP_EMAIL:'other@example.org'},noNet,cache)).mode,'quote')
  sql.prepare('INSERT INTO seo_mcp_charges_v1(month,id,micros) VALUES(?,?,?)').run('2033-01','fixture-preexisting',9987880)
  assert.equal((await queryResearch('seo_search_intent',{keywords:['other'],allow_live_request:true},e,noNet)).mode,'budget_exhausted')
  assert.equal((await query({...args,allow_live_request:true},e,noNet)).mode,'budget_exhausted')
 }finally{Date.now=before}
})

test('Labs unknown charge retains reservation; exceptional charge blocks further calls',async()=>{
 const {queryResearch}=await import('../src/mcp/research.js')
 const original=Date.now
 try{
  Date.now=()=>Date.parse('2034-01-05T00:00:00Z')
  const a={keywords:['bottle'],allow_live_request:true}
  let calls=0
  const fail=await queryResearch('seo_search_intent',a,env,async()=>{calls++;throw Error('timeout')})
  assert.equal(calls,1)
  assert.equal(fail.mode,'provider_error')
  assert.equal(fail.actual_cost_usd,null)
  assert.equal(fail.reserved_usd,0.1)
  const anomaly=await queryResearch('seo_search_intent',a,env,async()=>Response.json({status_code:20000,cost:0.2,tasks:[{status_code:20000,result:[{items:[]}]}]}))
  assert.equal(anomaly.pricing_alert,true)
  assert.equal((await queryResearch('seo_search_intent',a,env,noNet)).mode,'budget_exhausted')
  assert.equal((await query({...args,allow_live_request:true},env,noNet)).mode,'budget_exhausted')
 }finally{Date.now=original}
})
