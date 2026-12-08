import { checkIntegration } from './integration.js';
import './geo/workspace.js';
import { receiveStrategyKeywords } from './content/workspace.js';
import { openSearchConsole } from './gsc.js';
import { MAX_ROWS } from './keywords/analysis.js';
import { keywordsForStrategy, loadKeywordRows } from './keywords/workbench.js';
import { apiFetch, providerAvailable } from './api.js';
import { cacheAge, cacheClear, cacheDelete, cacheGet, cacheKey, cacheSet, updateCacheStat } from './cache.js';
import { csvCell, dlCsv, escapeHtml, safeMarkup } from './ui.js';
import { addProjects, clearLegacyCredentials, deleteProject, exportLegacyData, importLegacyProjects,
  listProjects, showHistory, updateStatus } from './workspace.js';

let S={mySites:[],kwResults:{main:[],rel:[],q:[]},kwParentMap:{},kwInputSet:new Set(),sessionKws:0,sessionDomains:0};

clearLegacyCredentials();

function applyProjects(projects) {
  const current = new Map(S.mySites.map(site => [site.domain, site]));
  S.mySites = projects.map(project => current.get(project.domain) ?? project);
  renderMySites();
  updateDash();
}

async function initWorkspace() {
  updateCacheStat();
  if (!await updateStatus()) return;
  try {
    applyProjects(await listProjects());
  } catch (error) {
    document.getElementById('project-status').textContent = error.message;
  }
}

function invalidateSiteCache(domain) {
  cacheDelete(cacheKey('site', domain));
  runSiteExplorer();
}

let _lastKwCacheKey = null;
function invalidateKwCache() {
  if (_lastKwCacheKey) cacheDelete(_lastKwCacheKey);
  runKw();
}

const pageTitles={integrations:'ChatGPT / MCP',geo:'GEO 分析','content-strategy':'内容策略','search-console':'Search Console','keyword-workbench':'关键词工作台',history:'分析历史',dashboard:'仪表盘',batch:'批量域名分析','site-explorer':'站点分析','my-sites':'我的站点','keyword-explorer':'关键词分析','kw-detail':'关键词详情','backlinks':'外链分析'};
const pageSubs={'keyword-workbench':'',history:'DataForSEO · 最近 50 次请求',dashboard:'概览',batch:'一次分析最多200个域名 · 适合筛选 Guest Post 资源','site-explorer':'分析任意域名的 DR · 流量 · 关键词 · 外链 · DNS','my-sites':'监控你的站点','keyword-explorer':'搜索量 · KD · CPC · 相关词 · 问题词','kw-detail':'关键词深度分析','backlinks':'外链 · 引用域名'};

function nav(id,el){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  const pg=document.getElementById('page-'+id);if(pg)pg.classList.add('active');
  if(el)el.classList.add('active');
  else document.querySelectorAll('.nav-item').forEach(n=>{if(n.dataset.page===id)n.classList.add('active');});
  document.getElementById('topbar-title').textContent=(id === 'keyword-workbench' ? document.getElementById('kw-workbench-heading').textContent : pageTitles[id])||id;
  document.getElementById('topbar-sub').textContent=pageSubs[id]||'';
  document.getElementById('main-content').scrollTop=0;
  document.getElementById('mobile-nav').value=id;
  document.getElementById('api-banner').hidden=true;
  if (id === 'history') showHistory();
  if (id === 'search-console') openSearchConsole();
  if (id === 'integrations') checkIntegration();
}

function openApiModal() {
  document.getElementById('api-modal').showModal();
  updateStatus();
}
function closeApiModal() { document.getElementById('api-modal').close(); }

function fmt(n){if(n===null||n===undefined||n==='')return'—';n=Number(n);if(isNaN(n))return'—';if(n>=1e6)return(n/1e6).toFixed(1)+'M';if(n>=1e3)return(n/1e3).toFixed(1)+'K';return String(Math.round(n));}
function kdBdg(v){if(v==null)return'<span class="bdg b-na">N/A</span>';const n=Number(v);if(n<30)return`<span class="bdg b-easy">KD ${n}</span>`;if(n<60)return`<span class="bdg b-med">KD ${n}</span>`;return`<span class="bdg b-hard">KD ${n}</span>`;}
function drBdg(v){if(v==null)return'<span class="bdg b-na">权威 —</span>';const n=Math.round(Number(v));if(n>=200)return`<span class="bdg b-green">权威 ${n}</span>`;if(n>=50)return`<span class="bdg b-med">权威 ${n}</span>`;return`<span class="bdg b-na">权威 ${n}</span>`;}
function spark(arr){if(!arr||!arr.length)return'—';const max=Math.max(...arr)||1;return'<div class="spark">'+arr.map((v,i)=>{const h=Math.max(2,Math.round((v/max)*16));const c=i>0&&v>arr[i-1]?'up':i>0&&v<arr[i-1]?'dn':'';return`<div class="sb ${c}" style="height:${h}px"></div>`}).join('')+'</div>';}

function setProg(id,pct,lbl){const pw=document.getElementById(id+'-pw');if(pw){pw.style.display='block';document.getElementById(id+'-pf').style.width=pct+'%';if(lbl)document.getElementById(id+'-pl').textContent=lbl;}}
function hideProg(id){setTimeout(()=>{const pw=document.getElementById(id+'-pw');if(pw)pw.style.display='none';},800);}
function showErr(id,msg){const el=document.getElementById(id);if(el)el.insertAdjacentHTML('beforeend',safeMarkup(`<div class="alert alert-err" style="margin-top:12px">⚠ ${msg}</div>`));}
function openModal(title){_sortState={col:null,asc:false};document.getElementById('modal-title').textContent=title;document.getElementById('modal-body').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载中...</div>');document.getElementById('modal').classList.add('open');}
function closeModal(){document.getElementById('modal').classList.remove('open');}
document.getElementById('modal').addEventListener('click',e=>{if(e.target===document.getElementById('modal'))closeModal();});

/* SVG Line Chart */
function svgLineChart(data,labels,color,W2,H2){
  if(!data||data.length<2) return '<div style="text-align:center;padding:20px;font-size:12px;color:#4e5d78">数据不足</div>';
  var pad={t:16,r:20,b:42,l:58};
  var W=W2-pad.l-pad.r, H=H2-pad.t-pad.b;
  var maxV=0; for(var i=0;i<data.length;i++) if(data[i]>maxV) maxV=data[i]; if(!maxV) maxV=1;
  var pts=data.map(function(v,i){ return [pad.l+(i/(data.length-1||1))*W, pad.t+H-(v/maxV)*H]; });
  var polyStr=pts.map(function(p){return p[0].toFixed(1)+','+p[1].toFixed(1);}).join(' ');
  var fillStr=pad.l+','+(pad.t+H)+' '+polyStr+' '+(pad.l+W)+','+(pad.t+H);
  var yLines=''; var yTicks=5;
  for(var t=0;t<=yTicks;t++){
    var v=maxV/yTicks*t; var y=pad.t+H-(v/maxV)*H;
    var lbl=v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(0)+'K':Math.round(v).toString();
    yLines+='<line x1="'+pad.l+'" y1="'+y.toFixed(1)+'" x2="'+(pad.l+W)+'" y2="'+y.toFixed(1)+'" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>';
    yLines+='<text x="'+(pad.l-8)+'" y="'+(y+4).toFixed(1)+'" text-anchor="end" font-size="11" fill="#6b7280" font-family="sans-serif">'+lbl+'</text>';
  }
  var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var xLabels=''; var xStep=Math.max(1,Math.floor((data.length-1)/6));
  for(var j=0;j<data.length;j+=xStep){
    var xp=pad.l+(j/(data.length-1||1))*W; var lb=labels[j]||'';
    if(/^\d{4}-\d{2}$/.test(lb)){ var yr=lb.slice(2,4); var mo=parseInt(lb.slice(5,7))-1; lb=MON[mo]+" '"+yr; }
    xLabels+='<line x1="'+xp.toFixed(1)+'" y1="'+(pad.t+H+2)+'" x2="'+xp.toFixed(1)+'" y2="'+(pad.t+H+8)+'" stroke="#374151" stroke-width="1"/>';
    xLabels+='<text x="'+xp.toFixed(1)+'" y="'+(pad.t+H+28)+'" text-anchor="middle" font-size="11" fill="#6b7280" font-family="sans-serif">'+lb+'</text>';
  }
  var circles=pts.map(function(p,k){return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3" fill="'+color+'" opacity="0"><title>'+(labels[k]||'')+': '+fmt(data[k])+'</title></circle>';}).join('');
  circles+='<circle cx="'+pts[pts.length-1][0].toFixed(1)+'" cy="'+pts[pts.length-1][1].toFixed(1)+'" r="4" fill="'+color+'"/>';
  var uid='g'+(Math.random()*99999|0);
  return '<svg viewBox="0 0 '+W2+' '+H2+'" style="width:100%;height:'+H2+'px;display:block;overflow:visible" xmlns="http://www.w3.org/2000/svg">'
    +'<defs><linearGradient id="'+uid+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="'+color+'" stop-opacity="0.3"/><stop offset="100%" stop-color="'+color+'" stop-opacity="0.02"/></linearGradient></defs>'
    +yLines+'<polygon points="'+fillStr+'" fill="url(#'+uid+')"/>'
    +'<polyline points="'+polyStr+'" fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>'
    +circles+xLabels+'</svg>';
}


function sliceHist(items,months){
  if(!items||!items.length) return items;
  if(!months||months===0) return items;
  // Try date-based filtering first
  var now=new Date();
  var cutoff=new Date(now.getFullYear(), now.getMonth()-months, 1);
  var filtered=items.filter(function(i){
    if(!i.date) return false;
    return new Date(i.date.slice(0,7)+'-01')>=cutoff;
  });
  // If date filtering gives fewer items than array slicing would, use array slice
  var sliced=items.slice(-months);
  return filtered.length>=sliced.length ? filtered : sliced;
}

function renderTrafficChart(items,months){
  const sl=sliceHist(items,months);
  const dates=sl.map(i=>(i.date||'').slice(0,7));
  const vals=sl.map(i=>i.metrics&&i.metrics.organic&&i.metrics.organic.etv||0);
  return svgLineChart(vals,dates,'#3b82f6',700,150);
}
function renderKwsChart(items,months){
  const sl=sliceHist(items,months);
  const dates=sl.map(i=>(i.date||'').slice(0,7));
  const vals=sl.map(i=>i.metrics&&i.metrics.organic&&i.metrics.organic.count||0);
  return svgLineChart(vals,dates,'#22c55e',300,150);
}
function updateCharts(months,btn){
  var items=window._histItems||[];
  if(!items.length) return;
  document.querySelectorAll('#chart-range-btns .stab').forEach(function(b){b.classList.remove('active');});
  if(btn) btn.classList.add('active');
  var sl=sliceHist(items,months);
  var dates=sl.map(function(i){return (i.date||'').slice(0,7);});
  var traffic=sl.map(function(i){return (i.metrics&&i.metrics.organic&&i.metrics.organic.etv)||0;});
  var kws=sl.map(function(i){return (i.metrics&&i.metrics.organic&&i.metrics.organic.count)||0;});
  var span=sl.length===items.length?'全部 '+items.length+'个月':sl.length+'个月 / 共'+items.length+'个月';
  var ct=document.getElementById('chart-traffic');
  var ck=document.getElementById('chart-kws');
  if(ct) ct.innerHTML=safeMarkup('<div style="font-size:12px;color:var(--text2);margin-bottom:8px">流量趋势 <span style="font-size:10px;color:var(--text3)">('+span+')</span></div>'+svgLineChart(traffic,dates,'#3b82f6',680,165));
  if(ck) ck.innerHTML=safeMarkup('<div style="font-size:12px;color:var(--text2);margin-bottom:8px">关键词数量 <span style="font-size:10px;color:var(--text3)">('+span+')</span></div>'+svgLineChart(kws,dates,'#22c55e',300,165));
}


function parseKwItem(item){
  const kd=item.keyword_data||item;
  return{kw:kd.keyword,sv:kd.keyword_info&&kd.keyword_info.search_volume,kd:kd.keyword_properties&&kd.keyword_properties.keyword_difficulty,cpc:kd.keyword_info&&kd.keyword_info.cpc,trend:kd.keyword_info&&kd.keyword_info.monthly_searches?kd.keyword_info.monthly_searches.slice(-6).map(m=>m.search_volume):[]};
}
const QW=['what','how','why','when','which','where','who','can','does','is','are','will','should','do'];
function isQ(kw){const l=(kw||'').toLowerCase();return QW.some(w=>l.startsWith(w+' '));}

/* DASHBOARD */
function updateDash(){
  document.getElementById('d-sites').textContent=S.mySites.length;
  document.getElementById('d-kws').textContent=S.sessionKws;
  document.getElementById('d-domains').textContent=S.sessionDomains;
  const preview=document.getElementById('dash-sites-preview');
  if(!preview)return;
  if(S.mySites.length){
    preview.innerHTML=safeMarkup('<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%, 280px),1fr));gap:10px">'+
    S.mySites.slice(0,6).map(s=>`<div class="site-card" style="cursor:pointer" data-click="viewSiteTarget" data-value="${escapeHtml(s.domain)}">
      <div class="site-favicon">${s.domain.charAt(0).toUpperCase()}</div>
      <div class="site-info"><div class="site-name">${escapeHtml(s.domain)}</div>
      <div class="site-metrics"><span class="site-metric">DR <strong>${s.dr!=null?Math.round(s.dr):'—'}</strong></span><span class="site-metric">流量 <strong>${fmt(s.traffic)}</strong></span><span class="site-metric">关键词 <strong>${fmt(s.kws)}</strong></span></div></div>
    </div>`).join('')+'</div>');
  }else{preview.innerHTML=safeMarkup('<div class="empty-state"><p>还没有添加站点，前往「我的站点」添加</p></div>');}
}

/* MY SITES */
function renderMySites(){
  const el=document.getElementById('my-sites-list');if(!el)return;
  if(!S.mySites.length){el.innerHTML=safeMarkup('<div class="empty-state"><p>在上方输入域名添加监控站点</p></div>');return;}
  el.innerHTML=safeMarkup('<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%, 320px),1fr));gap:12px">'+
  S.mySites.map((s,i)=>`<div class="site-card">
    <div class="site-favicon">${s.domain.charAt(0).toUpperCase()}</div>
    <div class="site-info" data-click="viewSiteTarget" data-value="${escapeHtml(s.domain)}" style="flex:1;cursor:pointer">
      <div class="site-name">${s.domain.replace(/\/$/,'')}</div>
      <div class="site-url">${s.fetched?'更新于 '+s.fetched:'尚未获取'}</div>
      <div class="site-metrics">
        <span class="site-metric">DR <strong>${s.dr!=null?Math.round(s.dr):'—'}</strong></span>
        <span class="site-metric">流量 <strong>${fmt(s.traffic)}</strong></span>
        <span class="site-metric">关键词 <strong>${fmt(s.kws)}</strong></span>
        <span class="site-metric">外链 <strong>${fmt(s.backlinks)}</strong></span>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px">
      <button class="btn-icon" data-click="refreshSiteIndex" data-offset="${i}" title="刷新"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg></button>
      <button class="btn-icon" data-click="removeSiteIndex" data-offset="${i}" style="color:var(--red);border-color:var(--red)" title="删除"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg></button>
    </div>
  </div>`).join('')+'</div>');
}

async function addMySite() {
  const input = document.getElementById('ms-input');
  const status = document.getElementById('project-status');
  const value = input.value.trim();
  if (!value) { status.textContent = '请输入域名'; return; }
  try {
    applyProjects(await addProjects([value]));
    input.value = '';
    status.textContent = '项目已同步。点击项目的刷新按钮查询指标。';
  } catch (error) {
    status.textContent = error.message;
  }
}

async function refreshSite(idx){
  const s=S.mySites[idx];
  if (!s) return;
  const cleanDomain=s.domain.replace(/^https?:\/\//,'').replace(/\/$/,'');
  try{
    const [bkData,ovData]=await Promise.all([
      apiFetch('POST','/api/dataforseo/backlinks/summary/live',[{target:cleanDomain,include_subdomains:true}]),
      apiFetch('POST','/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live',[{target:cleanDomain,location_code:2840,language_code:'en'}])
    ]);
    // FIX: just grab first result, no strict target matching
    (bkData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{s.dr=r.rank;s.backlinks=r.backlinks;s.ref_domains=r.referring_domains;s.ref_ips=r.referring_ips;}));
    (ovData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{const item=r.items&&r.items[0];if(item&&item.metrics){s.traffic=item.metrics.organic&&item.metrics.organic.etv;s.kws=item.metrics.organic&&item.metrics.organic.count;}}));
    s.fetched=new Date().toLocaleDateString('zh-CN');
    renderMySites();updateDash();
  }catch(e){alert('刷新失败: '+e.message);}
}

async function removeSite(idx) {
  const site = S.mySites[idx];
  if (!site || !confirm('确认删除？')) return;
  try {
    applyProjects(await deleteProject(site.domain));
    document.getElementById('project-status').textContent = '项目已删除。分析历史仍可查看。';
  } catch (error) {
    document.getElementById('project-status').textContent = error.message;
  }
}
function viewSite(domain){document.getElementById('se-input').value=domain;nav('site-explorer',null);setTimeout(()=>runSiteExplorer(),100);}

/* SITE EXPLORER */
async function runSiteExplorer(){
  var rawInput=document.getElementById('se-input').value.trim();
  var urlObj=null;
  try{ urlObj=new URL(rawInput.startsWith('http')?rawInput:'https://'+rawInput); }catch(e){}
  const domain=urlObj?urlObj.hostname:rawInput.replace(/^https?:\/\//,'').replace(/\/.*/,'').replace(/\/$/,'');
  const inputPath=urlObj&&urlObj.pathname&&urlObj.pathname!=='/'?urlObj.pathname:null;
  const fullPageUrl=inputPath?('https://'+domain+inputPath):null;
  // If a full page URL entered, run page-level analysis
  if(!urlObj || !/^https?:$/.test(urlObj.protocol) || !domain.includes('.')){showErr('se-res','请输入域名');return;}
  if(!providerAvailable()){
    document.getElementById('se-res').innerHTML=safeMarkup('');
    showErr('se-res','请在右上角查看登录与 API 启用状态');
    openApiModal();
    return;
  }
  if(fullPageUrl){ runPageAnalysis(fullPageUrl,domain); return; }
  document.getElementById('se-res').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>正在分析 '+domain+'...</div>');
  setProg('se',5,'初始化...');
  try{
    // Check cache first
    const seCacheKey = cacheKey('site', domain);
    const seCache = cacheGet(seCacheKey);
    if (seCache) {
      const age = cacheAge(seCacheKey);
      setProg('se',100,'从缓存加载');
      const {bk,ov,topRd,topKws,histItems,dnsData,aRecords,rdOvMap,rdDnsMap} = seCache;
      S.sessionDomains++;updateDash();
      renderSiteExplorer(domain,bk,ov,topRd,topKws,histItems,dnsData,aRecords,age,rdOvMap||{},rdDnsMap||{});
      hideProg('se');
      return;
    }

    setProg('se',15,'获取外链和流量数据...');
    // Run all in parallel, each with individual catch so one failure doesn't block others
    const [bkData,ovData,rdData,kwData2,histData,dnsData]=await Promise.all([
      apiFetch('POST','/api/dataforseo/backlinks/summary/live',[{target:domain,include_subdomains:true}]).catch(e=>({_err:e.message,tasks:[]})),
      apiFetch('POST','/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live',[{target:domain,location_code:2840,language_code:'en'}]).catch(()=>({tasks:[]})),
      apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:domain,limit:10,order_by:['rank,desc'],include_subdomains:true}]).catch(()=>({tasks:[]})),
      apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{target:domain,location_code:2840,language_code:'en',limit:10,order_by:['keyword_data.keyword_info.search_volume,desc']}]).catch(()=>({tasks:[]})),
      apiFetch('POST','/api/dataforseo/dataforseo_labs/google/historical_rank_overview/live',[{target:domain,location_code:2840,language_code:'en',date_from:'2020-01-01'}]).catch(()=>({tasks:[]})),
      // DNS: A record for IP, NS for nameservers, MX for mail, TXT for verification
      Promise.all([
        fetch('https://dns.google/resolve?name='+domain+'&type=A'),
        fetch('https://dns.google/resolve?name='+domain+'&type=NS'),
        fetch('https://dns.google/resolve?name='+domain+'&type=MX'),
        fetch('https://dns.google/resolve?name='+domain+'&type=TXT')
      ]).then(rs=>Promise.all(rs.map(r=>r.json()))).then(([a,ns,mx,txt])=>({a,ns,mx,txt})).catch(()=>null)
    ]);

    setProg('se',80,'解析数据...');

    // Parse backlinks - try multiple field paths DataForSEO may use
    let bk={rank:null,referring_domains:null,backlinks:null,referring_main_domains:null};
    (bkData.tasks||[]).forEach(t=>{
      (t.result||[]).forEach(r=>{
        // DataForSEO backlinks/summary fields
        if(r.rank!=null) bk.rank=r.rank;
        if(r.referring_domains!=null) bk.referring_domains=r.referring_domains;
        if(r.referring_main_domains!=null) bk.referring_domains=r.referring_main_domains; // alt field name
        if(r.backlinks!=null) bk.backlinks=r.backlinks;
        if(r.referring_ips!=null) bk.referring_ips=r.referring_ips;
      });
    });

    // Parse organic overview
    let ov={etv:null,kws:null};
    (ovData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{
      const item=r.items&&r.items[0];
      if(item&&item.metrics){
        ov.etv=item.metrics.organic&&item.metrics.organic.etv;
        ov.kws=item.metrics.organic&&item.metrics.organic.count;
      }
    }));

    // Get A record IP from DNS
    const aRecords=(dnsData&&dnsData.a&&dnsData.a.Answer||[]).filter(r=>r.type===1).map(r=>r.data);

    const topRd=[];
    (rdData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>topRd.push(...(r.items||[]).slice(0,10))));

    const topKws=[];
    (kwData2.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>topKws.push(...(r.items||[]).slice(0,10))));

    let histItems=[];
    (histData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{
      histItems=[...(r.items||[])].sort((a,b)=>a.date>b.date?1:-1);
    }));

    // Fetch organic+traffic data AND A-record IPs for referring domains
    let rdOvMap=Object.create(null), rdDnsMap=Object.create(null);
    if(topRd.length){
      const rdDomains=topRd.map(r=>r.domain).filter(Boolean).slice(0,10);
      setProg('se',88,'获取引用域名详情...');
      const [rdOvData,...rdDnsResults]=await Promise.all([
        apiFetch('POST','/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live',
          rdDomains.map(d=>({target:d,location_code:2840,language_code:'en'}))).catch(()=>({tasks:[]})),
        ...rdDomains.map(d=>
          fetch('https://dns.google/resolve?name='+d+'&type=A').then(r=>r.json()).catch(()=>null)
        )
      ]);
      (rdOvData.tasks||[]).forEach(t=>{
        const tgt=t.data&&t.data.target||'';
        (t.result||[]).forEach(r=>{
          const item=r.items&&r.items[0];
          if(item&&item.metrics) rdOvMap[tgt]={etv:item.metrics.organic&&item.metrics.organic.etv,kws:item.metrics.organic&&item.metrics.organic.count};
        });
      });
      rdDomains.forEach((d,i)=>{
        const dns=rdDnsResults[i];
        const aRecs=(dns&&dns.Answer||[]).filter(r=>r.type===1).map(r=>r.data);
        if(aRecs.length) rdDnsMap[d]=aRecs[0];
      });
    }

    S.sessionDomains++;updateDash();
    setProg('se',100,'完成');
    // Save to cache
    const hasSomeData=(bk.rank!=null||bk.referring_domains!=null||bk.backlinks!=null)||(ov.etv!=null||ov.kws!=null);
    if(hasSomeData){cacheSet(cacheKey('site',domain),{bk,ov,topRd,topKws,histItems,dnsData,aRecords,rdOvMap,rdDnsMap});updateCacheStat();}
    renderSiteExplorer(domain,bk,ov,topRd,topKws,histItems,dnsData,aRecords,null,rdOvMap,rdDnsMap);
  }catch(e){document.getElementById('se-res').innerHTML=safeMarkup('');showErr('se-res',e.message);}
  finally{hideProg('se');}
}

function renderSiteExplorer(domain,bk,ov,topRd,topKws,histItems,dnsData,aRecords,fromCache,rdOvMap,rdDnsMap){
  const hasBacklinkData=bk&&(bk.rank!=null||bk.referring_domains!=null||bk.backlinks!=null);
  const cacheBadge=fromCache?`<span style="font-size:11px;background:var(--gbg);color:var(--green);border:1px solid var(--green2);padding:2px 9px;border-radius:20px;margin-left:8px">💾 ${fromCache}</span>`:'';
  const hasOvData=ov&&(ov.etv!=null||ov.kws!=null);
  // Metrics row
  let noDataWarn='';
  var pageUrlNote=(typeof inputPath!=='undefined'&&inputPath)?'<div class="alert alert-info" style="margin-bottom:12px">检测到你输入的是具体页面地址，已自动提取域名分析。点击「页面分析」标签可查看具体页面的外链和关键词。</div>':'';
  if(!hasBacklinkData&&!hasOvData){noDataWarn=`<div style="background:var(--abg);border:1px solid #92400e;border-radius:var(--rad);padding:20px;margin-bottom:20px">
    <div style="font-size:14px;font-weight:600;color:var(--amber);margin-bottom:8px">⚠ 暂无数据</div>
    <div style="font-size:13px;color:var(--text2);line-height:1.6">
      可能原因：① API未连接（请检查右上角API设置） ② 该域名数据库中无记录<br>
      <span data-click="invalidateSiteCacheTarget" data-value="${escapeHtml(domain)}" style="color:var(--blue);cursor:pointer;text-decoration:underline">🔄 清除缓存重新查询</span>
      &nbsp;·&nbsp;
      <span data-click="openApiAction" style="color:var(--blue);cursor:pointer;text-decoration:underline">⚙ 检查API设置</span>
    </div>
  </div>`;}
  let h=noDataWarn+`<div style="display:flex;align-items:center;margin-bottom:16px"><span style="font-size:13px;color:var(--text2)">${domain}</span>${cacheBadge}<button class="btn btn-ghost btn-sm" style="margin-left:auto" data-click="invalidateSiteCacheTarget" data-value="${escapeHtml(domain)}">🔄 重新查询</button></div><div class="grid-4">
    <div class="metric-card"><div class="metric-label">域名权重 DR</div><div class="metric-val">${bk.rank!=null?Math.round(bk.rank):'—'}</div><div class="metric-sub">DataForSEO 权威分（值越大越强）</div></div>
    <div class="metric-card"><div class="metric-label">引用域名数</div><div class="metric-val"><span class="link" data-click="showReferringDomainsTarget" data-value="${escapeHtml(domain)}">${fmt(bk.referring_domains)}</span></div><div class="metric-sub">点击查看详情</div></div>
    <div class="metric-card"><div class="metric-label">总外链数</div><div class="metric-val"><span class="link" data-click="showBacklinksTarget" data-value="${escapeHtml(domain)}">${fmt(bk.backlinks)}</span></div><div class="metric-sub">点击查看详情</div></div>
    <div class="metric-card"><div class="metric-label">A 记录 IP</div><div class="metric-val" style="font-size:13px;word-break:break-all">${aRecords&&aRecords.length?aRecords[0]:'—'}</div><div class="metric-sub">${aRecords&&aRecords.length>1?aRecords.slice(1).join(', '):'域名所在服务器IP'}</div></div>
  </div>
  <div class="grid-2">
    <div class="metric-card"><div class="metric-label">Organic 关键词</div><div class="metric-val"><span class="link" data-click="showOrganicKwsTarget" data-value="${escapeHtml(domain)}">${fmt(ov.kws)}</span></div><div class="metric-sub">点击查看</div></div>
    <div class="metric-card"><div class="metric-label">预估月流量</div><div class="metric-val">${fmt(ov.etv)}</div><div class="metric-sub">月均有机访问</div></div>
  </div>`;

  // Historical charts
  window._histItems=histItems;
  if(true){  // always show chart section
    h+=`<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">
      <span style="font-size:13px;font-weight:600">📊 历史趋势</span>
      <div style="display:flex;gap:4px;flex-wrap:wrap" id="chart-range-btns">
        <button class="stab active" data-click="chartSixMonthsAction">6个月</button>
        <button class="stab" data-click="chartYearAction">1年</button>
        <button class="stab" data-click="chartTwoYearsAction">2年</button>
        <button class="stab" data-click="chartAllAction">全部</button>
      </div>
    </div>
    <div class="overview-grid" id="chart-grid">
      <div class="chart-wrap" id="chart-traffic">
        <div class="chart-title">📈 月度流量趋势</div>
        ${renderTrafficChart(histItems,6)}
      </div>
      <div class="chart-wrap" id="chart-kws">
        <div class="chart-title">🔑 关键词数量趋势</div>
        ${renderKwsChart(histItems,6)}
      </div>
    </div>`;
  }

  // Sub tabs for details
  h+=`<div class="stabs">
    <button class="stab active" data-click="domainReferrersTabAction">引用域名 (${topRd.length})</button>
    <button class="stab" data-click="domainKeywordsTabAction">Top 关键词 (${topKws.length})</button>
    <button class="stab" data-click="loadPagesTab" data-value="${escapeHtml(domain)}">页面分析</button>
    <button class="stab" data-click="domainDnsTabAction">DNS 信息</button>
  </div>`;

  // Referring domains tab
  h+=`<div id="se-rd" class="se-stab stab-content active">`;
  if(topRd.length){
    h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:12px;color:var(--text3)">显示前 ${topRd.length} 个，按 DR 排序</span><span class="link" style="font-size:12px" data-click="showReferringDomainsTarget" data-value="${escapeHtml(domain)}">查看全部 →</span></div>`;
    h+=`<div class="table-wrap"><table><thead><tr>
      <th>引用域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th>
      <th>Organic 关键词</th><th>月流量</th><th>A 记录 IP</th>
    </tr></thead><tbody>`;
    topRd.forEach(r=>{
      const rdm=rdOvMap&&rdOvMap[r.domain]||{};
      const rdip=rdDnsMap&&rdDnsMap[r.domain]||'—';
      h+=`<tr>
        <td class="td-dm"><span class="link" data-click="viewSiteTarget" data-value="${escapeHtml(r.domain||'')}">${escapeHtml(r.domain||'—')}</span></td>
        <td>${drBdg(r.rank)}</td>
        <td>${fmt(r.referring_domains)}</td>
        <td>${fmt(r.backlinks)}</td>
        <td>${rdm.kws!=null?`<span class="link" data-click="showOrganicKwsTarget" data-value="${escapeHtml(r.domain||'')}" data-offset="0">${fmt(rdm.kws)}</span>`:'—'}</td>
        <td>${rdm.etv!=null?`<span class="link" data-click="viewSiteTarget" data-value="${escapeHtml(r.domain||'')}">${fmt(rdm.etv)}</span>`:'—'}</td>
        <td style="font-family:monospace;font-size:12px">${rdip}</td>
      </tr>`;
    });
    h+='</tbody></table></div>';
  }else h+='<div class="empty-state"><p>暂无引用域名数据</p></div>';
  h+='</div>';

  // Keywords tab
  h+=`<div id="se-kw" class="se-stab stab-content">`;
  if(topKws.length){
    h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:12px;color:var(--text3)">按搜索量排序</span><span class="link" style="font-size:12px" data-click="showOrganicKwsTarget" data-value="${escapeHtml(domain)}">查看全部 →</span></div>`;
    h+=`<div class="table-wrap"><table><thead><tr><th>关键词</th><th>月均搜索量</th><th>难度 KD</th><th>CPC</th><th>排名</th></tr></thead><tbody>`;
    topKws.forEach(item=>{
      const kd2=item.keyword_data||{};const ki=kd2.keyword_info||{};const kp=kd2.keyword_properties||{};
      const ranked=item.ranked_serp_element&&item.ranked_serp_element.serp_item;const pos=ranked&&ranked.rank_absolute||'—';
      h+=`<tr><td class="td-kw"><span class="link" data-click="keywordTarget" data-value="${escapeHtml((kd2.keyword||''))}">${escapeHtml(kd2.keyword||'—')}</span></td><td>${fmt(ki.search_volume)}</td><td>${kdBdg(kp.keyword_difficulty)}</td><td>${ki.cpc?'$'+Number(ki.cpc).toFixed(2):'—'}</td><td>${pos}</td></tr>`;
    });
    h+='</tbody></table></div>';
  }else h+='<div class="empty-state"><p>暂无关键词数据</p></div>';
  h+='</div>';

  // Pages tab
  h+='<div id="se-pages" class="se-stab stab-content">'
    +'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    +'<span style="font-size:12px;color:var(--text3)">按页面流量排序，显示该页面的关键词数和流量</span>'
    +'<button class="btn btn-ghost btn-sm" data-click="loadPagesTarget" data-value="'+escapeHtml(domain)+'">加载页面数据</button>'
    +'</div><div id="se-pages-content"><div style="text-align:center;padding:2rem;font-size:12px;color:var(--text3)">点击「加载页面数据」按需查询</div></div>'
    +'</div>';

  // Pages tab
  h+=`<div id="se-pages" class="se-stab stab-content">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <span style="font-size:12px;color:var(--text3)">按页面流量排序，显示该页面的关键词和外链</span>
      <button class="btn btn-ghost btn-sm" data-click="loadPagesTarget" data-value="${escapeHtml(domain)}">加载页面数据</button>
    </div>
    <div id="se-pages-content"><div style="text-align:center;padding:2rem;font-size:12px;color:var(--text3)">点击「加载页面数据」按需查询（避免不必要的费用）</div></div>
  </div>`;

  // DNS tab
  h+=`<div id="se-dns" class="se-stab stab-content">`;
  if(dnsData&&!dnsData.error){
    const aRecs=(dnsData.a&&dnsData.a.Answer||[]).filter(r=>r.type===1);
    const nsRecs=(dnsData.ns&&dnsData.ns.Answer||[]).filter(r=>r.type===2);
    const mxRecs=(dnsData.mx&&dnsData.mx.Answer||[]).filter(r=>r.type===15);
    const txtRecs=(dnsData.txt&&dnsData.txt.Answer||[]).filter(r=>r.type===16);
    h+=`<div class="dns-grid">
      <div class="dns-card"><h4>🖥 A 记录（IP 地址）</h4>${aRecs.length?aRecs.map(r=>`<div class="dns-record"><strong>${escapeHtml(r.data)}</strong> <span style="color:var(--text3);font-size:11px">TTL ${r.TTL}</span></div>`).join(''):'<div style="color:var(--text3);font-size:12px">无数据</div>'}</div>
      <div class="dns-card"><h4>🌐 NS 记录（域名服务器）</h4>${nsRecs.length?nsRecs.map(r=>`<div class="dns-record"><strong>${escapeHtml(r.data)}</strong></div>`).join(''):'<div style="color:var(--text3);font-size:12px">无数据</div>'}</div>
      <div class="dns-card"><h4>📧 MX 记录（邮件服务器）</h4>${mxRecs.length?mxRecs.map(r=>`<div class="dns-record"><strong>${escapeHtml(r.data)}</strong></div>`).join(''):'<div style="color:var(--text3);font-size:12px">无数据</div>'}</div>
      <div class="dns-card"><h4>📝 TXT 记录</h4>${txtRecs.length?txtRecs.slice(0,5).map(r=>`<div class="dns-record" style="font-size:11px">${escapeHtml(r.data)}</div>`).join(''):'<div style="color:var(--text3);font-size:12px">无数据</div>'}</div>
    </div>`;
  }else{h+='<div class="empty-state"><p>DNS 查询失败或无数据</p></div>';}
  h+='</div>';

  document.getElementById('se-res').innerHTML=safeMarkup(h);
}

function switchSTab(id,el,cls){
  document.querySelectorAll('.'+cls).forEach(c=>c.classList.remove('active'));
  el.closest('.stabs').querySelectorAll('.stab').forEach(b=>b.classList.remove('active'));
  el.classList.add('active');
  const target=document.getElementById(id);if(target)target.classList.add('active');
}


/* BACKLINKS PAGE */
async function runBacklinks(){
  const domain=document.getElementById('bl-input').value.trim().replace(/^https?:\/\//,'').replace(/\/$/,'');
  if(!domain){document.getElementById('bl-res').innerHTML=safeMarkup('<div class="alert alert-err" style="margin-top:12px">⚠ 请输入域名</div>');return;}
  document.getElementById('bl-res').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载外链数据...</div>');
  setProg('bl',10,'发送请求...');
  try{
    const [bkData,rdData]=await Promise.all([
      apiFetch('POST','/api/dataforseo/backlinks/backlinks/live',[{target:domain,limit:20,order_by:['rank,desc'],mode:'as_is',include_subdomains:true}]),
      apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:domain,limit:20,order_by:['rank,desc'],include_subdomains:true}])
    ]);
    setProg('bl',80,'处理数据...');
    const bkItems=[],rdItems=[];
    (bkData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{bkItems.push(...(r.items||[]));}));
    (rdData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{rdItems.push(...(r.items||[]));}));
    let h=`<div class="stabs">
      <button class="stab active" data-click="backlinksTabAction">外链列表 (${bkItems.length})</button>
      <button class="stab" data-click="backlinkReferrersTabAction">引用域名 (${rdItems.length})</button>
    </div>
    <div id="bl-bk" class="bl-stab stab-content active">`;
    if(bkItems.length){
      h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:12px;color:var(--text3)">${bkItems.length} 条外链</span><button class="btn btn-ghost btn-sm" data-click="exportBacklinksAction">↓ 导出 CSV</button></div>`;
      h+=`<div class="table-wrap"><table><thead><tr><th style="min-width:200px">来源页面</th><th style="min-width:160px">目标页面</th><th>锚文本</th><th>DR</th><th>类型</th><th>首次发现</th></tr></thead><tbody>`;
      bkItems.forEach(item=>{const fromUrl=item.url_from||'';const df=item.dofollow?'<span class="bdg b-green">dofollow</span>':'<span class="bdg b-na">nofollow</span>';const date=item.first_seen?item.first_seen.split('T')[0]:'—';h+=`<tr><td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><a href="${escapeHtml(fromUrl)}" target="_blank" rel="noopener noreferrer" class="link">${escapeHtml(fromUrl.replace(/^https?:\/\//,'').slice(0,50))}</a></td><td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--text3)">${(item.url_to||'').replace(/^https?:\/\//,'').slice(0,40)}</td><td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.anchor||'—')}</td><td>${drBdg(item.rank)}</td><td>${df}</td><td style="font-size:12px;color:var(--text3)">${date}</td></tr>`;});
      h+='</tbody></table></div>';
      window._blItems=bkItems;
    }else h+='<div class="empty-state"><p>暂无外链数据</p></div>';
    h+=`</div><div id="bl-rd" class="bl-stab stab-content">`;
    if(rdItems.length){
      h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:12px;color:var(--text3)">${rdItems.length} 个引用域名</span><button class="btn btn-ghost btn-sm" data-click="exportReferrersAction">↓ 导出 CSV</button></div>`;
      h+=`<div class="table-wrap"><table><thead><tr><th>引用域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th></tr></thead><tbody>`;
      rdItems.forEach(r=>{h+=`<tr><td class="td-dm"><span class="link" data-click="analyzeBacklinksTarget" data-value="${escapeHtml(r.domain||'')}">${escapeHtml(r.domain||'—')}</span></td><td>${drBdg(r.rank)}</td><td>${fmt(r.referring_domains)}</td><td>${fmt(r.backlinks)}</td></tr>`;});
      h+='</tbody></table></div>';
      window._rdItems=rdItems;
    }else h+='<div class="empty-state"><p>暂无引用域名数据</p></div>';
    h+='</div>';
    document.getElementById('bl-res').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('bl-res').innerHTML=safeMarkup('');document.getElementById('bl-res').innerHTML=safeMarkup(`<div class="alert alert-err">⚠ ${e.message}</div>`);}
  finally{hideProg('bl');}
}

function exportBkCsv(){
  if(!window._blItems||!window._blItems.length){alert('无数据');return;}
  dlCsv('来源URL,目标URL,锚文本,DR,dofollow\n'+window._blItems.map(i=>`${csvCell(i.url_from)},${csvCell(i.url_to)},${csvCell(i.anchor)},${i.rank||''},${i.dofollow||false}`).join('\n'),'backlinks.csv');
}
function exportRdCsv(){
  if(!window._rdItems||!window._rdItems.length){alert('无数据');return;}
  dlCsv('域名,DR,引用域名数,总外链数\n'+window._rdItems.map(i=>`${csvCell(i.domain)},${i.rank||''},${i.referring_domains||''},${i.backlinks||''}`).join('\n'),'referring_domains.csv');
}

/* KEYWORD EXPLORER */
const LOC_FLAGS={2840:'🇺🇸',2826:'🇬🇧',2276:'🇩🇪',2250:'🇫🇷',2036:'🇦🇺',2124:'🇨🇦',2392:'🇯🇵',2356:'🇮🇳',2076:'🇧🇷',2528:'🇳🇱',2380:'🇮🇹',2724:'🇪🇸'};
const SE_SUG={google:'dataforseo_labs/google/keyword_suggestions/live',bing:'dataforseo_labs/bing/related_keywords/live'};
const GOOGLE_IDEAS = 'dataforseo_labs/google/keyword_ideas/live';

const KEYWORD_COUNTRIES = {2840:'US',2826:'GB',2276:'DE',2250:'FR',2036:'AU',2124:'CA',2392:'JP',2356:'IN',2076:'BR',2528:'NL',2380:'IT',2724:'ES'};

function keywordWithProvenance(item, task, location) {
  return { ...parseKwItem(item), source: task.seo_pro?.source,
    date: task.seo_pro?.queried_at?.slice(0, 10), country: KEYWORD_COUNTRIES[location], language: 'en' };
}

async function runKw(){
  const kws=document.getElementById('kw-input').value.split('\n').map(l=>l.trim()).filter(Boolean).slice(0,20);
  if(!kws.length){showErr('kw-res','请输入关键词');return;}
  const loc=parseInt(document.getElementById('kw-loc').value);
  const se=document.getElementById('kw-se').value||'google';
  document.getElementById('kw-btn').disabled=true;
  document.getElementById('kw-res').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>查询中 ('+se.toUpperCase()+')...</div>');
  setProg('kw',10,'获取关键词数据...');
  try{
    // Check cache
    const kwCacheKey = cacheKey('kw', kws.join(','), loc, se);
    const kwCache = cacheGet(kwCacheKey);
    if (kwCache) {
      const age = cacheAge(kwCacheKey);
      const {main,rel,q,parentMap,inputSet} = kwCache;
      const iSet = new Set(inputSet);
      S.kwResults={main,rel,q};S.kwParentMap=parentMap;S.kwInputSet=iSet;S.sessionKws+=main.length;updateDash();
      setProg('kw',100,'从缓存加载');
      renderKwResults(main,rel,q,parentMap,iSet,se,loc,age,[],[]);
      hideProg('kw');
      document.getElementById('kw-btn').disabled=false;
      return;
    }
    const sugPayload=kws.map(k=>({keyword:k,location_code:loc,language_code:'en',include_seed_keyword:true,limit:50}));
    const sugData=await apiFetch('POST','/api/dataforseo/'+(SE_SUG[se]||SE_SUG.google),sugPayload);
    setProg('kw',55,'获取问题词...');
    const qPayload=kws.map(k=>({keywords:[k],location_code:loc,language_code:'en',limit:40,filters:['keyword','like','%how%','or','keyword','like','%what%','or','keyword','like','%why%','or','keyword','like','%which%','or','keyword','like','%when%','or','keyword','like','%where%','or','keyword','like','%who%','or','keyword','like','%can%','or','keyword','like','%does%','or','keyword','like','%is %']}));
    let questData={tasks:[]};
    if (se === 'google') {
      try { questData = await apiFetch('POST', '/api/dataforseo/' + GOOGLE_IDEAS, qPayload); } catch { /* Suggestions remain available. */ }
    }
    setProg('kw',85,'整理数据...');
    if(sugData.status_code!==20000) throw new Error(sugData.status_message||'API错误');
    const main=[],rel=[],q=[];
    const inputSet=new Set(kws.map(k=>k.toLowerCase())),seen=new Set(),seenQ=new Set(),parentMap=Object.create(null);
    (sugData.tasks||[]).forEach((t,ti)=>{
      const seedKw=kws[ti]||'';let topSv=0,topKw='';
      (t.result||[]).forEach(r=>{
        if(r.seed_keyword_data){const row=keywordWithProvenance(r.seed_keyword_data,t,loc);if(row.kw){const lk=row.kw.toLowerCase();if(!seen.has(lk)){seen.add(lk);main.push(row);}}}
        (r.items||[]).forEach(item=>{
          const row=keywordWithProvenance(item,t,loc);if(!row.kw)return;const lk=row.kw.toLowerCase();
          if((row.sv||0)>topSv){topSv=row.sv||0;topKw=row.kw;}
          if(isQ(lk)){if(!seenQ.has(lk)){seenQ.add(lk);q.push(row);}}
          else if(!inputSet.has(lk)&&!seen.has(lk)){seen.add(lk);rel.push(row);}
        });
      });
      if(topKw)parentMap[seedKw.toLowerCase()]=topKw;
    });
    (questData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>(r.items||[]).forEach(item=>{const row=keywordWithProvenance(item,t,loc);if(row.kw&&!seenQ.has(row.kw.toLowerCase())){seenQ.add(row.kw.toLowerCase());q.push(row);}})));
    main.sort((a,b)=>{const ai=inputSet.has((a.kw||'').toLowerCase())?1:0,bi=inputSet.has((b.kw||'').toLowerCase())?1:0;return bi-ai||(b.sv||0)-(a.sv||0);});
    rel.sort((a,b)=>(b.sv||0)-(a.sv||0));q.sort((a,b)=>(b.sv||0)-(a.sv||0));
    S.kwResults={main,rel,q};S.kwParentMap=parentMap;S.kwInputSet=inputSet;S.sessionKws+=main.length;updateDash();
    // Save to cache (inputSet converted to Array for JSON serialization)
    // Only cache if we got real keyword data
    if(main.length>0||rel.length>0) { cacheSet(kwCacheKey, {main,rel,q,parentMap,inputSet:[...inputSet]});_lastKwCacheKey=kwCacheKey;updateCacheStat(); }
    // Build per-keyword seed metrics
    const kwMetrics=[];
    (sugData.tasks||[]).forEach((t,ti)=>{
      (t.result||[]).forEach(r=>{
        if(r.seed_keyword_data){const row=keywordWithProvenance(r.seed_keyword_data,t,loc);if(row.kw) kwMetrics.push(row);}
      });
    });
    setProg('kw',100,'完成');renderKwResults(main,rel,q,parentMap,inputSet,se,loc,null,kws,kwMetrics);
  }catch(e){document.getElementById('kw-res').innerHTML=safeMarkup('');showErr('kw-res',e.message);}
  finally{document.getElementById('kw-btn').disabled=false;hideProg('kw');}
}

function kwRow(r,showPT,parentMap,inputSet){
  const isSeed=inputSet&&inputSet.has((r.kw||'').toLowerCase());
  const pt=showPT&&parentMap&&parentMap[(r.kw||'').toLowerCase()]?`<span class="pt-badge">${parentMap[(r.kw||'').toLowerCase()]}</span>`:'—';
  const kwCell=`<span class="link" data-click="keywordTarget" data-value="${escapeHtml((r.kw||''))}">${isSeed?`<strong>${escapeHtml(r.kw)}</strong>`:r.kw||'—'}</span>`;
  return`<tr><td class="td-kw" title="${escapeHtml(r.kw)}">${kwCell}<button class="ckb copy-kw-btn" data-kw="${escapeHtml(r.kw||'')}" data-click="copyKeywordAction" style="background:none;border:none;cursor:pointer;padding:1px 4px;color:var(--text3);font-size:12px;visibility:hidden;margin-left:4px;vertical-align:middle;border-radius:3px" title="\u590d\u5236">\u2398</button></td><td>${fmt(r.sv)}</td><td>${kdBdg(r.kd)}</td><td>${r.cpc?'$'+Number(r.cpc).toFixed(2):'—'}</td><td>${spark(r.trend)}</td>${showPT?`<td>${pt}</td>`:''}</tr>`;
}

function kwTable(rows,showPT,parentMap,inputSet,pageSize,page){
  if(!rows||!rows.length)return'<div class="empty-state"><p>暂无数据</p></div>';
  const ps=pageSize||50,pg=page||0;
  const total=rows.length,pages=Math.ceil(total/ps);
  const slice=rows.slice(pg*ps,(pg+1)*ps);
  const ptCol=showPT?'<th style="min-width:140px">Parent Topic</th>':'';
  let h=`<div class="table-wrap"><table><thead><tr><th style="min-width:210px">关键词</th><th>月均搜索量</th><th>难度</th><th>CPC</th><th style="min-width:110px">近6月趋势</th>${ptCol}</tr></thead><tbody>${slice.map(r=>kwRow(r,showPT,parentMap,inputSet)).join('')}</tbody></table></div>`;
  if(pages>1){
    const tblId='kwtbl_'+Math.random().toString(36).slice(2,7);
    h+=`<div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding:0 4px">
      <span style="font-size:12px;color:var(--text3)">第 ${pg+1} / ${pages} 页，共 ${total} 条</span>
      <div style="display:flex;gap:6px">
        ${pg>0?`<button class="btn btn-ghost btn-sm" data-click="reRenderKwTableIndex" data-offset="${pg-1}">← 上一页</button>`:''}
        ${pg<pages-1?`<button class="btn btn-ghost btn-sm" data-click="reRenderKwTableIndex" data-offset="${pg+1}">下一页 →</button>`:''}
      </div>
    </div>`;
  }
  return h;
}

// Store rows for pagination re-render
const _kwTableData={};
function kwTablePaged(rows,showPT,parentMap,inputSet,containerId){
  _kwTableData[containerId]={rows,showPT,parentMap,inputSet};
  return kwTable(rows,showPT,parentMap,inputSet,50,0);
}
function reRenderKwTable(btn,newPage){
  const container=btn.closest('[data-kwtbl]')||btn.closest('.stab-content');
  if(!container)return;
  const id=container.id;
  const d=_kwTableData[id];
  if(!d)return;
  container.innerHTML=safeMarkup(kwTable(d.rows,d.showPT,d.parentMap,d.inputSet,50,newPage));
}

function renderKwResults(main,rel,q,parentMap,inputSet,se,loc,fromCache,origKws,kwMetrics){
  const flag=LOC_FLAGS[loc]||'🌐';
  const seLabel={google:'Google',bing:'Bing'}[se]||se;
  const vk=main.filter(r=>r.kd!=null);const avgKd=vk.length?Math.round(vk.reduce((s,r)=>s+r.kd,0)/vk.length):0;
  _kwTableData['kwr-main']={rows:main,showPT:true,parentMap,inputSet};
  _kwTableData['kwr-q']={rows:q,showPT:false,parentMap:null,inputSet:null};
  _kwTableData['kwr-rel']={rows:rel,showPT:false,parentMap:null,inputSet:null};
  const kwCacheBadge=fromCache?`<span style="font-size:11px;background:var(--gbg);color:var(--green);border:1px solid var(--green2);padding:2px 9px;border-radius:20px">💾 ${fromCache}</span>`:'';

  // Multi-keyword summary table (when > 1 kw entered)
  let multiKwHtml='';
  if(origKws&&origKws.length>1&&kwMetrics&&kwMetrics.length>0){
    multiKwHtml='<div style="margin-bottom:16px"><div style="font-size:13px;font-weight:600;margin-bottom:8px">\u8f93\u5165\u5173\u952e\u8bcd\u6982\u89c8</div>'
      +'<div class="table-wrap"><table><thead><tr>'
      +'<th>\u5173\u952e\u8bcd</th><th>\u6708\u5747\u641c\u7d22\u91cf</th><th>\u96be\u5ea6 KD</th><th>CPC</th><th>\u6311\u76d8\u5173\u952e\u8bcd</th>'
      +'</tr></thead><tbody>';
    kwMetrics.forEach(function(k){
      multiKwHtml+='<tr>'
        +'<td class="td-kw" style="cursor:pointer;color:var(--accent)" data-click="runKeywordTarget" data-value="'+escapeHtml(k.kw)+'">'+k.kw+'</td>'
        +'<td>'+fmt(k.sv)+'</td>'
        +'<td>'+kdBdg(k.kd)+'</td>'
        +'<td>'+(k.cpc?'$'+Number(k.cpc).toFixed(2):'—')+'</td>'
        +'<td><span class="link" data-click="keywordTarget" data-value="'+escapeHtml(k.kw)+'">'
        +'\u67e5\u770b\u8be6\u60c5 \u2192</span></td>'
        +'</tr>';
    });
    multiKwHtml+='</tbody></table></div>'
      +'<div style="font-size:11px;color:var(--text3);margin-top:6px">\u70b9\u51fb\u5173\u952e\u8bcd\u8fdb\u884c\u5355\u72ec\u67e5\u8be2\uff0c\u4e0b\u65b9\u663e\u793a\u6240\u6709\u5173\u952e\u8bcd\u7684\u76f8\u5173\u8bcd\u548c\u95ee\u9898\u8bcd</div>'
      +'</div>';
  }
  let h=multiKwHtml+`<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap">
    <span class="bdg b-blue">${seLabel}</span>
    <span class="bdg b-na">${flag}</span>
    ${kwCacheBadge}
    ${fromCache?`<button class="btn btn-ghost btn-sm" data-click="refreshKeywordAction">🔄 重新查询</button>`:''}
  </div>
  <div class="grid-4" style="margin-bottom:16px">
    <div class="metric-card"><div class="metric-label">主要关键词</div><div class="metric-val">${main.length}</div></div>
    <div class="metric-card"><div class="metric-label">问题词</div><div class="metric-val">${q.length}</div></div>
    <div class="metric-card"><div class="metric-label">扩展词</div><div class="metric-val">${rel.length}</div></div>
    <div class="metric-card"><div class="metric-label">平均 KD</div><div class="metric-val">${avgKd||'—'}</div></div>
  </div>
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
    <div class="stabs">
      <button class="stab active" data-click="primaryKeywordsTabAction">主要关键词 (${main.length})</button>
      <button class="stab" data-click="questionKeywordsTabAction">相关问题 (${q.length})</button>
      <button class="stab" data-click="relatedKeywordsTabAction">扩展相关词 (${rel.length})</button>
    </div>
    <button class="btn btn-ghost btn-sm" data-click="openKeywordWorkbench">在关键词工作台分析</button>
    <button class="btn btn-ghost btn-sm" data-click="exportKeywordsAction">↓ 导出全部 CSV</button>
  </div>
  <div id="kwr-main" class="kwr-stab stab-content active">${kwTable(main,true,parentMap,inputSet,50,0)}</div>
  <div id="kwr-q" class="kwr-stab stab-content">${kwTable(q,false,null,null,50,0)}</div>
  <div id="kwr-rel" class="kwr-stab stab-content">${kwTable(rel,false,null,null,50,0)}</div>`;
  document.getElementById('kw-res').innerHTML=safeMarkup(h);
}

function exportAllKwCsv(){
  const all=[...S.kwResults.main,...S.kwResults.rel,...S.kwResults.q];
  dlCsv('关键词,月均搜索量,KD,CPC\n'+all.map(r=>`${csvCell(r.kw)},${r.sv||''},${r.kd||''},${r.cpc||''}`).join('\n'),'keywords.csv');
}

async function openKwDetail(kw, market, engine){
  nav('kw-detail',null);
  document.getElementById('kw-detail-body').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载关键词详情...</div>');
  const loc=market || parseInt(document.getElementById('kw-loc').value)||2840;
  const se=engine || document.getElementById('kw-se').value||'google';
  const flag=LOC_FLAGS[loc]||'🌐';
  try{
    const [sugData,relData]=await Promise.all([
      apiFetch('POST','/api/dataforseo/'+(SE_SUG[se]||SE_SUG.google),[{keyword:kw,location_code:loc,language_code:'en',include_seed_keyword:true,limit:100}]),
      apiFetch('POST','/api/dataforseo/'+(se === 'bing' ? SE_SUG.bing : 'dataforseo_labs/google/related_keywords/live'),[{keyword:kw,location_code:loc,language_code:'en',limit:20}]).catch(()=>({tasks:[]}))
    ]);
    const sugs=[],rels=[];const seenS=new Set(),seenR=new Set();
    let seedInfo={sv:0,kd:0,cpc:0,trend:[]};
    (sugData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{
      if(r.seed_keyword_data){const row=parseKwItem(r.seed_keyword_data);seedInfo={sv:row.sv||0,kd:row.kd||0,cpc:row.cpc||0,trend:row.trend||[]};if(row.kw&&!seenS.has(row.kw)){seenS.add(row.kw);sugs.push(row);}}
      (r.items||[]).forEach(item=>{const row=parseKwItem(item);if(row.kw&&!seenS.has(row.kw)){seenS.add(row.kw);sugs.push(row);}});
    }));
    (relData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{(r.items||[]).forEach(item=>{const row=parseKwItem(item.keyword_data||item);if(row.kw&&!seenR.has(row.kw)){seenR.add(row.kw);rels.push(row);}});}));
    sugs.sort((a,b)=>(b.sv||0)-(a.sv||0));rels.sort((a,b)=>(b.sv||0)-(a.sv||0));
    const trendSvg=seedInfo.trend.length>1?svgLineChart(seedInfo.trend,seedInfo.trend.map((_,i)=>'M'+(i+1)),'#3b82f6',400,90):'';
    let h=`<div style="margin-bottom:24px">
      <h2 style="font-size:22px;font-weight:700;margin-bottom:12px">${kw}</h2>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
        ${kdBdg(seedInfo.kd)}<span class="bdg b-blue">搜索量 ${fmt(seedInfo.sv)}</span><span class="bdg b-na">CPC $${Number(seedInfo.cpc||0).toFixed(2)}</span>
        <span class="bdg b-purple">{{se_label}}</span><span class="bdg b-na">${flag}</span>
      </div>
      ${trendSvg?`<div class="chart-wrap" style="max-width:420px"><div class="chart-title">月度搜索量趋势</div>${trendSvg}</div>`:''}
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
      <div class="stabs">
        <button class="stab active" data-click="keywordSuggestionsTabAction">建议词 (${sugs.length})</button>
        <button class="stab" data-click="keywordRelatedTabAction">相关搜索 (${rels.length})</button>
        <button class="stab" data-click="serpTab" data-value="${escapeHtml(kw)}" data-offset="${loc}">🔍 SERP 排名</button>
      </div>
      <button class="btn btn-ghost btn-sm" data-click="exportKeywordDetailAction">↓ 导出 CSV</button>
    </div>
    <div id="kd-sug" class="kd-stab stab-content active">${kwTable(sugs,false,null,null,50,0)}</div>
    <div id="kd-rel" class="kd-stab stab-content">${kwTable(rels,false,null,null,50,0)}</div>
    <div id="kd-serp" class="kd-stab stab-content"><div class="loading" style="padding:2rem">点击上方「SERP 排名」标签加载</div></div>`;
    h=h.replace('{{se_label}}',{google:'Google',bing:'Bing'}[se]||se);
    document.getElementById('kw-detail-body').innerHTML=safeMarkup(h);
    _kwTableData['kd-sug']={rows:sugs,showPT:false,parentMap:null,inputSet:null};
    _kwTableData['kd-rel']={rows:rels,showPT:false,parentMap:null,inputSet:null};
  }catch(e){document.getElementById('kw-detail-body').innerHTML=safeMarkup(`<div class="alert alert-err">⚠ ${e.message}</div>`);}
}

/* MODALS WITH PAGINATION */
const MP={rd:{domain:'',offset:0,total:0,items:[]},bk:{domain:'',offset:0,total:0,items:[]},kws:{domain:'',offset:0,total:0,items:[]}};
const PAGE_SIZE=25;

async function showReferringDomains(domain,offset){
  offset=offset||0;
  if(offset===0){openModal('引用域名 — '+domain);MP.rd={domain,offset:0,total:0,items:[]};}
  else{document.getElementById('modal-body').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载中...</div>');}
  try{
    const rdData=await apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:domain,limit:PAGE_SIZE,offset,order_by:['rank,desc'],include_subdomains:true}]);
    let items=[],total=0;
    (rdData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{items.push(...(r.items||[]));total=r.total_count||items.length;}));
    MP.rd={domain,offset,total,items};
    const domains2=items.map(i=>i.domain).filter(Boolean);
    let ovMap={};
    if(domains2.length){
      try{
        const ovData=await apiFetch('POST','/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live',domains2.map(d=>({target:d,location_code:2840,language_code:'en'})));
        (ovData.tasks||[]).forEach(t=>{const tgt=t.data&&t.data.target||'';(t.result||[]).forEach(r=>{const item=r.items&&r.items[0];if(item&&item.metrics)ovMap[tgt]={etv:item.metrics.organic&&item.metrics.organic.etv,kws:item.metrics.organic&&item.metrics.organic.count};});});
      }catch(e){}
    }
    const pages=Math.ceil(total/PAGE_SIZE),curPage=Math.floor(offset/PAGE_SIZE);
    let h=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <span style="font-size:12px;color:var(--text3)">共 ${total} 个引用域名，第 ${curPage+1}/${pages||1} 页</span>
      <button class="btn btn-ghost btn-sm" data-click="exportReferrerDetailAction">↓ 导出 CSV</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>引用域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th><th>Organic 关键词</th><th>预估月流量</th><th>引用 IP 数</th></tr></thead><tbody>`;
    items.forEach(item=>{const ov=ovMap[item.domain]||{};h+=`<tr><td class="td-dm"><span class="link" data-click="viewSiteClose" data-value="${escapeHtml(item.domain||'')}">${escapeHtml(item.domain||'—')}</span></td><td>${drBdg(item.rank)}</td><td>${fmt(item.referring_domains)}</td><td>${fmt(item.backlinks)}</td><td>${fmt(ov.kws)}</td><td>${fmt(ov.etv)}</td><td>${fmt(item.referring_ips)}</td></tr>`;});
    h+='</tbody></table></div>';
    if(pages>1){h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
      <span style="font-size:12px;color:var(--text3)">${offset+1}–${Math.min(offset+PAGE_SIZE,total)} / ${total}</span>
      <div style="display:flex;gap:8px">
        ${offset>0?`<button class="btn btn-ghost btn-sm" data-click="showReferringDomainsTarget" data-value="${escapeHtml(domain)}" data-offset="${offset-PAGE_SIZE}">← 上一页</button>`:''}
        ${offset+PAGE_SIZE<total?`<button class="btn btn-ghost btn-sm" data-click="showReferringDomainsTarget" data-value="${escapeHtml(domain)}" data-offset="${offset+PAGE_SIZE}">下一页 →</button>`:''}
      </div>
    </div>`;}
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup(`<div class="alert alert-err">⚠ ${e.message}</div>`);}
}

async function showBacklinks(domain,offset){
  offset=offset||0;
  if(offset===0){openModal('外链详情 — '+domain);MP.bk={domain,offset:0,total:0,items:[]};}
  else{document.getElementById('modal-body').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载中...</div>');}
  try{
    const bkData=await apiFetch('POST','/api/dataforseo/backlinks/backlinks/live',[{target:domain,limit:PAGE_SIZE,offset,order_by:['rank,desc'],mode:'as_is',include_subdomains:true}]);
    let items=[],total=0;
    (bkData.tasks||[]).forEach(t=>(t.result||[]).forEach(r=>{items.push(...(r.items||[]));total=r.total_count||items.length;}));
    MP.bk={domain,offset,total,items};
    const pages=Math.ceil(total/PAGE_SIZE),curPage=Math.floor(offset/PAGE_SIZE);
    let h=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <span style="font-size:12px;color:var(--text3)">共 ${total} 条外链，第 ${curPage+1}/${pages||1} 页</span>
      <button class="btn btn-ghost btn-sm" data-click="exportBacklinkDetailAction">↓ 导出 CSV</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th style="min-width:200px">来源页面</th><th style="min-width:160px">目标页面</th><th>锚文本</th><th>DR</th><th>类型</th><th>首次发现</th></tr></thead><tbody>`;
    items.forEach(item=>{const fromUrl=item.url_from||'';const df=item.dofollow?'<span class="bdg b-green">dofollow</span>':'<span class="bdg b-na">nofollow</span>';const date=item.first_seen?item.first_seen.split('T')[0]:'—';h+=`<tr><td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><a href="${escapeHtml(fromUrl)}" target="_blank" rel="noopener noreferrer" class="link">${escapeHtml(fromUrl.replace(/^https?:\/\//,'').slice(0,50))}</a></td><td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--text3)">${(item.url_to||'').replace(/^https?:\/\//,'').slice(0,40)}</td><td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.anchor||'—')}</td><td>${drBdg(item.rank)}</td><td>${df}</td><td style="font-size:12px;color:var(--text3)">${date}</td></tr>`;});
    h+='</tbody></table></div>';
    if(pages>1){h+=`<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
      <span style="font-size:12px;color:var(--text3)">${offset+1}–${Math.min(offset+PAGE_SIZE,total)} / ${total}</span>
      <div style="display:flex;gap:8px">
        ${offset>0?`<button class="btn btn-ghost btn-sm" data-click="showBacklinksTarget" data-value="${escapeHtml(domain)}" data-offset="${offset-PAGE_SIZE}">← 上一页</button>`:''}
        ${offset+PAGE_SIZE<total?`<button class="btn btn-ghost btn-sm" data-click="showBacklinksTarget" data-value="${escapeHtml(domain)}" data-offset="${offset+PAGE_SIZE}">下一页 →</button>`:''}
      </div>
    </div>`;}
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup(`<div class="alert alert-err">⚠ ${e.message}</div>`);}
}


/* ===== SORT HELPER ===== */
var _sortState={col:null,asc:false};

function sortTable(col,allLoaded,locCode){
  if(_sortState.col===col){ _sortState.asc=!_sortState.asc; }
  else { _sortState.col=col; _sortState.asc=false; }
  var sorted=allLoaded.slice().sort(function(a,b){
    var va=0,vb=0;
    var ka=a.keyword_data||{},kb=b.keyword_data||{};
    var kia=ka.keyword_info||{},kib=kb.keyword_info||{};
    var kpa=ka.keyword_properties||{},kpb=kb.keyword_properties||{};
    var ra=a.ranked_serp_element&&a.ranked_serp_element.serp_item;
    var rb=b.ranked_serp_element&&b.ranked_serp_element.serp_item;
    if(col==='sv'){va=kia.search_volume||0;vb=kib.search_volume||0;}
    else if(col==='etv'){va=(ra&&ra.etv)||0;vb=(rb&&rb.etv)||0;}
    else if(col==='kd'){va=kpa.keyword_difficulty!=null?kpa.keyword_difficulty:999;vb=kpb.keyword_difficulty!=null?kpb.keyword_difficulty:999;}
    else if(col==='cpc'){va=kia.cpc||0;vb=kib.cpc||0;}
    else if(col==='pos'){va=(ra&&ra.rank_absolute)||9999;vb=(rb&&rb.rank_absolute)||9999;}
    return _sortState.asc?(va-vb):(vb-va);
  });
  MP.kws.allItems=sorted;
  // Re-render just the tbody
  var tbody=document.querySelector('#modal-body table tbody');
  if(!tbody) return;
  var LOC_SHORT={2840:'US',2826:'UK',2276:'DE',2250:'FR',2036:'AU',2124:'CA',2392:'JP',2356:'IN',2076:'BR',2724:'ES',2380:'IT',2528:'NL',2616:'PL',2752:'SE',2578:'NO',2208:'DK',2710:'ZA',2484:'MX',2682:'SA',2784:'AE'};
  tbody.innerHTML=safeMarkup(sorted.map(function(item){
    var kd2=item.keyword_data||{};var ki=kd2.keyword_info||{};var kp=kd2.keyword_properties||{};
    var ranked=item.ranked_serp_element&&item.ranked_serp_element.serp_item;
    var pos=ranked&&ranked.rank_absolute||'—';
    var url=ranked&&ranked.relative_url||'—';
    var etv=ranked&&ranked.etv!=null?Math.round(ranked.etv):null;
    var locLabel=LOC_SHORT[item._loc||locCode||2840]||String(item._loc||locCode);
    return '<tr>'
      +'<td class="td-kw">'+(kd2.keyword||'—')+'</td>'
      +'<td>'+fmt(ki.search_volume)+'</td>'
      +'<td style="color:var(--green);font-weight:500">'+(etv!=null?etv:'—')+'</td>'
      +'<td>'+kdBdg(kp.keyword_difficulty)+'</td>'
      +'<td>'+(ki.cpc?'$'+Number(ki.cpc).toFixed(2):'—')+'</td>'
      +'<td>'+pos+'</td>'
      +'<td style="white-space:nowrap;font-size:11px">'+locLabel+'</td>'
      +'<td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--text3)">'+url+'</td>'
      +'</tr>';
  }).join(''));
  // Update header arrows
  document.querySelectorAll('#modal-body th[data-col]').forEach(function(th){
    var arrow=th.querySelector('.sort-arrow');
    if(!arrow) return;
    if(th.dataset.col===col){
      arrow.textContent=_sortState.asc?' ↑':' ↓';
      th.style.color='var(--accent)';
    } else {
      arrow.textContent=' ↕';
      th.style.color='';
    }
  });
}

async function showOrganicKws(domain,offset,locCode){
  offset=offset||0;
  if(locCode===undefined||locCode===null) locCode=0;
  var PAGE=50;
  if(offset===0){
    openModal('Organic 关键词 — '+domain);
    MP.kws={domain:domain,offset:0,total:0,items:[],allItems:[],locCode:locCode,locCounts:{}};
  } else {
    document.getElementById('modal-body').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>加载中...</div>');
  }
  try{
    var allLocs=[2840,2826,2276,2250,2036,2124,2392,2356,2076,2724,2380,2528,2616,2752,2578,2208,2710,2484,2682,2784];
    var LOC_NAME={2840:'美国',2826:'英国',2276:'德国',2250:'法国',2036:'澳大利亚',2124:'加拿大',2392:'日本',2356:'印度',2076:'巴西',2724:'西班牙',2380:'意大利',2528:'荷兰',2616:'波兰',2752:'瑞典',2578:'挪威',2208:'丹麦',2710:'南非',2484:'墨西哥',2682:'沙特',2784:'阿联酋'};
    var LOC_SHORT={2840:'US',2826:'UK',2276:'DE',2250:'FR',2036:'AU',2124:'CA',2392:'JP',2356:'IN',2076:'BR',2724:'ES',2380:'IT',2528:'NL',2616:'PL',2752:'SE',2578:'NO',2208:'DK',2710:'ZA',2484:'MX',2682:'SA',2784:'AE'};

    var pageItems=[],total=0,isAllMode=(locCode===0);
    var locCounts=MP.kws.locCounts||{};

    if(isAllMode){
      var responses=await Promise.all(allLocs.map(function(loc){
        return apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{target:domain,location_code:loc,language_code:'en',limit:10,order_by:['keyword_data.keyword_info.search_volume,desc']}]).catch(function(){return{tasks:[]};});
      }));
      var seen=new Set();
      locCounts={};
      responses.forEach(function(data,li){
        var loc=allLocs[li];var cnt=0;
        (data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){cnt=r.total_count||0;(r.items||[]).forEach(function(item){item._loc=loc;var kw=(item.keyword_data||{}).keyword||'';var key=kw+'_'+loc;if(!seen.has(key)){seen.add(key);pageItems.push(item);}});});});
        if(cnt>0)locCounts[loc]=cnt;
      });
      pageItems.sort(function(a,b){return((b.keyword_data&&b.keyword_data.keyword_info&&b.keyword_data.keyword_info.search_volume)||0)-((a.keyword_data&&a.keyword_data.keyword_info&&a.keyword_data.keyword_info.search_volume)||0);});
      total=Object.keys(locCounts).reduce(function(s,k){return s+locCounts[k];},0)||pageItems.length;
    } else {
      var kwResp=await apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{target:domain,location_code:locCode,language_code:'en',limit:PAGE,offset:offset,order_by:['keyword_data.keyword_info.search_volume,desc']}]);
      (kwResp.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){(r.items||[]).forEach(function(item){item._loc=locCode;pageItems.push(item);});total=r.total_count||pageItems.length+offset;locCounts[locCode]=total;});});
      // If we don't have counts for other countries yet, fetch them in background
      var hasAllCounts=allLocs.filter(function(l){return locCounts[l];}).length>3;
      if(!hasAllCounts&&offset===0){
        Promise.all(allLocs.filter(function(l){return l!==locCode;}).map(function(loc){
          return apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{target:domain,location_code:loc,language_code:'en',limit:1,order_by:['keyword_data.keyword_info.search_volume,desc']}]).catch(function(){return{tasks:[]};});
        })).then(function(responses){
          var changed=false;
          responses.forEach(function(data,li){
            var loc=allLocs.filter(function(l){return l!==locCode;})[li];
            (data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){if(r.total_count>0){locCounts[loc]=r.total_count;changed=true;}});});
          });
          if(changed){
            MP.kws.locCounts=locCounts;
            // Update dropdown options
            var sel=document.getElementById('kw-loc-modal');
            if(sel){
              var totalAllCount=Object.keys(locCounts).reduce(function(s,k){return s+locCounts[k];},0);
    var opts='<option value="0"'+(locCode===0?' selected':'')+'>全球'+(totalAllCount?' ('+totalAllCount+')':'')+'</option>';
              allLocs.forEach(function(loc2){var cnt=locCounts[loc2];opts+='<option value="'+loc2+'"'+(locCode===loc2?' selected':'')+'>'+(LOC_NAME[loc2]||loc2)+(cnt?' ('+cnt+')':'')+'</option>';});
              sel.innerHTML=safeMarkup(opts);
            }
          }
        }).catch(function(){});
      }
    }

    var prevItems=MP.kws.allItems||[];
    var allLoaded=offset===0?pageItems:prevItems.concat(pageItems);
    MP.kws={domain:domain,offset:offset,total:total,items:pageItems,allItems:allLoaded,locCode:locCode,locCounts:locCounts};
    var hasMore=!isAllMode&&(offset+pageItems.length<total);

    var tot2=Object.keys(locCounts).reduce(function(s,k){return s+locCounts[k];},0);var opts='<option value="0"'+(locCode===0?' selected':'')+'>全球'+(tot2?' ('+tot2+')':'')+'</option>';
    allLocs.forEach(function(loc){var cnt=locCounts[loc];opts+='<option value="'+loc+'"'+(locCode===loc?' selected':'')+'>'+(LOC_NAME[loc]||loc)+(cnt?' ('+cnt+')':'')+'</option>';});

    var rows='';
    allLoaded.forEach(function(item){
      var kd2=item.keyword_data||{};var ki=kd2.keyword_info||{};var kp=kd2.keyword_properties||{};
      var ranked=item.ranked_serp_element&&item.ranked_serp_element.serp_item;
      var pos=ranked&&ranked.rank_absolute||'—';var url=ranked&&ranked.relative_url||'—';
      var etv=ranked&&ranked.etv!=null?Math.round(ranked.etv):null;
      var locLabel=LOC_SHORT[item._loc||locCode||2840]||String(item._loc||locCode);
      rows+='<tr><td class="td-kw">'+(kd2.keyword||'—')+'</td><td>'+fmt(ki.search_volume)+'</td>'
        +'<td style="color:var(--green);font-weight:500">'+(etv!=null?etv:'—')+'</td>'
        +'<td>'+kdBdg(kp.keyword_difficulty)+'</td>'
        +'<td>'+(ki.cpc?'$'+Number(ki.cpc).toFixed(2):'—')+'</td>'
        +'<td>'+pos+'</td>'
        +'<td style="white-space:nowrap;font-size:11px">'+locLabel+'</td>'
        +'<td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--text3)">'+url+'</td></tr>';
    });

    var extra='';
    if(hasMore){
      extra='<div style="text-align:center;margin-top:16px;padding:16px;background:var(--bg3);border-radius:var(--rad);border:1px dashed var(--border)">'
        +'<div style="font-size:13px;color:var(--text2);margin-bottom:6px">已加载 '+allLoaded.length+' / '+total+' 条</div>'
        +'<div style="font-size:11px;color:var(--text3);margin-bottom:12px">加载下一页 ('+PAGE+'条)，约 <strong style="color:var(--amber)">$'+(PAGE*0.001).toFixed(3)+'</strong></div>'
        +'<button class="btn btn-primary" id="kw-lm-btn">加载更多 +'+PAGE+'条</button></div>';
    } else if(!isAllMode&&allLoaded.length>0){
      extra='<div style="text-align:center;padding:10px;font-size:12px;color:var(--text3)">✓ 已加载全部 '+allLoaded.length+' 条</div>';
    }

    document.getElementById('modal-body').innerHTML=
      safeMarkup('<div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;justify-content:space-between">'
      +'<div style="display:flex;align-items:center;gap:8px"><span style="font-size:12px;color:var(--text2)">市场：</span>'
      +'<select id="kw-loc-modal" style="height:32px;font-size:12px">'+opts+'</select></div>'
      +'<div style="display:flex;align-items:center;gap:8px">'
      +'<span style="font-size:12px;color:var(--text3)">已加载 <strong style="color:var(--text)">'+allLoaded.length+'</strong> / <strong style="color:var(--text)">'+total+'</strong> 条</span>'
      +'<button class="btn btn-ghost btn-sm" id="kw-exp-btn">↓ 导出已加载</button></div></div>'
      +'<div class="table-wrap"><table><thead><tr>'
      +'<th style="min-width:180px">关键词</th>'
      +'<th style="cursor:pointer;user-select:none" data-col="sv" data-click="sortByVolumeAction">月均搜索量<span class="sort-arrow"> ↕</span></th>'
      +'<th style="color:var(--green);cursor:pointer;user-select:none" data-col="etv" data-click="sortByTrafficAction">带来流量<span class="sort-arrow"> ↕</span></th>'
      +'<th style="cursor:pointer;user-select:none" data-col="kd" data-click="sortByDifficultyAction">难度 KD<span class="sort-arrow"> ↕</span></th>'
      +'<th style="cursor:pointer;user-select:none" data-col="cpc" data-click="sortByRankAction">CPC<span class="sort-arrow"> ↕</span></th>'
      +'<th style="cursor:pointer;user-select:none" data-col="pos" data-click="sortByCpcAction">排名<span class="sort-arrow"> ↕</span></th>'
      +'<th>市场</th><th style="min-width:140px">排名页面</th>'
      +'</tr></thead><tbody>'
+rows+'</tbody></table></div>'+extra);

    var sel=document.getElementById('kw-loc-modal');
    if(sel) sel.addEventListener('change',function(){showOrganicKws(MP.kws.domain,0,parseInt(this.value));});
    var expBtn=document.getElementById('kw-exp-btn');
    if(expBtn) expBtn.addEventListener('click',function(){exportModalData('kws');});
    var lmBtn=document.getElementById('kw-lm-btn');
    if(lmBtn) lmBtn.addEventListener('click',function(){showOrganicKws(MP.kws.domain,MP.kws.offset+PAGE,MP.kws.locCode);});

  }catch(e){
    document.getElementById('modal-body').innerHTML=safeMarkup('<div class="alert alert-err">⚠ '+e.message+'</div>');
  }
}

function exportModalData(type){
  const d=MP[type];if(!d||!d.items||!d.items.length){alert('暂无数据可导出');return;}
  let csv,name;
  if(type==='rd'){
    csv='域名,DR,引用域名数,总外链数\n'+d.items.map(i=>`${csvCell(i.domain)},${i.rank||''},${i.referring_domains||''},${i.backlinks||''}`).join('\n');name='referring_domains.csv';
  }else if(type==='bk'){
    csv='来源URL,目标URL,锚文本,DR,dofollow,首次发现\n'+d.items.map(i=>`${csvCell(i.url_from)},${csvCell(i.url_to)},${csvCell(i.anchor)},${i.rank||''},${i.dofollow||false},${csvCell(i.first_seen)}`).join('\n');name='backlinks.csv';
  }else if(type==='kws'){
    const exportItems=d.allItems&&d.allItems.length?d.allItems:d.items;
    csv='关键词,月均搜索量,带来流量,KD,CPC,排名,市场\n'+exportItems.map(i=>{const kd2=i.keyword_data||{};const ki=kd2.keyword_info||{};const kp=kd2.keyword_properties||{};const pos=(i.ranked_serp_element&&i.ranked_serp_element.serp_item&&i.ranked_serp_element.serp_item.rank_absolute)||'';const ranked2=i.ranked_serp_element&&i.ranked_serp_element.serp_item;const pos2=ranked2&&ranked2.rank_absolute||'';const etv2=ranked2&&ranked2.etv!=null?Math.round(ranked2.etv):'';const loc2=i._loc||'';return`${csvCell(kd2.keyword)},${ki.search_volume||''},${etv2},${kp.keyword_difficulty||''},${ki.cpc||''},${pos2},${loc2}`;}).join('\n');name='organic_keywords.csv';
  }
  dlCsv(csv,name);
}

/* DEBUG */
async function debugBacklinks() {
  document.getElementById('debug-modal').classList.add('open');
  const domain = document.getElementById('se-input').value.trim().replace(/^https?:\/\//,'').replace(/\/$/,'') || '';
  if(domain) document.getElementById('debug-domain').value = domain;
}

async function runDebug() {
  const domain = document.getElementById('debug-domain').value.trim().replace(/^https?:\/\//,'').replace(/\/$/,'');
  if(!domain){alert('请输入域名');return;}
  document.getElementById('debug-body').innerHTML = safeMarkup('<div class="loading"><span class="spin"></span>调用 backlinks/summary/live ...</div>');
  try {
    const data = await apiFetch('POST', '/api/dataforseo/backlinks/summary/live', [{target: domain, include_subdomains: true}]);
    const task = data.tasks && data.tasks[0];
    const result = task && task.result && task.result[0];
    let html = `<div style="margin-bottom:12px">
      <div style="font-size:12px;color:var(--text3);margin-bottom:6px">响应状态</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <span class="bdg ${data.status_code===20000?'b-easy':'b-hard'}">HTTP响应 ${data.status_code} ${escapeHtml(data.status_message||'')}</span>
        ${task?`<span class="bdg ${task.status_code===20000?'b-easy':'b-hard'}">Task ${task.status_code} ${escapeHtml(task.status_message||'')}</span>`:'<span class="bdg b-hard">无Task</span>'}
      </div>
    </div>`;
    if(result) {
      html += `<div style="font-size:12px;color:var(--text3);margin-bottom:8px">解析到的数据字段</div>
      <div class="table-wrap"><table><thead><tr><th>字段名</th><th>值</th></tr></thead><tbody>`;
      const keys = ['target','rank','referring_domains','referring_main_domains','backlinks','referring_ips','referring_pages','broken_backlinks','broken_pages'];
      keys.forEach(k => {
        const v = result[k];
        html += `<tr><td style="font-family:monospace">${k}</td><td style="color:${v!=null?'var(--green)':'var(--red)'}">${v!=null?JSON.stringify(v):'null / 无此字段'}</td></tr>`;
      });
      html += '</tbody></table></div>';
      html += `<div style="margin-top:12px;font-size:12px;color:var(--text3)">完整原始返回（前2000字符）</div>
      <pre style="background:var(--bg3);padding:12px;border-radius:6px;font-size:11px;overflow-x:auto;max-height:200px;color:var(--text2)">${escapeHtml(JSON.stringify(result,null,2).slice(0,2000))}</pre>`;
    } else {
      html += `<div class="alert alert-err">result 为空！DataForSEO 没有返回该域名的外链数据</div>`;
      html += `<pre style="background:var(--bg3);padding:12px;border-radius:6px;font-size:11px;overflow-x:auto;max-height:300px;color:var(--text2)">${escapeHtml(JSON.stringify(data,null,2).slice(0,3000))}</pre>`;
    }
    document.getElementById('debug-body').innerHTML = safeMarkup(html);
  } catch(e) {
    document.getElementById('debug-body').innerHTML = safeMarkup(`<div class="alert alert-err">调用失败: ${e.message}</div>`);
  }
}

async function runDebugLabs() {
  const domain = document.getElementById('debug-domain').value.trim().replace(/^https?:\/\//,'').replace(/\/$/,'');
  if(!domain){alert('请输入域名');return;}
  document.getElementById('debug-body').innerHTML = safeMarkup('<div class="loading"><span class="spin"></span>调用 dataforseo_labs/google/domain_rank_overview/live ...</div>');
  try {
    const data = await apiFetch('POST', '/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live', [{target: domain, location_code: 2840, language_code: 'en'}]);
    document.getElementById('debug-body').innerHTML = safeMarkup(`<pre style="background:var(--bg3);padding:12px;border-radius:6px;font-size:11px;overflow-x:auto;max-height:500px;color:var(--text2)">${escapeHtml(JSON.stringify(data,null,2).slice(0,5000))}</pre>`);
  } catch(e) {
    document.getElementById('debug-body').innerHTML = safeMarkup(`<div class="alert alert-err">调用失败: ${e.message}</div>`);
  }
}

/* ===== BATCH DOMAIN ANALYSIS ===== */
var batchData = [];

function updateBatchCnt(){
  var lines = document.getElementById('batch-input').value.split('\n').map(function(l){return l.trim();}).filter(Boolean);
  var n = Math.min(lines.length, 200);
    var el = document.getElementById('batch-cnt');
  if(el){ el.textContent = n + ' 个域名，费用受服务端预算限制'; el.style.color = lines.length > 200 ? 'var(--amber)' : 'var(--text3)'; }
}

async function runBatch(){
  var raw = document.getElementById('batch-input').value.split('\n')
    .map(function(l){ return l.trim().replace(/^https?:\/\//,'').replace(/\/$/,''); })
    .filter(Boolean).slice(0,200);
  if(!raw.length){ document.getElementById('batch-res').innerHTML=safeMarkup('<div class="alert alert-err">请输入至少一个域名</div>'); return; }
  if(!providerAvailable()){ openApiModal(); return; }

  document.getElementById('batch-btn').disabled = true;
  document.getElementById('batch-res').innerHTML = safeMarkup('<div class="loading"><span class="spin"></span>正在分析 '+raw.length+' 个域名...</div>');
  document.getElementById('batch-pw').style.display = 'block';
  document.getElementById('batch-pf').style.width = '5%';
  document.getElementById('batch-pl').textContent = '准备中...';

  try{
    var cached = Object.create(null), toFetch = [];
    raw.forEach(function(d){
      var c = cacheGet(cacheKey('batch', d));
      if(c) cached[d] = c; else toFetch.push(d);
    });

    var bkMap = Object.create(null), ovMap = Object.create(null);

    if(toFetch.length){
      var CHUNK = 8;
      var total = toFetch.length;
      var done = 0;
      var i = 0;
      while(i < toFetch.length){
        var chunk = toFetch.slice(i, i + CHUNK);
        document.getElementById('batch-pl').textContent = '处理中 ' + (done+chunk.length) + '/' + total + '...';
        document.getElementById('batch-pf').style.width = (10 + 75*(done/total)) + '%';

        // Both APIs only process ONE target per call - send individual parallel requests
        var bkPromises = chunk.map(function(d){
          return apiFetch('POST','/api/dataforseo/backlinks/summary/live',
            [{target:d,include_subdomains:true}]).catch(function(){ return {tasks:[]}; });
        });
        var ovPromises = chunk.map(function(d){
          return apiFetch('POST','/api/dataforseo/dataforseo_labs/google/domain_rank_overview/live',
            [{target:d,location_code:2840,language_code:'en'}]).catch(function(){ return {tasks:[]}; });
        });

        var allResults = await Promise.all(bkPromises.concat(ovPromises));
        var n = chunk.length;

        // Parse backlinks (first n results)
        chunk.forEach(function(d, ci){
          var bkData = allResults[ci];
          (bkData.tasks||[]).forEach(function(t){
            (t.result||[]).forEach(function(r){
              var rd=r.referring_domains!=null?r.referring_domains:(r.referring_main_domains!=null?r.referring_main_domains:null);
              bkMap[d]={rank:r.rank,ref_domains:rd,backlinks:r.backlinks};
            });
          });
        });

        // Parse domain overview (last n results)
        chunk.forEach(function(d, ci){
          var ovData = allResults[n + ci];
          (ovData.tasks||[]).forEach(function(t){
            (t.result||[]).forEach(function(r){
              var item = r.items && r.items[0];
              if(item && item.metrics) ovMap[d]={etv:item.metrics.organic&&item.metrics.organic.etv,kws:item.metrics.organic&&item.metrics.organic.count};
            });
          });
        });

        done += chunk.length;
        i += CHUNK;
      }

      toFetch.forEach(function(d){
        var bkE=bkMap[d]||{};var ovE=ovMap[d]||{};
        var hasData=(bkE.rank!=null||bkE.ref_domains!=null)||(ovE.etv>0||ovE.kws>0);
        if(hasData) cacheSet(cacheKey('batch',d),{bk:bkE,ov:ovE});
      });
      updateCacheStat();
    }

    document.getElementById('batch-pf').style.width = '95%';
    document.getElementById('batch-pl').textContent = '生成结果...';

    batchData = raw.map(function(d){
      var bk = {}, ov = {};
      if(cached[d]){ bk = cached[d].bk||{}; ov = cached[d].ov||{}; }
      else { bk = bkMap[d]||{}; ov = ovMap[d]||{}; }
      return {domain:d, dr:bk.rank, ref_domains:bk.ref_domains, backlinks:bk.backlinks, kws:ov.kws, etv:ov.etv, wasCached:!!cached[d]};
    });

    renderBatchResults(batchData);
  }catch(e){
    document.getElementById('batch-res').innerHTML = safeMarkup('<div class="alert alert-err">\u26a0 ' + e.message + '</div>');
  }finally{
    document.getElementById('batch-btn').disabled = false;
    setTimeout(function(){ document.getElementById('batch-pw').style.display='none'; }, 800);
  }
}

function renderBatchResults(rows){
  if(!rows.length){ document.getElementById('batch-res').innerHTML=safeMarkup('<div class="loading">无结果</div>'); return; }
  var cachedCount = rows.filter(function(r){ return r.wasCached; }).length;
  var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">'
    + '<span style="font-size:14px;font-weight:600">' + rows.length + ' 个域名'
    + (cachedCount > 0 ? ' <span style="font-size:11px;color:var(--green);font-weight:400">（' + cachedCount + '个来自缓存，节省了费用）</span>' : '')
    + '</span>'
    + '<button class="btn btn-ghost btn-sm" data-click="exportBatchDomainsAction">\u2193 导出 CSV</button>'
    + '</div>'
    + '<div class="table-wrap"><table><thead><tr>'
    + '<th style="min-width:180px">域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th><th>Organic 关键词</th><th>预估月流量</th>'
    + '</tr></thead><tbody>';

  rows.forEach(function(r){
    var cachedBadge = r.wasCached ? '<span style="font-size:10px;color:var(--green);margin-left:4px">\ud83d\udcbe</span>' : '';
    h += '<tr>'
      + '<td class="td-dm"><span class="link" data-click="viewSiteTarget" data-value="'+escapeHtml(r.domain)+'">' + r.domain + '</span>' + cachedBadge + '</td>'
      + '<td>' + drBdg(r.dr) + '</td>'
      + '<td><span class="link" data-click="showReferringDomainsTarget" data-value="'+escapeHtml(r.domain)+'">' + fmt(r.ref_domains) + '</span></td>'
      + '<td><span class="link" data-click="showBacklinksTarget" data-value="'+escapeHtml(r.domain)+'">' + fmt(r.backlinks) + '</span></td>'
      + '<td><span class="link" data-click="showOrganicKwsTarget" data-value="'+escapeHtml(r.domain)+'">' + fmt(r.kws) + '</span></td>'
      + '<td>' + fmt(r.etv) + '</td>'
      + '</tr>';
  });
  h += '</tbody></table></div>';
  document.getElementById('batch-res').innerHTML = safeMarkup(h);
}

function exportBatchCsv(){
  if(!batchData.length){ alert('无数据'); return; }
  dlCsv('域名,DR,引用域名数,总外链数,Organic关键词,预估月流量\n'
    + batchData.map(function(r){ return csvCell(r.domain)+','+(r.dr||'')+','+(r.ref_domains||'')+','+(r.backlinks||'')+','+(r.kws||'')+','+(r.etv||''); }).join('\n'),
    'batch_domains.csv');
}
/* ===== SERP API ===== */
async function loadSerp(kw, locCode){
  var el = document.getElementById('kd-serp');
  if(!el) return;
  el.innerHTML = safeMarkup('<div class="loading"><span class="spin"></span>查询 Google SERP...</div>');
  try{
    var ck = cacheKey('serp', kw, locCode||2840);
    var cached = cacheGet(ck);
    if(cached){ renderSerp(cached, kw, true); return; }

    var data = await apiFetch('POST','/api/dataforseo/serp/google/organic/live/advanced',[{
      keyword: kw,
      location_code: locCode||2840,
      language_code: 'en',
      device: 'desktop',
      depth: 10
    }]);

    if(data.status_code !== 20000) throw new Error(data.status_message||'API错误');
    var items = [];
    (data.tasks||[]).forEach(function(t){
      (t.result||[]).forEach(function(r){
        (r.items||[]).forEach(function(item){ items.push(item); });
      });
    });
    cacheSet(ck, items);
    updateCacheStat();
    renderSerp(items, kw, false);
  }catch(e){
    el.innerHTML = safeMarkup('<div class="alert alert-err">\u26a0 ' + e.message + '</div>');
  }
}

function renderSerp(items, kw, fromCache){
  var el = document.getElementById('kd-serp');
  if(!el) return;

  var organic = items.filter(function(i){ return i.type === 'organic'; });
  var paa = items.filter(function(i){ return i.type === 'people_also_ask'; });
  var featSnippet = items.filter(function(i){ return i.type === 'featured_snippet'; });

  var cacheBadge = fromCache ? '<span style="font-size:11px;background:var(--gbg);color:var(--green);border:1px solid var(--green2);padding:2px 8px;border-radius:20px;margin-left:8px">\ud83d\udcbe 缓存</span>' : '';
  var h = '<div style="margin-bottom:16px;display:flex;align-items:center;gap:8px">'
    + '<span style="font-size:13px;font-weight:600">Google SERP \u2014 ' + escapeHtml(kw) + '</span>'
    + cacheBadge
    + '</div>';

  // Featured Snippet
  if(featSnippet.length){
    var fs = featSnippet[0];
    h += '<div style="background:var(--bbg);border:1px solid #1e3a5f;border-radius:var(--rad);padding:14px 16px;margin-bottom:16px">'
      + '<div style="font-size:11px;color:var(--blue);font-weight:600;margin-bottom:6px">\u2b50 Featured Snippet</div>'
      + '<div style="font-size:13px;font-weight:600;color:var(--blue)">' + escapeHtml((fs.title||'')) + '</div>'
      + '<div style="font-size:11px;color:var(--text3);margin:4px 0">' + escapeHtml((fs.url||'')) + '</div>'
      + '<div style="font-size:12px;color:var(--text2)">' + escapeHtml((fs.description||'')) + '</div>'
      + '</div>';
  }

  // Organic results
  if(organic.length){
    h += '<div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:10px">自然搜索结果 Top 10</div>';
    h += '<div style="display:flex;flex-direction:column;gap:8px">';
    organic.slice(0,10).forEach(function(item){
      var pos = item.rank_absolute||item.rank_group||'?';
      var domain = (item.url||'').replace(/^https?:\/\//,'').split('/')[0];
      h += '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--rad);padding:12px 16px;display:flex;gap:14px;align-items:flex-start">'
        + '<div style="font-size:18px;font-weight:700;color:var(--accent);min-width:28px;text-align:center;margin-top:2px">' + pos + '</div>'
        + '<div style="flex:1;min-width:0">'
        + '<div style="font-size:13px;font-weight:600;color:var(--blue);margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml((item.title||'—')) + '</div>'
        + '<div style="font-size:11px;color:var(--green);margin-bottom:4px"><span class="link" data-click="viewSiteTarget" data-value="'+escapeHtml(domain)+'">' + domain + '</span></div>'
        + '<div style="font-size:12px;color:var(--text2);line-height:1.5">' + ((item.description||'').slice(0,150)) + '</div>'
        + '</div>'
        + '</div>';
    });
    h += '</div>';
  }

  // People Also Ask
  if(paa.length){
    h += '<div style="margin-top:20px">';
    h += '<div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:10px">\u2753 People Also Ask</div>';
    h += '<div style="display:flex;flex-direction:column;gap:6px">';
    paa.slice(0,8).forEach(function(item){
      (item.items||[item]).forEach(function(q){
        if(q.title){
          h += '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--rad-sm);padding:10px 14px;font-size:13px;cursor:pointer" data-click="useKeywordTarget" data-value="'+escapeHtml(q.title)+'">'
            + '\u2022 ' + q.title
            + '</div>';
        }
      });
    });
    h += '</div></div>';
  }

  if(!organic.length && !featSnippet.length){
    h += '<div class="empty-state"><p>未返回 SERP 数据</p></div>';
  }

  el.innerHTML = safeMarkup(h);
}

/* ===== PAGE ANALYSIS ===== */
async function loadPages(domain){
  var el=document.getElementById('se-pages-content');
  if(!el) return;
  el.innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>\u52a0\u8f7d\u9875\u9762\u6570\u636e...</div>');
  try{
    var resp=await apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{
      target:domain,location_code:2840,language_code:'en',
      limit:100,order_by:['keyword_data.keyword_info.search_volume,desc']
    }]);
    if(resp.status_code!==20000) throw new Error(resp.status_message||'API error');
    var pageMap={};
    (resp.tasks||[]).forEach(function(t){
      (t.result||[]).forEach(function(r){
        (r.items||[]).forEach(function(item){
          var ranked=item.ranked_serp_element&&item.ranked_serp_element.serp_item;
          var url=ranked&&ranked.relative_url||'/';
          var etv=(ranked&&ranked.etv)||0;
          var kd2=item.keyword_data||{};var ki=kd2.keyword_info||{};
          if(!pageMap[url]) pageMap[url]={url:url,kws:[],traffic:0,topKw:'',topKwSv:0};
          pageMap[url].traffic+=etv;
          pageMap[url].kws.push({kw:kd2.keyword||'',sv:ki.search_volume||0,pos:(ranked&&ranked.rank_absolute)||99});
          if((ki.search_volume||0)>pageMap[url].topKwSv){pageMap[url].topKwSv=ki.search_volume||0;pageMap[url].topKw=kd2.keyword||'';}
        });
      });
    });
    var pages=Object.values(pageMap).sort(function(a,b){return b.traffic-a.traffic;});
    if(!pages.length){el.innerHTML=safeMarkup('<div class="empty-state" style="padding:1.5rem"><p>\u6682\u65e0\u9875\u9762\u6570\u636e</p></div>');return;}
    window._pg={pages:pages,domain:domain,sortAsc:{traffic:false,kws:false}};
    renderPagesTable(pages,domain);
  }catch(e){el.innerHTML=safeMarkup('<div class="alert alert-err">\u26a0 '+e.message+'</div>');}
}

function renderPagesTable(pages,domain){
  var tbody='';
  pages.forEach(function(p,i){
    var fu='https://'+domain+p.url;
    var sid='pg'+i;
    tbody+='<tr>'
      +'<td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">'
      +'<a href="'+fu+'" target="_blank" rel="noopener noreferrer" class="link" title="'+fu+'">'+p.url+'</a></td>'
      +'<td style="color:var(--green);font-weight:500">'+Math.round(p.traffic)+'</td>'
      +'<td><span class="link" data-pi="'+i+'" data-click="showPageKeywordsAction">'+p.kws.length+'</span></td>'
      +'<td style="font-size:12px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+p.topKw+'</td>'
      +'<td id="'+sid+'rd"><span class="link" data-pi="'+i+'" data-click="pageReferrersAction">\u52a0\u8f7d</span></td>'
      +'<td id="'+sid+'bk"><span class="link" data-pi="'+i+'" data-click="pageBacklinksAction">\u52a0\u8f7d</span></td>'
      +'</tr>';
  });
  var h='<div class="table-wrap"><table><thead><tr>'
    +'<th style="min-width:200px">\u9875\u9762 URL</th>'
    +'<th style="cursor:pointer" data-click="sortPagesByTrafficAction">\u6d41\u91cf <span>\u2195</span></th>'
    +'<th style="cursor:pointer" data-click="sortPagesByKeywordsAction">\u5173\u952e\u8bcd\u6570 <span>\u2195</span></th>'
    +'<th style="min-width:150px">Top \u5173\u952e\u8bcd</th>'
    +'<th>\u5f15\u7528\u57df\u540d</th>'
    +'<th>\u5916\u94fe\u6570</th>'
    +'</tr></thead><tbody>'+tbody+'</tbody></table></div>';
  var el=document.getElementById('se-pages-content');
  if(el) el.innerHTML=safeMarkup(h);
}

function sortPages(col){
  if(!window._pg) return;
  window._pg.sortAsc[col]=!window._pg.sortAsc[col];
  var asc=window._pg.sortAsc[col];
  var sorted=window._pg.pages.slice().sort(function(a,b){
    var va=col==='traffic'?a.traffic:a.kws.length;
    var vb=col==='traffic'?b.traffic:b.kws.length;
    return asc?(va-vb):(vb-va);
  });
  window._pg.pages=sorted;
  renderPagesTable(sorted,window._pg.domain);
}

function showPageKws(idx){
  if(!window._pg) return;
  var p=window._pg.pages[idx];
  if(!p) return;
  openModal('\u9875\u9762\u5173\u952e\u8bcd \u2014 '+p.url);
  var sorted=p.kws.slice().sort(function(a,b){return b.sv-a.sv;});
  var h='<p style="font-size:12px;color:var(--text3);margin-bottom:12px">\u8be5\u9875\u5171\u6709 '+sorted.length+' \u4e2a\u5173\u952e\u8bcd\u6392\u540d</p>'
    +'<div class="table-wrap"><table><thead><tr><th>\u5173\u952e\u8bcd</th><th>\u6708\u5747\u641c\u7d22\u91cf</th><th>\u6392\u540d\u4f4d\u7f6e</th></tr></thead><tbody>';
  sorted.forEach(function(k){h+='<tr><td>'+k.kw+'</td><td>'+fmt(k.sv)+'</td><td>'+k.pos+'</td></tr>';});
  h+='</tbody></table></div>';
  document.getElementById('modal-body').innerHTML=safeMarkup(h);
}

async function loadPageBL(idx){
  if(!window._pg) return;
  var p=window._pg.pages[idx];if(!p) return;
  var fu='https://'+window._pg.domain+p.url;
  openModal('\u5f15\u7528\u57df\u540d \u2014 '+p.url);
  try{
    var data=await apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:fu,limit:25,order_by:['rank,desc'],include_subdomains:false}]);
    var items=[];(data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){items.push.apply(items,r.items||[]);});});
    if(!items.length){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="empty-state"><p>\u6682\u65e0\u5f15\u7528\u57df\u540d</p></div>');return;}
    var h='<div class="table-wrap"><table><thead><tr><th>\u5f15\u7528\u57df\u540d</th><th>DR</th><th>\u5f15\u7528\u57df\u540d\u6570</th><th>\u603b\u5916\u94fe\u6570</th></tr></thead><tbody>';
    items.forEach(function(r){
      var dm=r.domain||'';
      h+='<tr><td class="td-dm"><span class="link" data-dm="'+escapeHtml(dm)+'" data-click="closeAndViewSiteAction">'+dm+'</span></td>'
        +'<td>'+drBdg(r.rank)+'</td><td>'+fmt(r.referring_domains)+'</td><td>'+fmt(r.backlinks)+'</td></tr>';
    });
    h+='</tbody></table></div>';
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="alert alert-err">\u26a0 '+e.message+'</div>');}
}

async function loadPageBL2(idx){
  if(!window._pg) return;
  var p=window._pg.pages[idx];if(!p) return;
  var fu='https://'+window._pg.domain+p.url;
  openModal('\u5916\u94fe\u8be6\u60c5 \u2014 '+p.url);
  try{
    var data=await apiFetch('POST','/api/dataforseo/backlinks/backlinks/live',[{target:fu,limit:25,order_by:['rank,desc'],mode:'as_is',include_subdomains:false}]);
    var items=[];(data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){items.push.apply(items,r.items||[]);});});
    if(!items.length){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="empty-state"><p>\u6682\u65e0\u5916\u94fe\u6570\u636e</p></div>');return;}
    var h='<div class="table-wrap"><table><thead><tr><th style="min-width:200px">\u6765\u6e90\u9875\u9762</th><th>\u9519\u6587\u672c</th><th>DR</th><th>\u7c7b\u578b</th></tr></thead><tbody>';
    items.forEach(function(item){
      var df=item.dofollow?'<span class="bdg b-green">dofollow</span>':'<span class="bdg b-na">nofollow</span>';
      h+='<tr><td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><a href="'+escapeHtml((item.url_from||''))+'" target="_blank" rel="noopener noreferrer" class="link">'+(item.url_from||'').replace(/^https?:\/\//,'').slice(0,50)+'</a></td>'
        +'<td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+escapeHtml((item.anchor||'—'))+'</td>'
        +'<td>'+drBdg(item.rank)+'</td><td>'+df+'</td></tr>';
    });
    h+='</tbody></table></div>';
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="alert alert-err">\u26a0 '+e.message+'</div>');}
}

/* ===== PAGE-LEVEL ANALYSIS ===== */
async function runPageAnalysis(pageUrl, domain){
  document.getElementById('se-res').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>分析页面...</div>');
  setProg('se',10,'获取页面数据...');
  try{
    var path=pageUrl.replace('https://'+domain,'');
    setProg('se',30,'查询外链...');
    var results=await Promise.all([
      apiFetch('POST','/api/dataforseo/backlinks/summary/live',[{target:pageUrl,include_subdomains:false}]).catch(function(){return{tasks:[]};;}),
      apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:pageUrl,limit:10,order_by:['rank,desc'],include_subdomains:false}]).catch(function(){return{tasks:[]};;}),
      apiFetch('POST','/api/dataforseo/dataforseo_labs/google/ranked_keywords/live',[{target:domain,location_code:2840,language_code:'en',limit:100,order_by:['keyword_data.keyword_info.search_volume,desc']}]).catch(function(){return{tasks:[]};;})
    ]);
    setProg('se',80,'处理数据...');
    var bkData=results[0],rdData=results[1],kwData=results[2];

    var bk={referring_domains:null,backlinks:null};
    (bkData.tasks||[]).forEach(function(t){
      (t.result||[]).forEach(function(r){
        if(r.referring_domains!=null) bk.referring_domains=r.referring_domains;
        if(r.referring_main_domains!=null) bk.referring_domains=r.referring_main_domains;
        if(r.backlinks!=null) bk.backlinks=r.backlinks;
        if(r.total_count!=null&&bk.backlinks==null) bk.backlinks=r.total_count;
      });
      // If no results, task_error tells us why
    });

    var topRd=[];
    (rdData.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){topRd.push.apply(topRd,(r.items||[]).slice(0,10));});});

    var pageKws=[],totalTraffic=0;
    var pathClean=path.replace(/\/$/,'');
    (kwData.tasks||[]).forEach(function(t){
      (t.result||[]).forEach(function(r){
        (r.items||[]).forEach(function(item){
          var ranked=item.ranked_serp_element&&item.ranked_serp_element.serp_item;
          var url=(ranked&&ranked.relative_url||'').replace(/\/$/,'');
          if(url===pathClean||url===path){
            var kd2=item.keyword_data||{};var ki=kd2.keyword_info||{};var kp=kd2.keyword_properties||{};
            var etv=(ranked&&ranked.etv)||0;
            totalTraffic+=etv;
            pageKws.push({kw:kd2.keyword||'',sv:ki.search_volume||0,kd:kp.keyword_difficulty,cpc:ki.cpc,pos:ranked&&ranked.rank_absolute||99,etv:etv});
          }
        });
      });
    });
    pageKws.sort(function(a,b){return b.sv-a.sv;});
    window._currentPageUrl=pageUrl;

    S.sessionDomains++;updateDash();
    setProg('se',100,'完成');

    var h='<div style="display:flex;align-items:center;gap:8px;margin-bottom:16px;flex-wrap:wrap">'
      +'<span style="font-size:11px;background:var(--bbg);color:var(--blue);padding:2px 8px;border-radius:12px">页面分析</span>'
      +'<span style="font-size:12px;color:var(--text2);word-break:break-all">'+pageUrl+'</span>'
      +'<button class="btn btn-ghost btn-sm" id="page-back-btn">查看完整域名 →</button>'
      +'</div>'
      +'<div class="grid-4" style="margin-bottom:20px">'
      +'<div class="metric-card"><div class="metric-label">页面流量</div><div class="metric-val">'+fmt(Math.round(totalTraffic))+'</div><div class="metric-sub">月均有机访问</div></div>'
      +'<div class="metric-card"><div class="metric-label">Organic 关键词</div><div class="metric-val">'+pageKws.length+'</div><div class="metric-sub">该页排名数量</div></div>'
      +'<div class="metric-card"><div class="metric-label">引用域名数</div><div class="metric-val">'+(bk.referring_domains===-1?'<span style="font-size:13px;color:var(--text3)">未收录</span>':(bk.referring_domains!=null?'<span class="link" data-click="showCurrentPageReferrersAction">'+fmt(bk.referring_domains)+'</span>':'—'))+'</div><div class="metric-sub">'+(bk.referring_domains===-1?'DataForSEO暂无此页数据':'点击查看')+'</div></div>'
      +'<div class="metric-card"><div class="metric-label">总外链数</div><div class="metric-val">'+(bk.backlinks===-1?'<span style="font-size:13px;color:var(--text3)">未收录</span>':(bk.backlinks!=null?'<span class="link" data-click="showCurrentPageBacklinksAction">'+fmt(bk.backlinks)+'</span>':'—'))+'</div><div class="metric-sub">'+(bk.backlinks===-1?'DataForSEO暂无此页数据':'点击查看')+'</div></div>'
      +'</div>';

    if(bk.referring_domains===-1){
      h+='<div style="font-size:12px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--rad);padding:10px 14px;margin-bottom:16px;color:var(--text2)">'
        +'<strong>说明：</strong> DataForSEO 的外链数据库尚未收录该页面的外链信息。'
        +'这并不意味该页面没有外链，可能是新页面或该页面未被抓取。'
        +'</div>';
    }
    h+='<div class="sec-title">Organic 关键词 ('+pageKws.length+')</div>';
    if(pageKws.length){
      h+='<div class="table-wrap" style="margin-bottom:20px"><table><thead><tr>'
        +'<th style="min-width:200px">关键词</th><th>月均搜索量</th><th>带来流量</th><th>难度 KD</th><th>CPC</th><th>排名</th>'
        +'</tr></thead><tbody>';
      pageKws.forEach(function(k){
        h+='<tr><td class="td-kw">'+k.kw+'</td>'
          +'<td>'+fmt(k.sv)+'</td>'
          +'<td style="color:var(--green);font-weight:500">'+(k.etv>0?Math.round(k.etv):'—')+'</td>'
          +'<td>'+kdBdg(k.kd)+'</td>'
          +'<td>'+(k.cpc?'$'+Number(k.cpc).toFixed(2):'—')+'</td>'
          +'<td>'+k.pos+'</td></tr>';
      });
      h+='</tbody></table></div>';
    } else {
      h+='<div class="empty-state" style="padding:1.5rem;margin-bottom:20px"><p>该页在美国市场暂无 Google 排名数据</p></div>';
    }

    if(topRd.length){
      h+='<div class="sec-title">引用域名 (前10) <span class="link" style="font-size:12px;margin-left:8px" data-click="showCurrentPageReferrersAction">查看全部 →</span></div>'
        +'<div class="table-wrap"><table><thead><tr><th>引用域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th></tr></thead><tbody>';
      topRd.forEach(function(r){
        var dm=r.domain||'';
        h+='<tr><td class="td-dm"><span class="link" data-dm="'+escapeHtml(dm)+'" data-click="viewDomainFromDataAction">'+dm+'</span></td>'
          +'<td>'+drBdg(r.rank)+'</td><td>'+fmt(r.referring_domains)+'</td><td>'+fmt(r.backlinks)+'</td></tr>';
      });
      h+='</tbody></table></div>';
    }

    document.getElementById('se-res').innerHTML=safeMarkup(h);
    var backBtn=document.getElementById('page-back-btn');
    if(backBtn){ backBtn.addEventListener('click',function(){document.getElementById('se-input').value=domain;runSiteExplorer();}); }
  }catch(e){
    document.getElementById('se-res').innerHTML=safeMarkup('');
    showErr('se-res',e.message);
  }finally{hideProg('se');}
}

async function showPageRdModal(){
  var pageUrl=window._currentPageUrl||'';
  if(!pageUrl) return;
  openModal('引用域名 — '+pageUrl);
  try{
    var data=await apiFetch('POST','/api/dataforseo/backlinks/referring_domains/live',[{target:pageUrl,limit:25,order_by:['rank,desc'],include_subdomains:false}]);
    var items=[];(data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){items.push.apply(items,r.items||[]);});});
    if(!items.length){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="empty-state"><p>暂无引用域名数据</p></div>');return;}
    var h='<div class="table-wrap"><table><thead><tr><th>引用域名</th><th>DR</th><th>引用域名数</th><th>总外链数</th></tr></thead><tbody>';
    items.forEach(function(r){var dm=r.domain||'';h+='<tr><td class="td-dm"><span class="link" data-dm="'+escapeHtml(dm)+'" data-click="closeAndViewSiteAction">'+dm+'</span></td><td>'+drBdg(r.rank)+'</td><td>'+fmt(r.referring_domains)+'</td><td>'+fmt(r.backlinks)+'</td></tr>';});
    h+='</tbody></table></div>';
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="alert alert-err">⚠ '+e.message+'</div>');}
}

async function showPageBkModal(){
  var pageUrl=window._currentPageUrl||'';
  if(!pageUrl) return;
  openModal('外链详情 — '+pageUrl);
  try{
    var data=await apiFetch('POST','/api/dataforseo/backlinks/backlinks/live',[{target:pageUrl,limit:25,order_by:['rank,desc'],mode:'as_is',include_subdomains:false}]);
    var items=[];(data.tasks||[]).forEach(function(t){(t.result||[]).forEach(function(r){items.push.apply(items,r.items||[]);});});
    if(!items.length){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="empty-state"><p>暂无外链数据</p></div>');return;}
    var h='<div class="table-wrap"><table><thead><tr><th style="min-width:200px">来源页面</th><th>错文本</th><th>DR</th><th>类型</th></tr></thead><tbody>';
    items.forEach(function(item){var df=item.dofollow?'<span class="bdg b-green">dofollow</span>':'<span class="bdg b-na">nofollow</span>';h+='<tr><td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><a href="'+escapeHtml((item.url_from||''))+'" target="_blank" rel="noopener noreferrer" class="link">'+(item.url_from||'').replace(/^https?:\/\//,'').slice(0,50)+'</a></td><td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+escapeHtml((item.anchor||'—'))+'</td><td>'+drBdg(item.rank)+'</td><td>'+df+'</td></tr>';});
    h+='</tbody></table></div>';
    document.getElementById('modal-body').innerHTML=safeMarkup(h);
  }catch(e){document.getElementById('modal-body').innerHTML=safeMarkup('<div class="alert alert-err">⚠ '+e.message+'</div>');}
}

/* ===== BATCH KW ===== */
var _kwMode=0;
function switchKwMode(btn,mode){
  _kwMode=mode;
  document.getElementById('kw-mode-single').setAttribute('aria-pressed', String(mode === 0));
  document.getElementById('kw-mode-batch').setAttribute('aria-pressed', String(mode === 1));
  document.querySelectorAll('#page-keyword-explorer button[id^="kw-mode"]').forEach(function(b){b.classList.remove('active');});
  btn.classList.add('active');
  var sw=document.getElementById('kw-single-wrap');
  var bw=document.getElementById('kw-batch-wrap');
  var se=document.getElementById('kw-se');
  if(mode===1){if(sw)sw.style.display='none';if(bw)bw.style.display='block';if(se)se.style.display='none';}
  else{if(sw)sw.style.display='flex';if(bw)bw.style.display='none';if(se)se.style.display='';}
}
function runKwDispatch(){if(_kwMode===1)runBatchKw();else runKw();}
function updateBKCnt(){
  var n=Math.min((document.getElementById('kw-batch-input').value.split('\n').map(function(l){return l.trim();}).filter(Boolean)).length,100);
  var el=document.getElementById('bk-cnt');
  if(el)el.textContent=n+' 个关键词，费用受服务端预算限制';
}
async function runBatchKw(){
  var rawKws=(document.getElementById('kw-batch-input').value||'').split('\n').map(function(l){return l.trim();}).filter(Boolean).slice(0,100);
  if(!rawKws.length){alert('\u8bf7\u8f93\u5165\u5173\u952e\u8bcd');return;}
  var loc=parseInt(document.getElementById('kw-batch-loc').value)||2840;
  document.getElementById('kw-batch-btn').disabled=true;
  document.getElementById('kw-res').innerHTML=safeMarkup('<div class="loading"><span class="spin"></span>\u6279\u91cf\u67e5\u8be2 '+rawKws.length+' \u4e2a\u5173\u952e\u8bcd...</div>');
  setProg('kw',5,'\u67e5\u8be2\u4e2d...');
  try{
    var ck=cacheKey('bkw-v2',rawKws.join('|'),loc);
    var cached=cacheGet(ck);
    if(cached){renderBKR(cached,loc,cacheAge(ck));hideProg('kw');document.getElementById('kw-batch-btn').disabled=false;return;}
    var CHUNK=50,allR=Object.create(null);
    const failures = new Set();
    let successfulCalls = 0;
    for(var i=0;i<rawKws.length;i+=CHUNK){
      var ch=rawKws.slice(i,i+CHUNK);
      setProg('kw',10+70*(i/rawKws.length),'\u5904\u7406 '+(i+ch.length)+'/'+rawKws.length+'...');
      const results = await Promise.allSettled([
        apiFetch('POST','/api/dataforseo/keywords_data/google_ads/search_volume/live',[{keywords:ch,location_code:loc,language_code:'en'}]),
        apiFetch('POST','/api/dataforseo/dataforseo_labs/google/bulk_keyword_difficulty/live',[{keywords:ch,location_code:loc,language_code:'en'}])
      ]);
      results.forEach((entry, index) => {
        if (entry.status === 'rejected') { failures.add(entry.reason.message); return; }
        successfulCalls++;
        const date = entry.value.seo_pro?.queried_at?.slice(0, 10);
        for (const task of entry.value.tasks ?? []) {
          const metrics = index === 0 ? task.result ?? [] : (task.result ?? []).flatMap(group => group.items ?? []);
          for (const metric of metrics) {
            const key = (metric.keyword ?? '').toLowerCase();
            const row = allR[key] ??= { kw: metric.keyword, source: entry.value.seo_pro?.source, country: KEYWORD_COUNTRIES[loc] };
            if (index === 0) {
              row.sv = metric.search_volume;
              row.cpc = metric.cpc;
              row.volumeDate = date;
              row.trend = (metric.monthly_searches ?? []).slice(-6).map(month => month.search_volume);
            } else {
              row.kd = metric.keyword_difficulty;
              row.difficultyDate = date;
            }
          }
        }
      });
    }
    if (!successfulCalls && failures.size) throw new Error([...failures].join('；'));
    var rows=rawKws.map(function(kw){return allR[kw.toLowerCase()]||{kw:kw,sv:null,kd:null,cpc:null,trend:[]};});
    if (!failures.size) { cacheSet(ck,rows); updateCacheStat(); }
    setProg('kw',100,'\u5b8c\u6210');
    renderBKR(rows,loc,null,[...failures].join('；'));
  }catch(e){document.getElementById('kw-res').innerHTML=safeMarkup('<div class="alert alert-err">\u26a0 '+e.message+'</div>');}
  finally{document.getElementById('kw-batch-btn').disabled=false;hideProg('kw');}
}
var _bkR=[],_bkL=2840,_bkS={c:'sv',a:false};
function renderBKR(rows,loc,fc,error){
  _bkR=rows.slice();_bkL=loc;
  var cb=fc?('<span style="font-size:11px;background:var(--gbg);color:var(--green);border:1px solid var(--green2);padding:2px 8px;border-radius:20px;margin-left:6px">\ud83d\udcbe '+fc+'</span>'):'';
  var h='<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">'
    +'<span style="font-size:14px;font-weight:600">'+rows.length+' \u4e2a\u5173\u952e\u8bcd'+cb+'</span>'
    +'<button class="btn btn-ghost btn-sm" data-click="exportBatchKeywordsAction">\u2193 \u5bfc\u51fa CSV</button>'
    +'</div>'
    +'<div class="table-wrap"><table><thead><tr>'
    +'<th style="min-width:200px">\u5173\u952e\u8bcd</th>'
    +'<th style="cursor:pointer" data-click="sortBatchVolumeAction">\u6708\u5747\u641c\u7d22\u91cf \u2195</th>'
    +'<th style="cursor:pointer" data-click="sortBatchDifficultyAction">\u96be\u5ea6 KD \u2195</th>'
    +'<th style="cursor:pointer" data-click="sortBatchCpcAction">CPC \u2195</th>'
    +'<th>\u8d8b\u52bf</th>'
    +'<th>来源 / 国家</th><th>搜索量与 CPC 查询日期</th><th>KD 查询日期</th>'
    +'<th>\u8be6\u60c5</th>'
    +'</tr></thead><tbody id="bkr-tbody">'
    +mkBKRows(rows,loc)+'</tbody></table></div>';
  document.getElementById('kw-res').innerHTML=safeMarkup((error ? '<div class="alert alert-err">部分指标未返回：'+escapeHtml(error)+'</div>' : '')+h);
}
function mkBKRows(rows,loc){
  return rows.map(function(r){
    var kw=r.kw||'';
    return '<tr>'
      +'<td class="td-kw kw-copy-cell"><span class="link" data-kw="'+escapeHtml(kw)+'" data-click="queryBatchRowKeywordAction">'+escapeHtml(kw)+'</span> <button class="copy-kw-btn" data-kw="'+escapeHtml(kw)+'" data-click="copyKeywordAction" title="复制" style="background:none;border:none;cursor:pointer;padding:1px 4px;border-radius:3px;color:var(--text3);font-size:11px;visibility:hidden">⎘</button></td>'
      +'<td>'+(r.sv!=null?fmt(r.sv):'\u2014')+'</td>'
      +'<td>'+kdBdg(r.kd)+'</td>'
      +'<td>'+(r.cpc!=null?'$'+Number(r.cpc).toFixed(2):'\u2014')+'</td>'
      +'<td>'+spark(r.trend||[])+'</td>'
      +'<td>'+escapeHtml([r.source,r.country].filter(Boolean).join(' / ')||'—')+'</td>'
      +'<td>'+escapeHtml(r.volumeDate||'—')+'</td><td>'+escapeHtml(r.difficultyDate||'—')+'</td>'
      +'<td><span class="link" data-kw="'+escapeHtml(kw)+'" data-click="keywordFromData" data-offset="'+(loc||2840)+'">\u67e5\u770b</span></td>'
      +'</tr>';
  }).join('');
}
function sortBKR(col){
  _bkS.a=_bkS.c===col?!_bkS.a:false;_bkS.c=col;
  _bkR.sort(function(a,b){
    var va=col===0?a.sv:col===1?(a.kd!=null?a.kd:999):(a.cpc||0);va=va||0;
    var vb=col===0?b.sv:col===1?(b.kd!=null?b.kd:999):(b.cpc||0);vb=vb||0;
    return _bkS.a?(va-vb):(vb-va);
  });
  var tb=document.getElementById('bkr-tbody');
  if(tb)tb.innerHTML=safeMarkup(mkBKRows(_bkR,_bkL));
}
function expBKR(){
  if(!_bkR.length){alert('\u65e0\u6570\u636e');return;}
  const fields = ['关键词','月均搜索量','难度KD','CPC','来源','国家','搜索量与 CPC 查询日期','KD 查询日期'];
  const rows = _bkR.map(r => [r.kw,r.sv,r.kd,r.cpc,r.source,r.country,r.volumeDate,r.difficultyDate]);
  dlCsv([fields,...rows].map(row => row.map(csvCell).join(',')).join('\r\n'),'batch_keywords.csv');
}

function copyKw(btn){
  var kw=btn.dataset.kw||'';
  navigator.clipboard.writeText(kw).then(function(){
    var orig=btn.textContent;
    btn.textContent='✓';
    btn.style.color='var(--green)';
    btn.style.opacity='1';
    setTimeout(function(){btn.textContent=orig;btn.style.color='';btn.style.opacity='0';},1200);
  }).catch(function(){
    // fallback
    var ta=document.createElement('textarea');
    ta.value=kw;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();document.execCommand('copy');
    document.body.removeChild(ta);
    btn.textContent='✓';btn.style.color='var(--green)';
    setTimeout(function(){btn.textContent='⎘';btn.style.color='';},1200);
  });
}


const actions = {
  sendKeywordsToStrategy() {
    const rows = keywordsForStrategy();
    if (!rows.length) return;
    receiveStrategyKeywords(rows);
    nav('content-strategy', null);
  },
  openKeywordWorkbench() {
    const { main, rel, q } = S.kwResults;
    try {
      loadKeywordRows([...main, ...rel, ...q].map(row => ({
        ...row, keyword: row.kw, volume: row.sv
      })));
      nav('keyword-workbench', null);
    } catch {
      showErr('kw-res', `当前结果为空或超过工作台 ${MAX_ROWS.toLocaleString('en-US')} 行上限。`);
    }
  },
  openApiAction(event) { openApiModal() },
  cacheClearAction(event) { cacheClear() },
  openDebugAction(event) { debugBacklinks() },
  showSiteAnalysisAction(event) { nav('site-explorer',null) },
  showKeywordsAction(event) { nav('keyword-explorer',null) },
  showProjectsAction(event) { nav('my-sites',null) },
  showBacklinksPageAction(event) { nav('backlinks',null) },
  analyzeSiteOnEnterAction(event) { if(event.key==='Enter')runSiteExplorer() },
  analyzeSiteAction(event) { runSiteExplorer() },
  addProjectOnEnterAction(event) { if(event.key==='Enter')addMySite() },
  addProjectAction(event) { addMySite() },
  queryKeywordsAction() { runKwDispatch(); },
  countKeywordsAction(event) { updateBKCnt() },
  queryBatchKeywordsAction(event) { runBatchKw() },
  analyzeBacklinksOnEnterAction(event) { if(event.key==='Enter')runBacklinks() },
  analyzeBacklinksAction(event) { runBacklinks() },
  closeDebugAction(event) { document.getElementById('debug-modal').classList.remove('open') },
  debugBacklinksRequestAction(event) { runDebug() },
  debugLabsRequestAction(event) { runDebugLabs() },
  countDomainsAction(event) { updateBatchCnt() },
  queryBatchDomainsAction(event) { runBatch() },
  refreshStatus() { updateStatus(); },
  closeApiAction(event) { closeApiModal() },
  closeDetailAction(event) { closeModal() },
  chartSixMonthsAction(event) { updateCharts(6,this) },
  chartYearAction(event) { updateCharts(12,this) },
  chartTwoYearsAction(event) { updateCharts(24,this) },
  chartAllAction(event) { updateCharts(0,this) },
  domainReferrersTabAction(event) { switchSTab('se-rd',this,'se-stab') },
  domainKeywordsTabAction(event) { switchSTab('se-kw',this,'se-stab') },
  domainDnsTabAction(event) { switchSTab('se-dns',this,'se-stab') },
  backlinksTabAction(event) { switchSTab('bl-bk',this,'bl-stab') },
  backlinkReferrersTabAction(event) { switchSTab('bl-rd',this,'bl-stab') },
  exportBacklinksAction(event) { exportBkCsv() },
  exportReferrersAction(event) { exportRdCsv() },
  copyKeywordAction(event) { copyKw(this) },
  refreshKeywordAction(event) { invalidateKwCache() },
  primaryKeywordsTabAction(event) { switchSTab('kwr-main',this,'kwr-stab') },
  questionKeywordsTabAction(event) { switchSTab('kwr-q',this,'kwr-stab') },
  relatedKeywordsTabAction(event) { switchSTab('kwr-rel',this,'kwr-stab') },
  exportKeywordsAction(event) { exportAllKwCsv() },
  keywordSuggestionsTabAction(event) { switchSTab('kd-sug',this,'kd-stab') },
  keywordRelatedTabAction(event) { switchSTab('kd-rel',this,'kd-stab') },
  exportKeywordDetailAction(event) { dlCsv('关键词,月均搜索量,KD,CPC\n'+[...document.querySelectorAll('#kd-sug td:first-child')].map(td=>csvCell(td.textContent)).join('\n'),'kw_detail.csv') },
  exportReferrerDetailAction(event) { exportModalData('rd') },
  exportBacklinkDetailAction(event) { exportModalData('bk') },
  sortByVolumeAction(event) { sortTable('sv',MP.kws.allItems,MP.kws.locCode) },
  sortByTrafficAction(event) { sortTable('etv',MP.kws.allItems,MP.kws.locCode) },
  sortByDifficultyAction(event) { sortTable('kd',MP.kws.allItems,MP.kws.locCode) },
  sortByRankAction(event) { sortTable('cpc',MP.kws.allItems,MP.kws.locCode) },
  sortByCpcAction(event) { sortTable('pos',MP.kws.allItems,MP.kws.locCode) },
  exportBatchDomainsAction(event) { exportBatchCsv() },
  showPageKeywordsAction(event) { showPageKws(parseInt(this.dataset.pi)) },
  pageReferrersAction(event) { loadPageBL(parseInt(this.dataset.pi)) },
  pageBacklinksAction(event) { loadPageBL2(parseInt(this.dataset.pi)) },
  sortPagesByTrafficAction(event) { sortPages('traffic') },
  sortPagesByKeywordsAction(event) { sortPages('kws') },
  closeAndViewSiteAction(event) { closeModal();viewSite(this.dataset.dm) },
  showCurrentPageReferrersAction(event) { showPageRdModal() },
  showCurrentPageBacklinksAction(event) { showPageBkModal() },
  viewDomainFromDataAction(event) { viewSite(this.dataset.dm) },
  exportBatchKeywordsAction(event) { expBKR() },
  sortBatchVolumeAction(event) { sortBKR(0) },
  sortBatchDifficultyAction(event) { sortBKR(1) },
  sortBatchCpcAction(event) { sortBKR(2) },
  queryBatchRowKeywordAction(event) { document.getElementById('kw-input').value=this.dataset.kw;switchKwMode(document.getElementById('kw-mode-single'),0);runKw() },
  exportLegacy() { exportLegacyData(); },
  async importLegacy() {
    const status = document.getElementById('project-status');
    this.disabled = true;
    try {
      applyProjects(await importLegacyProjects());
      status.textContent = '旧版站点域名已同步，可下载旧版分析缓存留档。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      this.disabled = false;
    }
  },
  refreshHistory() { showHistory(); },
  toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    this.setAttribute('aria-pressed', String(next === 'light'));
    try { localStorage.setItem('seo_theme', next); } catch { /* Storage optional. */ }
  },
  keywordSingle() { switchKwMode(this, 0); },
  keywordBatch() { switchKwMode(this, 1); },
  navigate() { nav(this.dataset.page, this); },
  viewSiteTarget() { viewSite(this.dataset.value); },
  viewSiteClose() { closeModal(); viewSite(this.dataset.value); },
  invalidateSiteCacheTarget() { invalidateSiteCache(this.dataset.value); },
  showReferringDomainsTarget() { showReferringDomains(this.dataset.value, Number(this.dataset.offset || 0)); },
  showBacklinksTarget() { showBacklinks(this.dataset.value, Number(this.dataset.offset || 0)); },
  showOrganicKwsTarget() { showOrganicKws(this.dataset.value); },
  loadPagesTarget() { loadPages(this.dataset.value); },
  loadPagesTab() { switchSTab('se-pages', this, 'se-stab'); loadPages(this.dataset.value); },
  analyzeBacklinksTarget() { document.getElementById('bl-input').value = this.dataset.value; runBacklinks(); },
  keywordTarget() { openKwDetail(this.dataset.value); },
  keywordFromData() { openKwDetail(this.dataset.kw, Number(this.dataset.offset), 'google'); },
  useKeywordTarget() { document.getElementById('kw-input').value = this.dataset.value; nav('keyword-explorer', null); },
  runKeywordTarget() { document.getElementById('kw-input').value = this.dataset.value; runKw(); },
  serpTab() { switchSTab('kd-serp', this, 'kd-stab'); loadSerp(this.dataset.value, Number(this.dataset.offset)); },
  refreshSiteIndex() { refreshSite(Number(this.dataset.offset)); },
  removeSiteIndex() { removeSite(Number(this.dataset.offset)); },
  reRenderKwTableIndex() { reRenderKwTable(this, Number(this.dataset.offset)); }
};
for (const type of ['click', 'keydown', 'input']) {
  document.addEventListener(type, event => {
    const control = event.target.closest?.('[data-' + type + ']');
    const name = control?.dataset[type];
    if (name && Object.hasOwn(actions, name)) actions[name].call(control, event);
  });
}

document.getElementById('mobile-nav').addEventListener('change', event => nav(event.target.value, null));
try {
  const theme = localStorage.getItem('seo_theme');
  if (theme === 'light') {
    document.documentElement.dataset.theme = theme;
    document.getElementById('theme-toggle').setAttribute('aria-pressed', 'true');
  }
} catch { /* Storage optional. */ }
initWorkspace();

if (location.hash === '#search-console') nav('search-console', null);
