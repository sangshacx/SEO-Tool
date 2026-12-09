import {buildOutreachDraft} from "./v2-backlink-outreach-draft.js";
export function mountOutreachWorkspace({panel,item,research,fetchImpl,isCurrent}){
 const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const own=item.own_domain,source=item.referring_domain,q=new URLSearchParams({own_domain:own,referring_domain:source});
 const h=el("h3","外链开发邮件与联系记录"),note=el("p","英文规则草稿，不调用AI或邮件服务。只使用你输入的真实资料；请核对对象、联系许可与适用规则。");
 const form=el("div");form.className="prospect-research-form";
 const field=(label,type="text")=>{const l=el("label",label),v=el(type==="textarea"?"textarea":"input");if(type!=="textarea")v.type=type;l.append(v);form.append(l);return v;};
 const brand=field("公司名称"),url=field("自己网站的真实资源 URL","url"),why=field("对方页面／主题及相关性（英文）","textarea"),benefit=field("资源对其读者的实际价值（英文）","textarea");
 const draft=el("textarea");draft.rows=12;draft.setAttribute("aria-label","英文开发邮件草稿");draft.readOnly=true;draft.style.width="100%";
 const make=el("button","生成英文草稿 · $0"),copy=el("button","复制草稿"),msg=el("p");make.type=copy.type="button";copy.disabled=true;
 let stopped=false;
 make.addEventListener("click",()=>{if(!isCurrent()||stopped)return;try{const d=buildOutreachDraft({own,source,channel:research?.channel,company:brand.value,resourceUrl:url.value,value:benefit.value,recipientNote:why.value});draft.value="Subject: "+d.subject+"\n\n"+d.body;copy.disabled=false;msg.textContent=d.note;}catch(e){msg.textContent=e.message;}});
 copy.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(draft.value);msg.textContent="已复制，未发送。";}catch{msg.textContent="请手动复制。";}});
 const tracker=el("div"),history=el("div"),event=el("select"),channel=el("select"),date=el("input"),evidence=el("textarea"),save=el("button","记录实际事件"),refresh=el("button","读取联系记录");
 for(const [v,t] of [["contacted","已联系"],["follow_up","已跟进"],["replied","收到回复"],["declined","被拒绝"],["accepted","对方同意（未验证外链）"],["stop_contact","停止联系"]]){const o=el("option",t);o.value=v;event.append(o);}
 for(const [v,t] of [["email","邮件"],["contact_form","联系表单"],["platform","站内平台"],["other","其他"]]){const o=el("option",t);o.value=v;channel.append(o);}
 date.type="date";date.value=new Date().toISOString().slice(0,10);date.max=date.value;evidence.placeholder="实际事件及依据（不要填入密码或敏感邮件正文）";evidence.maxLength=1000;
 event.setAttribute("aria-label","联系事件");channel.setAttribute("aria-label","联系渠道");date.setAttribute("aria-label","事件日期");evidence.setAttribute("aria-label","事件依据");
 save.type=refresh.type="button";
 const render=d=>{if(!isCurrent())return;stopped=d.stop_contact;make.disabled=stopped;copy.disabled=stopped||!draft.value;if(stopped){draft.value="";msg.textContent="已记录停止联系，不再生成开发邮件。";}history.replaceChildren(el("p",Object.entries(d.totals??{}).map(([k,v])=>k+": "+v).join(" · ")||"暂无记录"));for(const r of d.rows??[])history.append(el("p",r.event_date+" · "+r.event_type+" · "+r.channel+" · "+r.evidence_note));};
 const run=async(body)=>{const r=await fetchImpl("/api/v2/backlinks/outreach-events"+(body?"":"?"+q),body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:undefined),p=await r.json();if(!r.ok||!p.ok)throw Error(p.error?.message??"读取失败");render(p.data);};
 // Until history is loaded, do not generate drafts for an unknown opt-out state.
 make.disabled=true;
 refresh.addEventListener("click",async()=>{refresh.disabled=true;try{await run();}catch(e){history.textContent=e.message;}finally{refresh.disabled=false;}});
 let pendingId=null,pendingSignature=null;
 save.addEventListener("click",async()=>{if(save.disabled)return;const content={own_domain:own,referring_domain:source,event_type:event.value,channel:channel.value,event_date:date.value,evidence_note:evidence.value},sig=JSON.stringify(content);if(sig!==pendingSignature){pendingId=crypto.randomUUID();pendingSignature=sig;}save.disabled=true;try{await run({...content,client_event_id:pendingId});pendingId=pendingSignature=null;evidence.value="";}catch(e){history.textContent=e.message;}finally{save.disabled=false;}});
 tracker.append(el("h4","人工联系时间线"),event,channel,date,evidence,save,refresh,history);
 panel.append(h,note,form,make,copy,draft,msg,tracker);
}
