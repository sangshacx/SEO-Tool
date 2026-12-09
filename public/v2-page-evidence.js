// Parse manually supplied HTML in an inert, never-mounted template.
// No external fetch, script execution, or raw HTML rendering.
const compact=value=>String(value??"").replace(/\s+/g," ").trim();
const key=value=>compact(value).normalize("NFKC").toLowerCase();
function webUrl(value,base){if(!compact(value))return null;try{const u=new URL(value,base);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u:null;}catch{return null;}}
function urlKey(value){const u=webUrl(value);if(!u)return null;u.hash="";return u.href;}
export function inspectPastedHtml(html,pageUrl,doc=globalThis.document){
 if(typeof html!=="string"||!html.trim()||html.length>500000)throw new Error("Paste HTML source (1–500,000 characters).");
 const page=webUrl(pageUrl);if(!page)throw new Error("Enter the actual source page URL.");
 const template=doc.createElement("template");template.innerHTML=html;
 const root=template.content;
 const attrs=(selector,name)=>[...root.querySelectorAll(selector)].map(x=>compact(x.getAttribute(name))).filter(Boolean);
 const baseTag=root.querySelector("base[href]");const base=webUrl(baseTag?.getAttribute("href"),page.href)?.href??page.href;
 const absolute=value=>webUrl(value,base)?.href??null;
 const relHas=(el,term)=>compact(el.getAttribute("rel")).toLowerCase().split(" ").includes(term);
 const links=[...root.querySelectorAll("link[rel]")];
 const canonicals=links.filter(x=>relHas(x,"canonical")).map(x=>({raw:compact(x.getAttribute("href")),url:absolute(x.getAttribute("href"))}));
 const alternates=links.filter(x=>relHas(x,"alternate")&&x.hasAttribute("hreflang")).map(x=>({lang:compact(x.getAttribute("hreflang")).toLowerCase(),url:absolute(x.getAttribute("href"))}));
 const headings=[...root.querySelectorAll("h1,h2,h3")].map(x=>({level:Number(x.tagName.slice(1)),text:compact(x.textContent).slice(0,300)}));
 const internal=new Set();let internalAnchors=0,emptyAnchors=0;
 for(const a of root.querySelectorAll("a[href]")){
   const raw=compact(a.getAttribute("href"));if(!raw||raw.startsWith("#"))continue;
   const u=webUrl(raw,base);if(!u||u.hostname!==page.hostname)continue;u.hash="";
   internal.add(u.href);internalAnchors++;if(!compact(a.textContent)&&!a.querySelector("img[alt]:not([alt=''])"))emptyAnchors++;
 }
 const imgs=[...root.querySelectorAll("img")];
 const images={total:imgs.length,missing_alt:imgs.filter(x=>!x.hasAttribute("alt")).length,empty_alt:imgs.filter(x=>x.hasAttribute("alt")&&!compact(x.getAttribute("alt"))).length,observations:imgs.slice(0,50).map(x=>({src:compact(x.getAttribute("src")).slice(0,500),alt:x.hasAttribute("alt")?compact(x.getAttribute("alt")).slice(0,300):null}))};
 const titles=[...root.querySelectorAll("title")].map(x=>compact(x.textContent)).filter(Boolean);
 const descriptions=[...root.querySelectorAll("meta[name]")].filter(x=>key(x.getAttribute("name"))==="description").map(x=>compact(x.getAttribute("content")));
 const robots=[...root.querySelectorAll("meta[name]")].filter(x=>["robots","googlebot"].includes(key(x.getAttribute("name")))).map(x=>({name:key(x.getAttribute("name")),content:compact(x.getAttribute("content"))}));
 const flags=[];
 if(!titles.length)flags.push("No nonempty title observed in supplied HTML.");
 if(titles.length>1)flags.push("Multiple nonempty title elements: verify actual head.");
 if(!descriptions.some(Boolean))flags.push("No nonempty meta description observed; Google may use page text.");
 const h1=headings.filter(h=>h.level===1&&h.text);
 if(h1.length!==1)flags.push("Review main visible heading clarity; H1 count alone is not a ranking penalty.");
 if(headings.some((h,i)=>i>0&&h.level>headings[i-1].level+1))flags.push("Review skipped heading levels for readability/accessibility.");
 if(canonicals.length>1||canonicals.some(x=>!x.url))flags.push("Review multiple or invalid canonical annotations.");
 if(canonicals.some(x=>x.url&&urlKey(x.url)!==urlKey(page.href)))flags.push("Declared canonical differs from supplied page URL; verify intent and Google's selected canonical separately.");
 if(robots.some(x=>/(^|[\s,])noindex([\s,]|$)/i.test(x.content)))flags.push("Noindex meta directive observed; verify intended indexability and response headers.");
 if(alternates.length&&!alternates.some(x=>urlKey(x.url)===urlKey(page.href)))flags.push("HTML hreflang set lacks an observed self-reference; check sitemap/HTTP annotations too.");
 if(alternates.some(x=>!x.url||!x.lang))flags.push("Review empty/invalid hreflang link.");
 if(alternates.some((x,i)=>alternates.slice(0,i).some(y=>y.lang===x.lang&&y.url!==x.url)))flags.push("Conflicting URLs for the same hreflang code.");
 if(emptyAnchors)flags.push("Review internal links with no observed text or image alt.");
 return {source:"user_supplied_html",page:page.href,title:titles,descriptions,headings:headings.slice(0,150),heading_count:headings.length,images,canonicals,alternates,robots,internal_link_count:internal.size,internal_anchor_count:internalAnchors,internal_links:[...internal].slice(0,100),flags,
  limits:"Only pasted static markup; no HTTP status, headers, robots.txt, sitemap, rendered visibility, page speed or Google index status verified. Same hostname links only."};
}
export function comparePageEvidence(own,rival){
 const ownHeadings=new Set(own.headings.map(h=>key(h.text)).filter(Boolean));
 const unmatched=rival.headings.filter(h=>h.text&&!ownHeadings.has(key(h.text))).map(h=>h.text);
 const reciprocal=[];
 for(const a of own.alternates.filter(a=>urlKey(a.url)===urlKey(rival.page))){
   reciprocal.push({alternate:a.lang,return_link_observed:rival.alternates.some(x=>urlKey(x.url)===urlKey(own.page))});
 }
 return {unmatched_headings:[...new Set(unmatched)].slice(0,30),reciprocal,
 note:"Exact heading text differences only, not confirmed semantic content gaps. A missing HTML return annotation does not exclude sitemap or HTTP-header annotations. Review the actual supplied content before editing."};
}
