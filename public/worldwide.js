(() => {
  const $ = id => document.getElementById(id)
  let plan = [], busy = false, context={}
  const key = v => v.trim().replace(/\s+/g, ' ').toLowerCase()
  function reset() {
    plan = []
    $('rows').replaceChildren()
    $('panel').hidden = $('live').disabled = true
    $('live').textContent = '确认付费查询'
    $('status').textContent = '请重新检查缓存和费用。'
  }
  $('words').oninput = reset
  async function call(keywords, paid) {
    const res = await fetch('/api/v2/worldwide', {
      method:'POST', credentials:'same-origin', redirect:'error', cache:'no-store',
      headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},
      body:JSON.stringify({...context,keywords,allow_live_request:paid})
    })
    const data=await res.json()
    if(!res.ok)throw Error('HTTP '+res.status+' · '+(data.error||'请检查正式站授权'))
    if(data.scope!==context.scope || data.location_code!==(context.location_code??null) || data.language_code!==(context.language_code??null)) throw Error('全球范围校验失败。')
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
        for(const v of [word,r?.search_volume??'未返回',context.scope==='market'?(r?.seo_kd??'无 KD'):'不适用',r?.ad_competition??'—',r?.cpc_usd??'—',source])row.insertCell().textContent=v
      }
    }
    $('dates').textContent=stamps.join(' / ')
    $('panel').hidden=!stamps.length
    return cost.toFixed(4)
  }

  const controls=['scope','country','lang','cap','words']
  for(const id of controls)$(id).oninput=()=>{reset();$('region').hidden=$('scope').value!=='market'}
  const task='sunny-batches-v4'
  const scope=()=>$('scope').value==='market'?{scope:'market',location_code:Number($('country').value),language_code:$('lang').value.trim().toLowerCase()}:{scope:'worldwide'}
  const fingerprint=()=>JSON.stringify([scope(),[...new Set($('words').value.split(/\r?\n/).map(key).filter(Boolean))]])
  let signature='',spent=0,unknown=false
  const checkpoint=()=>sessionStorage.setItem(task,JSON.stringify({signature,spent,unknown,plan,cap:$('cap').value}))
  function recover(){
    const saved=JSON.parse(sessionStorage.getItem(task)||'null')
    if(!saved)return
    const [c,words]=JSON.parse(saved.signature)
    $('scope').value=c.scope;$('region').hidden=c.scope!=='market'
    $('country').value=c.location_code||2840;$('lang').value=c.language_code||'en'
    $('words').value=words.join('\n');$('cap').value=saved.cap
    context=c;plan=saved.plan;spent=saved.spent;signature=saved.signature;unknown=saved.unknown
    render();$('status').textContent=unknown?'上次费用不明，先核对账单。':'已恢复本标签页的进度。重新检查缓存后可续查。'
  }
  async function run(paid){
    if(busy||paid&&$('live').disabled)return
    busy=true
    for(const id of [...controls,'live','quote'])$(id).disabled=true
    let pending=false
    try{
      if(unknown){
        if(paid||!confirm('有未确认扣费。仅在已核对账单后确认重查缓存并重新设定剩余预算。'))throw Error('请先核账。')
        unknown=false;signature='';$('cap').value='0'
      }
      const next=fingerprint(),[market,words]=JSON.parse(next)
      if(!words.length||words.length>200||words.some(w=>w.length>80||w.split(' ').length>10))throw Error('请输入 1–200 个词，每词不超过 80 字符、10 个单词。')
      if(market.scope==='market'&&(!Number.isSafeInteger(market.location_code)||market.location_code<1||!/^[a-z][a-z0-9-]{1,9}$/.test(market.language_code)))throw Error('请核对地区代码与语言。')
      if(paid&&next!==signature)throw Error('市场或关键词已变更，请重新报价。')
      if(!paid){
        const old=JSON.parse(sessionStorage.getItem(task)||'null')
        context=market;signature=next
        spent=old?.signature===next?old.spent:0
        plan=[]
        while(words.length)plan.push({words:words.splice(0,10)})
        if(old?.signature===next)for(const [i,b] of old.plan.entries())if(['live','no_data'].includes(b.data?.mode))plan[i]=b
        render()
      }
      const cap=Number($('cap').value)
      const label=market.scope==='market'?market.location_code+' / '+market.language_code:'全球'
      const estimate=()=>plan.reduce((n,b)=>n+(b.data?.mode==='quote'?b.data.estimated_cost_usd:0),0)
      if(paid&&(!cap||cap>10||spent+estimate()>cap+1e-9||!confirm(label+' · 预计新增 $'+estimate().toFixed(6)+'，任务上限 $'+cap+'。确认付费？')))throw Error('未启动付费任务。')
      for(const [i,b] of plan.entries()){
        if(paid?b.data?.mode!=='quote':!!b.data)continue
        if(paid&&spent+0.10>cap+1e-9)throw Error('剩余预算不足以预留下一批 $0.10，已停止。')
        $('status').textContent=label+' · 第 '+(i+1)+' / '+plan.length+' 批'
        unknown=paid;checkpoint()
        const d=await call(b.words,paid)
        if(!Number.isFinite(d.actual_cost_usd)||d.actual_cost_usd<0||d.pricing_alert||d.settlement_pending||d.reserved_usd)throw Error('费用待核对。')
        spent+=d.actual_cost_usd
        if(!(d.mode==='quote'&&!paid&&d.estimated_cost_usd>0&&d.estimated_cost_usd<=.10)&&!['live','cache','no_data'].includes(d.mode))throw Error('已停止 '+d.mode)
        b.data=d;unknown=false;checkpoint();render()
      }
      const q=plan.filter(b=>b.data?.mode==='quote')
      const need=spent+estimate()
      pending=!!q.length&&cap<=10&&cap>=spent+.1-1e-9&&cap>=need-1e-9
      $('status').textContent=label+' · 已结算 $'+spent.toFixed(6)+(q.length?' · '+q.length+' 批待查，预计新增 $'+estimate().toFixed(6)+(pending?'':'。请核对上限，并重新检查缓存。'):' · 已完成')
    }catch(e){$('status').textContent=e.message+(unknown?' 未重试，请先核账。':'')}
    finally{busy=false;for(const id of [...controls,'quote'])$(id).disabled=false;$('live').disabled=!pending}
  }
  $('quote').onclick=()=>run(false);$('live').onclick=()=>run(true)
  function csv(name,rows){
    const cell=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"'
    const a=document.createElement('a');a.download=name+'.csv'
    a.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  $('export').onclick=()=>csv('metrics',[['scope','location','language','keyword','volume','organic_kd','status','retrieved','batch','batch_cost_once'],...plan.flatMap(({words,data:d},i)=>words.map((w,j)=>{
    const item=d?.items?.find(r=>key(r.keyword)===w)
    return [context.scope,context.location_code,context.language_code,w,item?.search_volume,item?.seo_kd,d?.mode==='quote'||!d?'unqueried':item?d.mode:'no_record',d?.retrieved_at,i+1,j?'':d?.actual_cost_usd]
  }))])
  recover()
  const storage='sunny-evidence-1'
  const read=()=>JSON.parse(localStorage.getItem(storage)||'{}')
  const safeUrl=s=>!s||/^https?:\/\/[^\s]+$/i.test(s)
  function display(){
    $('evidence').replaceChildren()
    const out=[['date','keyword','market','language','device','rank','title','domain','url','type','PAA','target','impressions','clicks','productClicks','estimates','qualifiedLeads']]
    for(const [k,v] of Object.entries(read())){
      const info=JSON.parse(k),results=Object.values(v.ranks),business=Object.values(v.pages)
      for(const item of results)out.push([...info,...item,...Array(6).fill('')])
      for(const row of business.length?business:[[]]){
        const tr=$('evidence').insertRow()
        if(row.length)out.push([...info,...Array(6).fill(''),...row])
        for(const x of [info.join(' · '),results.length+'/20',results.filter(a=>a[3]).length,row[0]||'—',row.slice(1,3).join(' / '),row.slice(3).join(' / ')])tr.insertCell().textContent=x
      }
    }
    return out
  }
  $('saveEvidence').onclick=()=>{
    try{
      const all=read()
      for(const id of ['organic','events'])for(const line of $(id).value.split(/\r?\n/).filter(x=>x.trim())){
        const fields=line.split('\t').map(x=>x.trim())
        const [date,word,market,lang,device,...r]=fields
        if(fields.length>11||!fields.slice(0,5).every(Boolean)||!device||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error('检查日期与前五列。')
        const k=JSON.stringify([date,key(word),key(market),key(lang),key(device)])
        const v=all[k]??={ranks:{},pages:{}}
        if(id==='organic'){
          if(!/^([1-9]|1\d|20)$/.test(r[0])||!r[1]||!safeUrl(r[3]))throw Error('检查自然位次、标题或网址。')
          while(r.length<6)r.push('')
          v.ranks[r[0]]=r
        }else{
          if(!r[0]||!safeUrl(r[0])||r.length!==6||r.slice(1).some(x=>!/^\d*$/.test(x)))throw Error('检查目标页与五列计数。未知留空。')
          v.pages[r[0]]=r
        }
      }
      localStorage.setItem(storage,JSON.stringify(all));display();$('notice').textContent='已合并，按同组位次或目标页更新。'
    }catch(e){$('notice').textContent=e.message}
  }
  $('downloadEvidence').onclick=()=>csv('evidence',display())
  $('erase').onclick=()=>{if(confirm('清除本浏览器的 SERP 与业务记录？')){localStorage.removeItem(storage);display();$('notice').textContent='已清除'}}
  display()
})()
