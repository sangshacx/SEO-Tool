const choices={channel:[["unknown","未知"],["directory","企业／供应商目录"],["guest_article","文章投稿"],["editorial","媒体编辑推荐"],["association","行业协会"],["partner","商业伙伴"],["resource","资源页面"],["other","其他"]],cost:[["unknown","未知"],["free","免费"],["paid","付费"],["mixed","部分免费／部分付费"]],difficulty:[["unknown","未知"],["low","低"],["medium","中"],["high","高"]],link_state:[["unknown","未检查"],["observed","人工观察到链接"],["not_found","人工未找到链接"]]};
const fields=[["channel","获取渠道"],["cost","费用类型"],["difficulty","人工评估难度"],["entry_url","注册／投稿入口 URL"],["contact_url","联系页面 URL"],["evidence_url","核查依据 URL"],["evidence_note","核查依据与开发说明"],["acquired_source_url","获得外链的来源 URL"],["acquired_target_url","指向自己网站的目标 URL"],["link_state","人工核查结果"],["checked_date","人工核查日期"]];
let generation=0;
export async function openResearch(item,panel,fetchImpl=fetch){
 const id=++generation,own=item.own_domain,source=item.referring_domain;
 panel.hidden=false;panel.replaceChildren();panel.textContent="读取 "+source+" 的研究记录…";panel.scrollIntoView({block:"nearest"});
 const q=new URLSearchParams({own_domain:own,referring_domain:source});
 try{
 const res=await fetchImpl("/api/v2/backlinks/prospect-research?"+q),payload=await res.json();if(id!==generation)return;if(!res.ok||!payload.ok)throw Error(payload.error?.message??"读取失败");
 const d=payload.data;let revision=d.revision;
 panel.replaceChildren();
 const heading=document.createElement("h3");heading.textContent=source+" · 外链开发研究";
 const notice=document.createElement("p");notice.textContent="以下为人工记录，不代表平台同意投稿、免费发布或已获得外链。付费推广须按 Google 规则标记 sponsored 或 nofollow。";
 const hint=document.createElement("p");hint.textContent=d.homepage_hints?.length?"缓存首页文字线索："+d.homepage_hints.map(x=>x.phrase).join(" · ")+"（未验证入口）":"暂无缓存首页渠道线索。可先使用相关性检查，再打开实际网站核查。";
 const form=document.createElement("form");form.className="prospect-research-form";const inputs={};
 for(const [key,label] of fields){const wrapper=document.createElement("label");wrapper.textContent=label;let el;if(choices[key]){el=document.createElement("select");for(const [v,t] of choices[key]){const opt=document.createElement("option");opt.value=v;opt.textContent=t;el.append(opt);}}else{el=document.createElement(key==="evidence_note"?"textarea":"input");if(key==="checked_date")el.type="date";else if(key.endsWith("_url")){el.type="url";el.maxLength=2048;el.placeholder="https://…";}else el.maxLength=2000;}el.value=d.research?.[key]??"";inputs[key]=el;wrapper.append(el);form.append(wrapper);}
 const save=document.createElement("button"),status=document.createElement("p");save.type="submit";save.textContent="保存人工研究 · $0";status.setAttribute("aria-live","polite");form.append(save,status);
 form.addEventListener("submit",async e=>{e.preventDefault();if(id!==generation||save.disabled)return;save.disabled=true;try{const research=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));const r=await fetchImpl("/api/v2/backlinks/prospect-research",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({own_domain:own,referring_domain:source,research,expected_revision:revision})});const p=await r.json();if(id!==generation)return;if(!r.ok||!p.ok)throw Error(p.error?.message??"保存失败");revision=p.data.revision;status.textContent="已保存 · revision "+revision+" · $0（人工记录，未自动验证）";}catch(err){if(id===generation)status.textContent=err.message;}finally{save.disabled=false;}});
 const tools=document.createElement("div"),report=document.createElement("div");report.setAttribute("aria-live","polite");
 const action=async(mode,button)=>{button.disabled=true;report.textContent="检查公开网页（最多一个页面）…";try{const r=await fetchImpl("/api/v2/backlinks/public-evidence",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({own_domain:own,referring_domain:source,mode,allow_public_fetch:true})}),p=await r.json();if(id!==generation)return;if(!r.ok||!p.ok)throw Error(p.error?.message??"检查失败");const d=p.data;report.replaceChildren();const h=document.createElement("p");h.textContent=({entry_candidates:"发现候选入口（未验证资格或费用）",no_entry_candidates_in_static_html:"静态首页未发现匹配入口",static_anchor_observed:"静态HTML发现匹配的目标外链",not_observed_in_static_html:"静态HTML未观察到链接（不代表失效）",unavailable:"无法确认："+(d.reason??"未知")})[d.status]??d.status;report.append(h);const detail=document.createElement("p");detail.textContent=(d.checked_at??"")+" · "+(p.meta.cached?"缓存":"公开页面检查")+" · DataForSEO $0";report.append(detail);for(const x of d.rows??[]){const row=document.createElement("p"),a=document.createElement("a");a.href=x.url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=x.anchor||x.url;row.append(a,document.createTextNode(" · "+(x.channel??("rel="+(x.rel?.join(" ")||"未声明")))+" · "+x.url));report.append(row);} }catch(e){if(id===generation)report.textContent=e.message;}finally{button.disabled=false;}};
 for(const [mode,label] of [["discover","发现公开入口 · $0"],["verify","检查已保存外链 · $0"]]){const button=document.createElement("button");button.type="button";button.textContent=label;button.addEventListener("click",()=>action(mode,button));tools.append(button);}
 const guidance=document.createElement("p");guidance.textContent="入口检查只读首页；外链检查使用已保存来源及目标 URL。需要先保存修改。结果只读，不自动修改人工记录或 Link Won 状态；正常观察缓存24小时。";
 tools.append(guidance,report);
 const close=document.createElement("button");close.type="button";close.textContent="关闭研究记录";close.addEventListener("click",()=>{generation++;panel.hidden=true;panel.replaceChildren();});
 panel.append(heading,notice,hint,form,tools,close);panel.scrollIntoView({block:"nearest"});
 }catch(e){if(id===generation)panel.textContent=e.message??"读取失败";}
}
export function closeResearch(panel){generation++;if(panel){panel.hidden=true;panel.replaceChildren();}}
if(typeof window!=="undefined")window.BacklinkResearch={openResearch,closeResearch};
