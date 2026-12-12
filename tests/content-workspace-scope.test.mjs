import test from "node:test";import assert from "node:assert/strict";
import {contentBriefMarkdown,contentBriefVariant,contentScope,readScopedPlan,rememberContentBrief,writeScopedPlan} from "../public/v2-content-scope.js";
import {generateContentBrief} from "../src/v2/content/content-brief.js";
import {onRequestPost as requestContentBrief} from "../functions/api/v2/content/brief.js";
test("Content workspace isolates domain, country and language and never assigns legacy records",()=>{
 const values=new Map([["seo-pro-v2-content-plan",'[{"keyword":"legacy"}]']]),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 const a=contentScope({domain:"own.com",location_code:2840,language_code:"en"}),b=contentScope({domain:"own.com",location_code:2380,language_code:"it"}),c=contentScope({domain:"other.com",location_code:2840,language_code:"en"});
 assert.equal(readScopedPlan(storage,a).items.length,0);writeScopedPlan(storage,a,[{keyword:"gearbox"}],null);assert.equal(readScopedPlan(storage,a).items[0].keyword,"gearbox");assert.equal(readScopedPlan(storage,b).items.length,0);assert.equal(readScopedPlan(storage,c).items.length,0);assert.equal(contentScope({domain:"own.com"}),null);assert.ok(values.has("seo-pro-v2-content-plan"));
});
test("General content brief does not inject waterproofing industry and marks evidence unverified",()=>{
 const g=generateContentBrief({keyword:"dog harness",intent:"informational",target_language:"it"});assert.equal(g.evidence_status,"unverified");assert.equal(g.target_language,"it");assert.equal(g.draft_language,"en");assert.doesNotMatch(JSON.stringify(g),/waterproofing/i);assert.ok(g.evidence_checklist.length>=5);
 const w=generateContentBrief({keyword:"SBS membrane",intent:"transactional",industry_profile:"waterproofing"});assert.match(w.meta_description,/waterproofing/);
});

test("content brief templates preserve scope and change the editorial requirements", () => {
 const b2b=generateContentBrief({keyword:"工业齿轮箱",intent:"transactional",template:"b2b",target_language:"zh-cn"});
 assert.equal(b2b.template,"b2b");
 assert.equal(b2b.draft_language,"zh-CN");
 assert.equal(b2b.target_language,"zh-cn");
 assert.equal(b2b.evidence_status,"unverified");
 assert.equal(b2b.slug,"工业齿轮箱");
 assert.match(b2b.outline[0].heading,/规格|选型/);
 assert.ok(b2b.outline[0].subheading);
 const tools=generateContentBrief({keyword:"calcolatore pressione",template:"tool",target_language:"it"});
 assert.equal(tools.draft_language,"en");
 assert.equal(tools.target_language,"it");
 assert.equal(tools.intent_source,"template_default");
 assert.ok(tools.outline.some(item=>/boundaries|limits/i.test(item.heading)));
});

test("the Content Brief API rejects an unknown template and generates affiliate requirements without provider requests", async () => {
 const call=template=>requestContentBrief({request:new Request("https://fixture.example/api/v2/content/brief",{
  method:"POST",body:JSON.stringify({keyword:"hand drill",template,target_language:"en",intent:"commercial"}),
 })});
 const invalid=await call("miscellaneous");
 assert.equal(invalid.status,400);
 assert.equal((await invalid.json()).error.field,"template");
 const response=await call("affiliate");
 const payload=await response.json();
 assert.equal(response.status,200);
 assert.equal(payload.data.template,"affiliate");
 assert.equal(payload.data.intent_source,"input");
 assert.equal(payload.meta.actual_cost_usd,0);
 assert.ok(payload.data.evidence_checklist.some(item=>/disclosure/i.test(item)));
});

test("a new brief variant retains a previously saved standard brief and exports H1/H2/H3 structure", () => {
 const legacy={working_title:"Previous draft"};
 const item={keyword:"压力计算器",brief:legacy};
 const current=generateContentBrief({keyword:item.keyword,template:"tool",target_language:"zh-cn"});
 rememberContentBrief(item,current);
 assert.equal(contentBriefVariant(item,"standard"),legacy);
 assert.equal(contentBriefVariant(item,"tool"),current);
 assert.equal(contentBriefVariant(item,"b2b"),null);
 const markdown=contentBriefMarkdown(current);
 assert.match(markdown,/^# 压力计算器/m);
 assert.match(markdown,/^## 输入数据与使用步骤/m);
 assert.match(markdown,/^### 单位、默认值与输入边界/m);
 assert.match(markdown,/Evidence status: unverified/);
 assert.match(markdown,/Draft language: zh-CN/);
});


test("Content Plan enables export only when the current scope has keyword rows", async () => {
 const {readFile} = await import("node:fs/promises");
 const {runInNewContext} = await import("node:vm");
 const html = await readFile(new URL("../public/v2.html", import.meta.url), "utf8");
 const source = html.match(/function renderPlan\(\)\{[\s\S]*?(?=\r?\nfunction exportContentPlan)/)?.[0];
 assert.ok(source);
 const node = () => ({replaceChildren() {}, appendChild() {}, append() {}, addEventListener() {}});
 const buttons = new Map();
 const document = {
  createElement: node,
  getElementById(id) {
   if (!buttons.has(id)) buttons.set(id, node());
   return buttons.get(id);
  },
 };
 const context = {document, contentPlan: [], clusterPlan: null, planScope: null, planStore: null, briefTemplate: {value: "standard"}, text() {}};
 runInNewContext(source + "\nrenderPlan();", context);
 assert.equal(buttons.get("exportPlan")?.disabled, true);
 assert.match(html, /<button id="exportPlan" type="button" disabled>/);
 context.planScope = {key: "own.com:2840:en"};
 context.contentPlan = [{keyword: "gearbox"}];
 context.renderPlan();
 assert.equal(buttons.get("exportPlan").disabled, false);
 context.planScope = {key: "own.com:2380:it"};
 context.contentPlan = [];
 context.renderPlan();
 assert.equal(buttons.get("exportPlan").disabled, true);
});


test("Content Plan reports readiness for the selected template", async () => {
 const {readFile} = await import("node:fs/promises");
 const {runInNewContext} = await import("node:vm");
 const html = await readFile(new URL("../public/v2.html", import.meta.url), "utf8");
 const source = html.match(/function renderPlan\(\)\{[\s\S]*?(?=\r?\nfunction exportContentPlan)/)?.[0];
 assert.ok(source);
 const node = () => ({
  children: [],
  replaceChildren() { this.children = []; },
  appendChild(child) { this.children.push(child); },
  append(...children) { this.children.push(...children); },
  addEventListener() {},
 });
 const elements = new Map();
 const document = {
  createElement: node,
  getElementById(id) {
   if (!elements.has(id)) elements.set(id, node());
   return elements.get(id);
  },
 };
 const context = {
  document,
  contentPlan: [{keyword: "gearbox", brief: {template: "standard"}}],
  planScope: {key: "own.com:2840:en"},
  clusterPlan: null,
  planStore: {contentBriefVariant},
  briefTemplate: {value: "b2b"},
  text(id, value) { document.getElementById(id).textContent = value; },
 };
 runInNewContext(source + "\nrenderPlan();", context);
 const row = () => elements.get("planBody").children[0];
 assert.equal(row().children[6].textContent, "未生成");
 assert.equal(row().children[8].children[0].textContent, "生成 Brief");
 assert.match(elements.get("planSummary").textContent, /当前模板 0 个 Brief/);
 context.briefTemplate.value = "standard";
 context.renderPlan();
 assert.equal(row().children[6].textContent, "已生成");
 assert.equal(row().children[8].children[0].textContent, "查看 Brief");
 assert.match(elements.get("planSummary").textContent, /当前模板 1 个 Brief/);
});

test("a standalone Markdown brief preserves the website and target market", () => {
 const scope = contentScope({domain: "own.com", location_code: 2380, language_code: "it"});
 const brief = generateContentBrief({keyword: "calcolatore pressione", target_language: "it"});
 const markdown = contentBriefMarkdown(brief, scope);
 assert.match(markdown, /^- Site: own\.com$/m);
 assert.match(markdown, /^- Target market \(location code\): 2380$/m);
 assert.match(markdown, /^- Market language: it$/m);
 assert.match(markdown, /^- Evidence status: unverified$/m);
 assert.doesNotMatch(contentBriefMarkdown(brief), /^- Site:/m);
});
