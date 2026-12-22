(() => {
  const $ = id => document.getElementById(id)
  let plan = [], busy = false
  const key = v => v.trim().replace(/\s+/g, ' ').toLowerCase()
  function reset() {
    plan = []
    $('panel').hidden = $('live').disabled = true
    $('live').textContent = '确认付费查询'
    $('status').textContent = '请重新检查缓存和费用。'
  }
  $('words').oninput = reset
  async function call(keywords, paid) {
    const res = await fetch('/mcp', {
      method:'POST', credentials:'same-origin', redirect:'error', cache:'no-store',
      headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:crypto.randomUUID(),method:'tools/call',
        params:{name:'seo_keywords',arguments:{scope:'worldwide',keywords,allow_live_request:paid}}})
    })
    if(!res.ok) throw Error('接口返回 HTTP '+res.status+'，请检查正式站 Cloudflare Access 授权。')
    const response = await res.json()
    if(response.error) throw Error('接口未接受查询，请检查关键词格式或缓存服务。')
    const data = JSON.parse(response.result.content[0].text)
    if(data.scope!=='worldwide' || data.location_code!=null || data.language_code!=null) throw Error('全球范围校验失败。')
    return data
  }
  function render() {
    $('rows').replaceChildren()
    const stamps = []
    let cost = 0
    for(const [i,b] of plan.entries()) {
      const d=b.data
      if(!d || d.mode==='quote')continue
      if(d.actual_cost_usd!=null) cost+=d.actual_cost_usd
      stamps.push('第 '+(i+1)+' 批 · '+(d.retrieved_at||d.mode)+' · '+(d.actual_cost_usd==null?'费用待核对':'$'+d.actual_cost_usd))
      for(const word of b.words) {
        const r=d.items?.find(x=>key(x.keyword)===word)
        const row=$('rows').insertRow()
        const source=({cache:'缓存',live:'实时',no_data:'无数据'})[d.mode]||d.mode
        for(const v of [word,r?.search_volume??'未返回',r?.ad_competition??'—',r?.cpc_usd??'—',source])row.insertCell().textContent=v
      }
    }
    $('dates').textContent=stamps.join(' / ')
    $('panel').hidden=!stamps.length
    return cost.toFixed(4)
  }
  async function run(paid) {
    if(busy || (paid && $('live').disabled))return
    busy=true
    $('quote').disabled=$('live').disabled=$('words').disabled=true
    let pending=false
    try {
      if(!paid) {
        reset()
        const words=[...new Set($('words').value.split(/\r?\n/).map(key).filter(Boolean))]
        if(!words.length||words.length>20||words.some(w=>w.length>80||w.split(' ').length>10))throw Error('请输入 1–20 个关键词，每个最多 80 字符、10 个单词。')
        while(words.length)plan.push({words:words.splice(0,10)})
      }
      for(const [i,b] of plan.entries()){
        if(paid && b.data?.mode!=='quote')continue
        $('status').textContent='正在处理第 '+(i+1)+' 批…'
        const d=await call(b.words,paid)
        b.data=d
        render()
        if(d.pricing_alert||d.settlement_pending||d.actual_cost_usd==null||d.reserved_usd)throw Error('费用尚未确认。')
        if(d.mode==='quote'&&!paid&&d.estimated_cost_usd>0&&d.estimated_cost_usd<=0.10) continue
        if(!['cache','live','no_data'].includes(d.mode))throw Error('查询停止 · '+d.mode+' '+(d.code||''))
      }
      const q=plan.filter(b=>b.data.mode==='quote')
      pending=!!q.length
      $('status').textContent=pending?'需付费 '+q.length+' 批，预计 $'+q.reduce((n,b)=>n+b.data.estimated_cost_usd,0).toFixed(2)+'，最多预留 $'+(q.length*.1).toFixed(2)+'。':'查询完成，本次费用 $'+render()
    }catch(err){
      $('status').textContent=(err instanceof TypeError?'无法连接查询服务，请检查正式站登录状态。':err.message)+(paid?' 请先核对账单，未自动重试。':'')
    }finally{
      busy=false
      $('words').disabled=$('quote').disabled=false
      $('live').disabled=!pending
    }
  }
  $('quote').onclick=()=>run(false)
  $('live').onclick=()=>run(true)
})()