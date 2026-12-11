// Public-source domain intelligence; no paid SEO requests or user-selected fetch destinations.
const DAY=86400000;
export function normalizeDomain(input){
  const raw=String(input??"").trim();
  if(!raw||raw.length>2048) throw Error("请输入有效域名");
  const u=new URL(/^https?:\/\//i.test(raw)?raw:"https://"+raw);
  const host=u.hostname.toLowerCase().replace(/\.$/,"").replace(/^www\./,"");
  if(u.username||u.password||! /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host)) throw Error("仅支持公开 DNS 域名，不支持 IP 地址");
  return host;
}
async function json(url,fetcher,timeout=12000,accept="application/json"){
  const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),timeout);
  try{
    const r=await fetcher(url,{headers:{Accept:accept},redirect:"manual",signal:ctrl.signal});
    if(!r.ok) throw Error(new URL(url).hostname+": HTTP "+r.status);
    return await r.json();
  }catch(e){throw Error(new URL(url).hostname+": "+(e.message??String(e)));}finally{clearTimeout(timer)}
}
export function summarizeRdap(doc,now=Date.now()){
  const event=(type)=>doc.events?.find(e=>e.eventAction===type)?.eventDate??null;
  const registration=event("registration"),expiration=event("expiration");
  const days=(v)=>v&&Number.isFinite(Date.parse(v))?Math.floor((Date.parse(v)-now)/DAY):null;
  const regTime=Date.parse(registration??"");
  const registrar=doc.entities?.find(e=>e.roles?.includes("registrar"));
  const registrarName=registrar?.vcardArray?.[1]?.find(e=>e[0]==="fn")?.[3]??registrar?.handle??null;
  return {domain:doc.ldhName??null,registration,expiration,changed:event("last changed"),ageDays:Number.isFinite(regTime)&&regTime<=now?Math.floor((now-regTime)/DAY):null,expiresInDays:days(expiration),registrar:registrarName,status:doc.status??[],nameservers:(doc.nameservers??[]).map(x=>x.ldhName).filter(Boolean)};
}
export async function lookupDomain(input,{fetcher=(url,init)=>globalThis.fetch(url,init),now=Date.now()}={}){
  const domain=normalizeDomain(input);
  const tld=domain.split(".").pop();
  const rdapTask=async()=>{
    // Bootstrap URLs come only from the IANA registry, not from the request or RDAP links.
    let base=({com:"https://rdap.verisign.com/com/v1/",net:"https://rdap.verisign.com/net/v1/"})[tld];
    if(!base){const bootstrap=await json("https://data.iana.org/rdap/dns.json",fetcher);
    const urls=bootstrap.services?.find(s=>s[0].includes(tld))?.[1]??[];
    base=urls.find(s=>s.startsWith("https://"));}
    if(!base)throw Error("该后缀没有 HTTPS RDAP 服务");
    const url=new URL(base.endsWith("/")?base:base+"/");
    if(url.protocol!=="https:"||url.username||url.password||url.port||url.search||url.hash)throw Error("RDAP 服务地址无效");
    const target=new URL("domain/"+encodeURIComponent(domain),url).href;
    const doc=await json(target,fetcher,12000,"application/rdap+json");
    if(doc.objectClassName!=="domain"||!doc.ldhName)throw Error("未返回有效的域名注册对象");
    if(doc.ldhName.toLowerCase().replace(/\.$/,"")!==domain)throw Error("注册对象与输入域名不同，请输入注册域名");
    return {...summarizeRdap(doc,now),source:target};
  };
  const types=["A","AAAA","CNAME","NS","MX","TXT","CAA"];
  const readDns = async (url, accept) => {
    const data = await json(url, fetcher, 6500, accept);
    if (!Number.isInteger(data?.Status) || (data.Answer != null && !Array.isArray(data.Answer))) {
      throw Error("DNS 返回格式不正确");
    }
    if (data.TC === true) throw Error("DNS 响应被截断");
    if (data.Status !== 0 && data.Status !== 3) throw Error("DNS 状态码 " + data.Status);
    return data;
  };
  const dnsTask=async()=>{
    const query=async type=>{
      try{
        const url="https://dns.google/resolve?name="+encodeURIComponent(domain)+"&type="+type;
        let d;let source="Google Public DNS";
        try{d=await readDns(url);}catch(first){source="Cloudflare DNS";try{d=await readDns("https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(domain)+"&type="+type,"application/dns-json");}catch(second){throw Error("Google Public DNS: "+first.message+"; Cloudflare DNS: "+second.message);}}
        const code={A:1,AAAA:28,CNAME:5,NS:2,MX:15,TXT:16,CAA:257}[type];
        return {type,source,status:d.Status===0?"ok":"DNS 3",records:d.Status===0?(d.Answer??[]).filter(x=>x?.type===code&&typeof x.data==="string").map(x=>({name:x.name,data:x.data,ttl:x.TTL})):[]};
      }catch(e){return {type,status:"error",error:String(e.message??e),records:[]}}
    };
    const items=[];for(let i=0;i<types.length;i+=2)items.push(...await Promise.all(types.slice(i,i+2).map(query)));
    if(items.every(x=>x.status==="error"))throw Error(items.map(x=>x.type+": "+x.error).join("; "));
    return {source:"Google Public DNS / Cloudflare DNS",items};
  };
  const archiveTask=async()=>{
    const endpoint="https://archive.org/wayback/available?url="+encodeURIComponent("https://"+domain+"/")+"&timestamp=19960101";
    const d=await json(endpoint,fetcher,10000);
    const x=d.archived_snapshots?.closest;
    return {source:endpoint,available:!!x?.available,timestamp:x?.timestamp??null};
  };
  const results=await Promise.allSettled([rdapTask(),dnsTask(),archiveTask()]);
  const section=(x)=>x.status==="fulfilled"?{ok:true,data:x.value}:{ok:false,error:String(x.reason?.message??x.reason)};
  return {domain,checkedAt:new Date(now).toISOString(),rdap:section(results[0]),dns:section(results[1]),archive:section(results[2]),links:{history:"https://web.archive.org/web/*/"+domain+"/",certificates:"https://crt.sh/?q="+encodeURIComponent("%."+domain),icann:"https://lookup.icann.org/en/lookup?name="+encodeURIComponent(domain)}};
}
export async function onRequestGet({request}){
  try{
    const domain=new URL(request.url).searchParams.get("domain");
    normalizeDomain(domain);
    const data=await lookupDomain(domain);
    return Response.json({ok:true,data},{headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }catch(e){return Response.json({ok:false,error:String(e.message??e)},{status:400,headers:{"Cache-Control":"no-store"}})}
}
