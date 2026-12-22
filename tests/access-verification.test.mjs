import test from 'node:test'
import assert from 'node:assert/strict'
import {authorized} from '../functions/mcp.js'
test('valid signed Access application only, redirects refused',async()=>{
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])}
 const pair=await crypto.subtle.generateKey(alg,false,['sign','verify'])
 const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey)
 const env={SEO_MCP_TEAM:'my-team',SEO_MCP_HOST:'site.example',SEO_MCP_EMAIL:'owner@example.org',SEO_MCP_AUD:'test-app'}
 const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
 const data=encode({kid:'local',alg:'RS256'})+'.'+encode({iss:'https://my-team.cloudflareaccess.com',aud:['test-app'],email:env.SEO_MCP_EMAIL,exp:Date.now()/1000+120})
 const token=data+'.'+Buffer.from(await crypto.subtle.sign(alg,pair.privateKey,Buffer.from(data))).toString('base64url')
 const request=new Request('https://site.example/mcp',{headers:{'Cf-Access-Jwt-Assertion':token}})
 const old=globalThis.fetch
 try{
  globalThis.fetch=async(url,opts)=>{
    assert.equal(opts.redirect,'manual')
    return Response.json({keys:[{...jwk,kid:'local'}]})
  }
  assert.equal(await authorized(request,env),true)
  assert.equal(await authorized(request,{...env,SEO_MCP_AUD:'wrong-app'}),false)
  globalThis.fetch=async()=>Response.redirect('https://untrusted.example')
  assert.equal(await authorized(request,env),false)
 }finally{globalThis.fetch=old}
})
