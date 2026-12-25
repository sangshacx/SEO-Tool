import {executeQuery} from './paid-query.js'

const keywords={type:'array',minItems:1,maxItems:100,items:{type:'string',minLength:1,maxLength:80}}
const keyword={type:'string',minLength:1,maxLength:80}
const market={location_code:{type:'integer',minimum:1},language_code:{type:'string'}}
const limit={type:'integer',minimum:1,maximum:200,default:50}
const allow={type:'boolean',default:false,description:'Only true for an explicitly authorized paid request; otherwise cache or quote.'}
const definition=(name,description,required,properties)=>({
 name,description:description+' Cache first; quote before live. Shared USD 10/month connector budget.',
 inputSchema:{type:'object',additionalProperties:false,required,properties:{...properties,allow_live_request:allow}},
 annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true,idempotentHint:false}
})
export const researchTools=[
 definition('seo_competitor_keywords','Google organic ranked keywords for one competitor domain, with ranking URLs, traffic estimates and keyword metrics in one specified market. Sorted by volume, bounded sample.', ['domain','location_code','language_code'],{domain:{type:'string',maxLength:253,description:'Plain DNS domain, no scheme, URL, path or port.'},...market,limit}),
 definition('seo_keyword_ideas','DataForSEO Labs category-related seed keyword expansion with market volume, organic KD, ad competition, CPC and available search intent.', ['keywords','location_code','language_code'],{keywords:{...keywords,maxItems:10},...market,limit}),
 definition('seo_keyword_suggestions','Long-tail keyword expansion containing the seed phrase terms, with market metrics and available search intent.', ['keyword','location_code','language_code'],{keyword,...market,limit}),
 definition('seo_search_intent','DataForSEO classifier: primary and secondary search intents with probabilities. This endpoint does not accept country or language; do not describe it as market-specific or worldwide search volume.', ['keywords'],{keywords})
]
const validKeyword=k=>typeof k==='string'&&k.trim()&&k.length<=80&&k.trim().split(/\s+/).length<=10
const validKeywords=(ks,max)=>Array.isArray(ks)&&ks.length>=1&&ks.length<=max&&ks.every(validKeyword)
const validDomain=d=>typeof d==='string'&&d.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(d)
const intentFields=row=>({
 main_intent:row.search_intent_info?.main_intent??null,
 secondary_intents:row.search_intent_info?.foreign_intent??null,
 intent_updated_at:row.search_intent_info?.last_updated_time??null
})
const metrics=row=>({
 keyword:row.keyword??null,
 search_volume:row.keyword_info?.search_volume??null,
 seo_kd:row.keyword_properties?.keyword_difficulty??null,
 ad_competition:row.keyword_info?.competition??null,
 cpc_usd:row.keyword_info?.cpc??null,
 updated_at:row.keyword_info?.last_updated_time??null,
 ...intentFields(row)
})
const ranked=row=>{
 const serp=row.ranked_serp_element?.serp_item
 return {...metrics(row.keyword_data??{}),organic_rank:serp?.type==='organic'?serp.rank_group??null:null,
  absolute_rank:serp?.rank_absolute??null,ranking_url:serp?.url??null,
  estimated_monthly_traffic:serp?.etv??null,ranking_updated_at:row.ranked_serp_element?.last_updated_time??null}
}
const classifier=row=>({keyword:row.keyword??null,main_intent:row.keyword_intent?.label??null,
 intent_probability:row.keyword_intent?.probability??null,
 secondary_intents:Array.isArray(row.secondary_keyword_intents)?row.secondary_keyword_intents.map(i=>({label:i.label??null,probability:i.probability??null})):null})

export async function queryResearch(name,a,e,send=fetch,cache){
 const tool=researchTools.find(t=>t.name===name)
 if(!tool||!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!Object.hasOwn(tool.inputSchema.properties,k)))throw Error('invalid input')
 const {allow_live_request:live=false,location_code:loc,language_code:lang,limit:n=50}=a
 const intent=name==='seo_search_intent'
 if(typeof live!=='boolean'||(!intent&&(!Number.isSafeInteger(loc)||loc<1||typeof lang!=='string'||!/^\w[\w-]{1,9}$/.test(lang)||!Number.isSafeInteger(n)||n<1||n>200)))throw Error('invalid input')
 let endpoint,task,mapper,billable
 const scope=intent?'provider_intent':'market'
 const meta={scope,location_code:loc??null,language_code:lang??null,task_count:0,actual_cost_usd:0,
  period:intent?'Provider classification; market and classification date not returned':'Provider database snapshot; not real-time SERP or measured traffic',
  requested_limit:intent?null:n}
 if(name==='seo_competitor_keywords'){
  if(!validDomain(a.domain))throw Error('invalid domain')
  endpoint='ranked_keywords'
  const target=a.domain.toLowerCase()
  task={target,location_code:loc,language_code:lang,limit:n,item_types:['organic'],order_by:['keyword_data.keyword_info.search_volume,desc']}
  meta.target=target
  mapper=ranked;billable=n
 }else if(name==='seo_keyword_ideas'||name==='seo_keyword_suggestions'){
  const ideas=name==='seo_keyword_ideas'
  if(ideas?!validKeywords(a.keywords,10):!validKeyword(a.keyword))throw Error('invalid seeds')
  endpoint=ideas?'keyword_ideas':'keyword_suggestions'
  const seed=ideas?{keywords:a.keywords}:{keyword:a.keyword}
  task={...seed,location_code:loc,language_code:lang,limit:n}
  meta.seed_keywords=ideas?a.keywords:[a.keyword]
  mapper=metrics;billable=n
 }else{
  if(!validKeywords(a.keywords,100))throw Error('invalid keywords')
  endpoint='search_intent'
  task={keywords:a.keywords}
  meta.requested_keywords=a.keywords.length
  mapper=classifier;billable=a.keywords.length
 }
 endpoint='dataforseo_labs/google/'+endpoint+'/live'
 meta.source='DataForSEO '+endpoint
 // Current published rates: $0.012/task + $0.00012/result (intent: input keyword).
 // No premium parameters, arbitrary API paths, offsets, or multi-task requests.
 const price=(12000+120*billable)/1000000
 return executeQuery({endpoint,body:JSON.stringify([task]),meta,price,live,normalize:raw=>{
  const result=raw?.[0]
  if(!Array.isArray(result?.items))return null
  const items=result.items.slice(0,billable).map(mapper)
  return {total_count:result.total_count??null,loaded_count:items.length,items}
 }},e,send,cache)
}
