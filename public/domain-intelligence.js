import { describeAddressEvidence } from "./domain-intelligence-evidence.js";

const $=id=>document.getElementById(id);
let results=[],stopped=false;
const date=v=>v?String(v).slice(0,10):"未知";
const age=n=>Number.isFinite(n)?(n/365.2425).toFixed(1)+" 年":"未知";
const snapshot=v=>v?.available&&/^\d{14}$/.test(v.timestamp??"")?v.timestamp.replace(/^(\d{4})(\d{2})(\d{2}).*$/,"$1-$2-$3"):"未知";
function td(tr,value,cls){const e=document.createElement("td");e.textContent=value??"未知";if(cls)e.className=cls;tr.append(e);return e;}
function link(parent,title,url){const a=document.createElement("a");a.textContent=title;a.href=url;a.target="_blank";a.rel="noopener noreferrer";parent.append(a);}
function details(parent,title,value){const d=document.createElement("details"),s=document.createElement("summary"),p=document.createElement("pre");s.textContent=title;p.textContent=value;d.append(s,p);parent.append(d);}
function render(item){
 const tr=document.createElement("tr");const r=item.rdap?.data??{},dns=item.dns?.data?.items??[],a=item.archive?.data;
 td(tr,item.domain);const regCell=td(tr,item.rdap?.ok?date(r.registration):"查询失败",item.rdap?.ok?"":"bad");if(!item.rdap?.ok)details(regCell,"失败原因",item.rdap?.error??item.error??"未返回 RDAP 数据");td(tr,age(r.ageDays));td(tr,date(r.expiration));td(tr,r.expiresInDays,Number.isFinite(r.expiresInDays)&&r.expiresInDays<=90?(r.expiresInDays<0?"bad":"warn"):"");td(tr,r.registrar);
 const address=describeAddressEvidence(item.dns);
 const d=td(tr,address.label,address.status==="lookup_failed"?"bad":"");if(!item.dns?.ok)details(d,"失败原因",item.dns?.error??item.error??"未返回 DNS 数据");
 if(dns.length)details(d,"全部 DNS 记录",dns.map(x=>x.type+" ("+(x.source??"") +" "+x.status+")\n"+(x.records.map(y=>y.data+" · TTL "+y.ttl).join("\n")||x.error||"无记录")).join("\n\n"));
 const ac=td(tr,item.archive?.ok?(a?.available?snapshot(a):"未找到快照"):"查询失败",item.archive?.ok?"":"bad");if(!item.archive?.ok)details(ac,"失败原因",item.archive?.error??item.error??"未返回历史数据");
 const l=td(tr,"");l.className="links";
 if(item.links){link(l,"ICANN",item.links.icann);link(l,"Wayback 历史",item.links.history);link(l,"证书透明度",item.links.certificates);}
 if(r.source)link(l,"RDAP 原始记录",r.source);
 details(l,"查询状态 / 注册详情",JSON.stringify({checkedAt:item.checkedAt,registration:r.registration,expiration:r.expiration,changed:r.changed,status:r.status,nameservers:r.nameservers,rdapError:item.rdap?.error,dnsError:item.dns?.error,archiveError:item.archive?.error,error:item.error},null,2));
 $("rows").append(tr);
 $("total").textContent=results.length;
 $("soon").textContent=results.filter(x=>Number.isFinite(x.rdap?.data?.expiresInDays)&&x.rdap.data.expiresInDays<=90).length;
 $("unknown").textContent=results.filter(x=>!x.rdap?.data?.registration).length;
}
function csvCell(v){let s=String(v??"");if(/^[\s]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
$("csv").addEventListener("click",()=>{
 const headers=["domain","registration_utc","age_days","expiration_utc","expires_in_days","registrar","last_changed","dns_json","archive_snapshot","checked_at","rdap_source","rdap_error","archive_error","error","dns_address_status","dns_error"];
 const rows=results.map(x=>{const r=x.rdap?.data??{};return [x.domain,r.registration,r.ageDays,r.expiration,r.expiresInDays,r.registrar,r.changed,JSON.stringify(x.dns?.data?.items??[]),x.archive?.data?.timestamp,x.checkedAt,r.source,x.rdap?.error,x.archive?.error,x.error,describeAddressEvidence(x.dns).status,x.dns?.error]});
 const blob=new Blob(["\ufeff"+[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="domain-intelligence.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$("stop").addEventListener("click",()=>{stopped=true;$("stop").disabled=true;$("progress").textContent="停止后续请求，等待当前查询结束…"});
$("form").addEventListener("submit",async e=>{
 e.preventDefault();const inputs=[...new Set($("domains").value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean))];
 if(!inputs.length||inputs.length>200){$("progress").textContent="请输入 1–200 个域名";return;}
 results=[];stopped=false;$("rows").replaceChildren();for(const id of ["total","soon","unknown"])$(id).textContent="0";
 $("run").disabled=true;$("stop").disabled=false;$("csv").disabled=true;
 try{for(let i=0;i<inputs.length&&!stopped;i+=2){
   const batch=inputs.slice(i,i+2);
   const items=await Promise.all(batch.map(async domain=>{
     try{const res=await fetch("/api/domain-intelligence?domain="+encodeURIComponent(domain),{cache:"no-store"});const j=await res.json();if(!res.ok||!j.ok)throw Error(j.error||"查询失败");return j.data;}
     catch(e){return {domain,error:String(e.message??e)};}
   }));
   for(const item of items){results.push(item);render(item);}
   $("progress").textContent=results.length+" / "+inputs.length+" 已完成";
 }}finally{$("run").disabled=false;$("stop").disabled=true;$("csv").disabled=!results.length;$("progress").textContent=(stopped?"已停止：":"已完成：")+results.length+" / "+inputs.length;}
});
