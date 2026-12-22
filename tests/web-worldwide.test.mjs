import test from 'node:test'
import assert from 'node:assert/strict'
import {onRequestPost} from '../functions/api/v2/worldwide.js'
const env={SEO_MCP_HOST:'test.example',SEO_MCP_EMAIL:'test@example.com'}
const headers={Origin:'https://test.example','Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}
for(const [name,values,status] of [
 ['cross-origin',{Origin:'https://another.example'},403],
 ['missing identity',{},401],
 ['invalid assertion',{'Cf-Access-Authenticated-User-Email':env.SEO_MCP_EMAIL,'Cf-Access-Jwt-Assertion':'bad'},403],
 ['non-json',{'Content-Type':'text/plain'},403],
 ['cross-site',{'Sec-Fetch-Site':'cross-site'},403]
])test(name,async()=>{
 const request=new Request('https://test.example/api/v2/worldwide',{method:'POST',headers:{...headers,...values}})
 assert.equal((await onRequestPost({request,env})).status,status)
})
