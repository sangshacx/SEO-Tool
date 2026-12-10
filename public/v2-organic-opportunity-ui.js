import {inspectPastedHtml,comparePageEvidence} from "./v2-page-evidence.js";
import {readPublicWpEvidence,importPublicWpRecords,buildWpBrief} from "./v2-wp-evidence.js";
import { mountTechnicalCacheReport, technicalCacheReportMarkup } from "./v2-technical-cache-report.js";

const OPPORTUNITY_ENDPOINT = "/api/v2/organic/opportunities";
const RELEVANCE_ENDPOINT="/api/v2/organic/relevance-profile";
const PAGE_EVIDENCE_ENDPOINT = "/api/v2/organic/page-evidence";
const TECHNICAL_EVIDENCE_ENDPOINT="/api/v2/organic/technical-evidence";
const GA4_COMMERCIAL_ENDPOINT="/api/v2/organic/ga4-commercial";
const VALIDATION_ENDPOINT="/api/v2/organic/validation";
const WORKFLOW_ENDPOINT = "/api/v2/organic/action-workflow";

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function num(value) {
  const number = finite(value);
  return number === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(number);
}

function hostname(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function organicOpportunityPanelMarkup() {
  return `
    <div class="v2-organic-panel" data-v2-organic-panel="opportunities" hidden>
      <div class="v2-organic-opportunity-head">
        <div>
          <b>Opportunity Center</b>
          <span>按推荐范围分别使用 DataForSEO 缓存或全站 GSC 证据。这个决策层固定 $0，不会发起 DataForSEO 或 Google 请求。</span>
        </div>
        <button type="button" data-v2-organic-opportunities-run>Recalculate · $0</button>
      </div>

      <div class="v2-opportunity-scope-control"><label>推荐范围 <select data-v2-recommendation-scope><option value="market">当前市场 · DataForSEO</option><option value="global_gsc">全站 GSC · 所有市场</option></select></label><p data-v2-recommendation-scope-note aria-live="polite">当前市场仅使用匹配国家及语言的缓存，不混入全站 GSC。</p></div>
      <details class="v2-organic-opportunity-note" data-v2-relevance-settings>
        <summary>Business Relevance · 按网站配置</summary>
        <p>每行一个词或短语，最多80条，每条120字符。排除词仅过滤关键词证据，不删除数据。未匹配词仍可研究。配置保存到网站独立数据库；旧浏览器配置可手动保存导入，已有服务器配置优先。</p>
        <label>产品 / 主题词<textarea data-v2-relevance="product_terms" rows="3" placeholder="waterproof membrane"></textarea></label>
        <label>采购 / 转化意图词<textarea data-v2-relevance="buyer_terms" rows="3" placeholder="supplier"></textarea></label>
        <label>明确排除词<textarea data-v2-relevance="exclude_terms" rows="3" placeholder="betonn.sbs"></textarea></label>
        <button type="button" data-v2-relevance-save>Save &amp; Recalculate · $0</button>
        <p data-v2-relevance-status aria-live="polite"></p>
      </details>
      <div class="v2-organic-opportunity-sources">
        <article data-v2-opportunity-source="organic_keywords"><span>Organic Keywords</span><b>Not loaded</b><small>用于 4–20 位 Quick Wins、KD、Volume、Intent</small><button type="button" data-v2-opportunity-go="keywords">Open Organic Keywords</button></article>
        <article data-v2-opportunity-source="top_pages"><span>Top Pages</span><b>Not loaded</b><small>用于页面 Traffic、Top 10、Up/Down/Lost 风险</small><button type="button" data-v2-opportunity-go="pages">Open Top Pages</button></article>
        <article data-v2-opportunity-source="gsc_pages"><span>GSC Performance</span><b>Optional</b><small>全站范围（非所选市场）；Query+Page 优先使用历史 CTR，样本不足则使用暂定阈值</small><button type="button" data-v2-opportunity-go="gsc">Open GSC Performance</button></article>
        <article data-v2-opportunity-source="ai_visibility"><span>AI History</span><b>Optional</b><small>用于 Google AI Overview / ChatGPT 的 stored New/Lost mention recovery 信号</small><button type="button" data-v2-opportunity-ai-visibility>Open AI Visibility</button></article>
        <article data-v2-opportunity-source="ai_prompt_tracker"><span>Prompt Tracker</span><b>Optional</b><small>用于 Saved Prompt 的 repeated mention / citation loss 信号</small><button type="button" data-v2-opportunity-ai-visibility>Open Prompt Tracker</button></article>
        <article data-v2-opportunity-source="gsc_generative_ai"><span>GSC Generative</span><b>Optional</b><small>Property-global first-party filtered searchAppearance trend；不等于当前市场</small><button type="button" data-v2-opportunity-ai-visibility>Open First-party AI View</button></article>
      </div>

      <details class="v2-organic-opportunity-note"><summary>待核查线索 · 不进入首要推荐</summary><p data-v2-scope-review-summary></p><div data-v2-scope-review-rows></div></details>
      <details class="v2-organic-opportunity-note">
        <summary>Historical CTR · 历史基准及数据范围</summary>
        <p data-v2-ctr-baseline aria-live="polite">重算后显示全站 GSC 历史基准；国家与设备联合明细需单独同步，Google 不提供搜索语言维度。</p>
      </details>
      <details class="v2-organic-opportunity-note">
        <summary>GSC Country &amp; Device · 独立诊断</summary>
        <p>国家三字母代码（USA、GBR、VNM、MYS），可只选设备。不是 DataForSEO 市场筛选，不代表语言。先在 GSC Performance 勾选联合数据同步。</p>
        <label>Country <input data-v2-gsc-market-country maxlength="3" placeholder="USA"></label>
        <label>Device <select data-v2-gsc-market-device><option value="">All devices</option><option>MOBILE</option><option>DESKTOP</option><option>TABLET</option></select></label>
        <p data-v2-gsc-market-summary aria-live="polite">设置后点击 Recalculate。</p>
        <p data-v2-gsc-market-overlap></p>
        <div class="v2-organic-table-shell"><table class="v2-organic-table"><thead><tr><th>Query</th><th>Page</th><th>Clicks</th><th>Impressions</th><th>Position</th><th>CTR</th><th>CTR Review</th></tr></thead><tbody data-v2-gsc-market-rows></tbody></table></div>
      </details>
      <details class="v2-organic-opportunity-note" data-v2-page-evidence>
        <summary>Page &amp; SERP Evidence · 页面诊断</summary>
        <p>只读现有7天 SERP 缓存；输入网页源代码进行本地静态 HTML 检查。没有正文证据时不推断内容缺口。</p>
        <label>Page URL <input type="url" data-v2-page-evidence-url placeholder="https://example.com/product/"></label>
        <label>Keyword <input data-v2-page-evidence-keyword maxlength="80"></label>
        <button type="button" data-v2-page-evidence-serp>Read cached SERP · $0</button>
        <p data-v2-page-evidence-status aria-live="polite"></p>
        <div class="v2-organic-table-shell"><table class="v2-organic-table"><thead><tr><th>Rank</th><th>URL</th><th>Title link</th><th>Snippet</th></tr></thead><tbody data-v2-page-evidence-results></tbody></table></div>
        <label>Own page HTML source (local only)<textarea data-v2-page-evidence-html rows="5" maxlength="500000"></textarea></label>
        <label>Comparison URL (optional)<input type="url" data-v2-page-evidence-other-url></label>
        <label>Comparison page HTML (optional, competitor or localized variant)<textarea data-v2-page-evidence-other-html rows="5" maxlength="500000"></textarea></label>
        <button type="button" data-v2-page-evidence-inspect>Inspect pasted HTML · $0</button>
        <div><b>WordPress Evidence · 公开内容（只读）</b><p>显式读取当前网站公开 REST API（无密码、无 Cookie）；跨域受限时导入公开页面 JSON。只读取 pages/posts，不读取后台草稿或 WooCommerce 私有数据。</p><button type="button" data-v2-wp-evidence-read>Read public WordPress · $0 SEO API</button><label>Published REST records JSON (optional)<textarea data-v2-wp-evidence-json rows="4" maxlength="2000000"></textarea></label><button type="button" data-v2-wp-evidence-import>Analyze imported records</button><p data-v2-wp-evidence-status aria-live="polite"></p><pre data-v2-wp-evidence-report style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></div>
        <div><b>Google Technical Evidence · 官方技术诊断</b>
          <p>按当前页面单独查询。默认仅查看24小时缓存；点击 Run 才允许一次 Google 请求（索引检查另需 OAuth 刷新）。不是 DataForSEO 请求；可能消耗 Google 配额。无数据不等于失败。</p>
          <label>Diagnostic <select data-v2-tech-kind><option value="inspection">GSC URL Inspection</option><option value="pagespeed">PageSpeed · Lab</option><option value="crux">CrUX · Field</option></select></label>
          <label>Device <select data-v2-tech-device><option>MOBILE</option><option>DESKTOP</option></select></label>
          <button type="button" data-v2-tech-cache>Read cached evidence</button><button type="button" data-v2-tech-run>Run one Google diagnostic</button>
          <p data-v2-tech-status aria-live="polite"></p><pre data-v2-tech-report style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>
        </div>
        ${technicalCacheReportMarkup}
        <pre data-v2-page-evidence-report style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>
      </details>
      <details class="v2-organic-opportunity-note" data-v2-ga4-commercial>
        <summary>GA4 Commercial Evidence · 自然搜索商业表现</summary>
        <p>只读单站 GA4 媒体资源，分析 Organic Search 会话。配置真实询盘关键事件后才显示事件会话率；不归因到具体搜索词。未纳入综合评分。</p>
        <label>Report <select data-v2-ga4-view><option value="landing_page">Landing pages</option><option value="country">Countries</option></select></label>
        <label>Window <select data-v2-ga4-days><option value="28">28 days</option><option value="90">90 days</option></select></label>
        <label>Landing page path (optional, exact)<input data-v2-ga4-path placeholder="/product/" maxlength="1000"></label>
        <button type="button" data-v2-ga4-use-page>Use recommended page path</button>
        <button type="button" data-v2-ga4-cache>Read cached GA4</button>
        <button type="button" data-v2-ga4-run>Run one GA4 report</button>
        <p data-v2-ga4-status aria-live="polite"></p>
        <div class="v2-organic-table-shell"><table class="v2-organic-table"><thead><tr><th>Landing page / country</th><th>Sessions</th><th>Engaged sessions</th><th>Engagement rate</th><th>Key event session rate</th><th>Evidence</th></tr></thead><tbody data-v2-ga4-rows></tbody></table></div>
      </details>
      <div class="v2-organic-opportunity-metrics">
        <article><span>Pages Reviewed</span><b data-v2-opportunity-count="total">—</b></article>
        <article><span>Optimize</span><b data-v2-opportunity-count="optimize">—</b></article>
        <article><span>Recover / Reclaim</span><b data-v2-opportunity-count="recover">—</b></article>
        <article><span>Scale / Protect</span><b data-v2-opportunity-count="growth">—</b></article>
      </div>

      <div class="v2-workflow-stats" data-v2-workflow-stats>
        <article><span>Completed · 7d</span><b data-v2-workflow-stat="completed_7d">—</b><small>已标记 Done 的执行动作</small></article>
        <article><span>Started · 7d</span><b data-v2-workflow-stat="started_7d">—</b><small>进入 In Progress 的动作</small></article>
        <article><span>In Progress</span><b data-v2-workflow-stat="in_progress">—</b><small>当前正在处理</small></article>
        <article><span>Snoozed</span><b data-v2-workflow-stat="snoozed">—</b><small>当前暂停中的动作</small></article>
        <article><span>Completed · 30d</span><b data-v2-workflow-stat="completed_30d">—</b><small>近 30 天完成动作</small></article>
      </div>

      <div class="v2-organic-opportunity-note">
        <span data-v2-score-scope-formula>当前市场：DataForSEO 基础分，可追加合格国家级 GSC 证据；不混入全站 GSC。没有 GSC 时保持原基础分。</span>
      </div>

      <div class="v2-next-best-action" data-v2-next-best-action hidden>
        <div class="v2-next-best-action-copy">
          <span>#1 NEXT BEST ACTION</span>
          <b data-v2-next-best-action-label>—</b>
          <p data-v2-next-best-action-why>—</p>
        </div>
        <div class="v2-next-best-action-facts">
          <article><span>Priority</span><b data-v2-next-best-action-score>—</b></article>
          <article><span>Page</span><b data-v2-next-best-action-page>—</b></article>
          <article><span>Recommended Query</span><b data-v2-next-best-action-query>—</b></article>
          <article><span>Query Source</span><b data-v2-next-best-action-source>—</b></article>
        </div>
        <div class="v2-next-best-action-buttons">
          <button type="button" data-v2-next-best-evidence>Page &amp; SERP Evidence</button>
          <button type="button" data-v2-next-best-open-page>Open Page Keywords</button>
          <button type="button" data-v2-next-best-research>Research Recommended Query</button>
        </div>
        <div data-v2-next-best-provenance></div>
      </div>

      <section class="v2-action-queue" data-v2-action-queue>
        <div class="v2-action-queue-head">
          <div><span>TOP ACTION QUEUE</span><b>接下来优先处理的页面</b></div>
          <small><strong data-v2-action-queue-count>0</strong> shown / <strong data-v2-action-queue-candidates>0</strong> active candidates · <strong data-v2-action-queue-hidden>0</strong> hidden · Monitor 已排除</small>
        </div>
        <div class="v2-organic-table-shell">
          <table class="v2-organic-table v2-action-queue-table">
            <thead><tr><th>#</th><th>Workstream</th><th>Action</th><th>Page</th><th>Recommended Query</th><th>Priority</th><th>Confidence</th><th>Workflow</th><th>Why Now</th><th>Next</th></tr></thead>
            <tbody data-v2-action-queue-body><tr><td colspan="10" class="v2-organic-empty">Recalculate 后生成 Top 5 可执行任务。</td></tr></tbody>
          </table>
        </div>
      </section>

      <section class="v2-workflow-activity" data-v2-workflow-activity>
        <div class="v2-workflow-activity-head">
          <div><span>RECENT WORKFLOW ACTIVITY</span><b>最近的 SEO 执行记录</b></div>
          <small><strong data-v2-workflow-activity-count>0</strong> recent events · D1 only · $0</small>
        </div>
        <div class="v2-organic-table-shell">
          <table class="v2-organic-table v2-workflow-activity-table">
            <thead><tr><th>Time</th><th>Transition</th><th>Action</th><th>Page</th><th>Query</th><th>Note</th><th>Priority</th></tr></thead>
            <tbody data-v2-workflow-activity-body><tr><td colspan="7" class="v2-organic-empty">Workflow 状态或备注发生变化后会记录在这里。</td></tr></tbody>
          </table>
        </div>
      </section>

      <section class="v2-workflow-outcomes" data-v2-workflow-outcomes>
        <div class="v2-workflow-outcomes-head">
          <div><span>OUTCOME VALIDATION</span><b>完成后的 GSC 表现变化</b></div>
          <small><strong data-v2-workflow-outcome-ready>0</strong> ready / <strong data-v2-workflow-outcome-total>0</strong> completed actions · observational only</small>
        </div>
        <div class="v2-organic-table-shell">
          <table class="v2-organic-table v2-workflow-outcomes-table">
            <thead><tr><th>Completed</th><th>Observed Change</th><th>Coverage</th><th>Action</th><th>Page</th><th>Query</th><th>Clicks</th><th>Impressions</th><th>Position</th><th>Scope</th></tr></thead>
            <tbody data-v2-workflow-outcomes-body><tr><td colspan="10" class="v2-organic-empty">Done 动作有足够前后 GSC 数据后会在这里验证结果。</td></tr></tbody>
          </table>
        </div>
        <p class="v2-workflow-outcomes-note">Outcome 只表示完成前后观察到的 GSC 变化，不证明这些变化由该 SEO 动作造成。</p>
      </section>

      <details class="v2-organic-opportunity-note" data-v2-strict-validation><summary>Strict Outcome Audit · 7 / 28 / 90 days</summary><p>同站同 GSC property，开始前与完成后等长周期；缺失数据不计为零。历史任务评分未记录版本，分组仅供观察，不自动调权。</p><label>Window <select data-v2-validation-days><option value="7">7 days</option><option value="28" selected>28 days</option><option value="90">90 days</option></select></label><button type="button" data-v2-validation-read>Read historical audit · $0</button><button type="button" data-v2-validation-capture>Capture current score snapshot · $0</button><p data-v2-validation-status aria-live="polite"></p><pre data-v2-validation-summary style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><div class="v2-organic-table-shell"><table class="v2-organic-table"><thead><tr><th>Page / query</th><th>Action</th><th>Start score</th><th>Coverage</th><th>Clicks change</th><th>Evidence</th></tr></thead><tbody data-v2-validation-rows></tbody></table></div></details>
      <section class="v2-workflow-outcomes v2-ai-prompt-outcomes" data-v2-ai-prompt-outcomes>
        <div class="v2-workflow-outcomes-head">
          <div><span>AI OUTCOME VALIDATION · D1</span><b>完成后的 Prompt mention / citation 变化</b></div>
          <small><strong data-v2-ai-prompt-outcome-recovered>0</strong> recovered / <strong data-v2-ai-prompt-outcome-ready>0</strong> ready / <strong data-v2-ai-prompt-outcome-total>0</strong> completed · $0 read</small>
        </div>
        <div class="v2-organic-table-shell">
          <table class="v2-organic-table v2-workflow-outcomes-table v2-ai-prompt-outcomes-table">
            <thead><tr><th>Completed</th><th>Observed Change</th><th>Tracker</th><th>Platform / Model</th><th>Prompt</th><th>Baseline</th><th>Next Observation</th><th>Citations</th><th>Cost</th></tr></thead>
            <tbody data-v2-ai-prompt-outcomes-body><tr><td colspan="9" class="v2-organic-empty">Done 的 Prompt Recovery 会等待下一次真实 Prompt Test observation，再验证 mention / citation 是否恢复。</td></tr></tbody>
          </table>
        </div>
        <p class="v2-workflow-outcomes-note">AI Outcome 只比较 workflow 完成前后的 Saved Prompt observations；模型回答变化不证明由该 SEO 动作造成。</p>
      </section>

      <div class="v2-organic-table-shell">
        <table class="v2-organic-table v2-organic-opportunity-table">
          <thead><tr><th>Priority</th><th>Page</th><th>Action</th><th>Traffic</th><th>Quick Wins</th><th>Down / Lost</th><th>Commercial QW</th><th>GSC Reality</th><th>Score Breakdown</th><th>Confidence</th><th>Workflow</th><th>Next</th></tr></thead>
          <tbody data-v2-organic-opportunities-body><tr><td colspan="12" class="v2-organic-empty">点击 Recalculate，从现有缓存和 D1 证据生成机会。</td></tr></tbody>
        </table>
      </div>
      <div class="v2-organic-summary" data-v2-organic-opportunities-meta>Cache-only decision layer · $0</div>
    </div>
  `;
}

export function summarizeOpportunityCounts(data = {}) {
  const counts = data?.summary?.action_counts ?? {};
  return {
    total: data?.summary?.total_pages ?? 0,
    optimize: (counts.optimize ?? 0) + (counts.ctr_opportunity ?? 0),
    recover: (counts.recover ?? 0) + (counts.reclaim ?? 0),
    growth: (counts.scale ?? 0) + (counts.protect ?? 0),
  };
}

export function formatOpportunityCacheEvidence(evidence, scope) {
  if (!evidence) return scope === "global_gsc" ? "全站 GSC 模式不使用此来源" : "缺少缓存";
  return [
    Number.isFinite(evidence.sample_rows) ? `缓存 ${evidence.sample_rows} 行` : "已读取缓存",
    scope === "global_gsc" ? "全站 GSC 模式不使用此来源"
      : Number.isFinite(evidence.input_rows) ? `评估输入 ${evidence.input_rows} 行` : null,
    Number.isFinite(evidence.provider_total) ? `提供商总数 ${evidence.provider_total}` : "提供商总数未知",
    Number.isFinite(evidence.depth) ? `采集深度 ${evidence.depth}` : null,
    evidence.cached_at ? `缓存时间 ${evidence.cached_at}` : "缓存时间未知",
  ].filter(Boolean).join(" · ");
}

const QUERY_SOURCE_LABELS = new Map([
  ["dataforseo_cache", "DataForSEO 缓存"],
  ["gsc_query_page", "GSC Query+Page"],
  ["dataforseo_ai_history", "AI History · D1"],
  ["ai_prompt_tracker_d1", "Prompt Tracker · D1"],
  ["gsc_generative_ai_d1", "GSC Generative · D1"],
]);

export function opportunityEvidenceLines(item, data) {
  const lines = [];
  const inputs = item.scoring_inputs ?? (item.url ? item.evidence : null) ?? {};
  const scope = data?.analysis_scope?.dataforseo;
  for (const [key, label] of [["organic_keywords", "Organic Keywords"], ["top_pages", "Top Pages"]]) {
    if (inputs[key] !== true || data?.recommendation_scope === "global_gsc") continue;
    const cachedAt = data?.sources?.[key]?.cached_at;
    const market = scope?.location_code && scope?.language_code
      ? `市场 ${scope.location_code} / ${scope.language_code}` : "市场未知";
    lines.push(`DataForSEO ${label} · ${market} · ${cachedAt ? "缓存 " + cachedAt : "缓存时间未知"}`);
  }
  const gsc = data?.scoring_evidence?.gsc;
  if (gsc && (data?.recommendation_scope !== "market" || gsc.scope === "country_exact_keyword_page")) {
    for (const [key, label, window] of [
      ["gsc_page_aggregate", "GSC 页面汇总", gsc.page_window],
      ["gsc_query_page", "GSC Query+Page", gsc.query_page_window],
    ]) {
      if (inputs[key] !== true) continue;
      const geography = gsc.country ? "国家 " + gsc.country : gsc.scope === "property_global" ? "全站" : "地域未知";
      const range = window?.start && window?.end ? window.start + " → " + window.end : "日期范围未知";
      lines.push(`${label} · ${geography} · ${range} · 搜索语言未知`);
    }
  }
  const focus = item.next_best_action ?? item;
  if (focus.query) {
    const evidence = focus.evidence ?? {};
    const facts = [
      finite(evidence.position) !== null ? "排名 " + num(evidence.position) : null,
      focus.query_source === "gsc_query_page" && finite(evidence.impressions) !== null ? "曝光 " + num(evidence.impressions) : null,
      focus.query_source === "gsc_query_page" && finite(evidence.clicks) !== null ? "点击 " + num(evidence.clicks) : null,
      focus.query_source === "dataforseo_cache" && finite(evidence.search_volume) !== null ? "月均搜索量 " + num(evidence.search_volume) : null,
    ].filter(Boolean);
    lines.push([focus.query, QUERY_SOURCE_LABELS.get(focus.query_source) ?? "查询来源未知", ...facts].join(" · "));
  }
  if (item.confidence_reason) lines.push(item.confidence_reason);
  return lines;
}

function opportunityEvidenceDetails(item, data) {
  const lines = opportunityEvidenceLines(item, data);
  if (!lines.length) return null;
  const details = document.createElement("details");
  details.className = "v2-opportunity-evidence-details";
  const summary = document.createElement("summary");
  summary.textContent = "查看依据";
  const list = document.createElement("ul");
  for (const line of lines) {
    const entry = document.createElement("li");
    entry.textContent = line;
    list.append(entry);
  }
  details.append(summary, list);
  return details;
}

export function mountOrganicOpportunityTab({
  section,
  target,
  context,
  fetchImpl,
  signal,
  activateTab,
  setStatus,
} = {}) {
  if (!section) return () => {};
  const run = section.querySelector("[data-v2-organic-opportunities-run]");
  const body = section.querySelector("[data-v2-organic-opportunities-body]");
  const meta = section.querySelector("[data-v2-organic-opportunities-meta]");
  const opportunityTab = section.querySelector('[data-v2-organic-tab="opportunities"]');
  const nextBestCard = section.querySelector("[data-v2-next-best-action]");
  const nextBestActionLabel = section.querySelector("[data-v2-next-best-action-label]");
  const nextBestWhy = section.querySelector("[data-v2-next-best-action-why]");
  const nextBestScore = section.querySelector("[data-v2-next-best-action-score]");
  const nextBestPage = section.querySelector("[data-v2-next-best-action-page]");
  const nextBestQuery = section.querySelector("[data-v2-next-best-action-query]");
  const nextBestSource = section.querySelector("[data-v2-next-best-action-source]");
  const nextBestProvenance = section.querySelector("[data-v2-next-best-provenance]");
  const nextBestOpenPage = section.querySelector("[data-v2-next-best-open-page]");
  const nextBestResearch = section.querySelector("[data-v2-next-best-research]");
  const actionQueueBody = section.querySelector("[data-v2-action-queue-body]");
  const actionQueueCount = section.querySelector("[data-v2-action-queue-count]");
  const actionQueueCandidates = section.querySelector("[data-v2-action-queue-candidates]");
  const actionQueueHidden = section.querySelector("[data-v2-action-queue-hidden]");
  const workflowActivityBody = section.querySelector("[data-v2-workflow-activity-body]");
  const workflowActivityCount = section.querySelector("[data-v2-workflow-activity-count]");
  const workflowOutcomesBody = section.querySelector("[data-v2-workflow-outcomes-body]");
  const workflowOutcomeReady = section.querySelector("[data-v2-workflow-outcome-ready]");
  const workflowOutcomeTotal = section.querySelector("[data-v2-workflow-outcome-total]");
  const aiPromptOutcomesBody = section.querySelector("[data-v2-ai-prompt-outcomes-body]");
  const aiPromptOutcomeRecovered = section.querySelector("[data-v2-ai-prompt-outcome-recovered]");
  const aiPromptOutcomeReady = section.querySelector("[data-v2-ai-prompt-outcome-ready]");
  const aiPromptOutcomeTotal = section.querySelector("[data-v2-ai-prompt-outcome-total]");
  const sourceCards = {
    organic_keywords: section.querySelector('[data-v2-opportunity-source="organic_keywords"]'),
    top_pages: section.querySelector('[data-v2-opportunity-source="top_pages"]'),
    gsc_pages: section.querySelector('[data-v2-opportunity-source="gsc_pages"]'),
    ai_visibility: section.querySelector('[data-v2-opportunity-source="ai_visibility"]'),
    ai_prompt_tracker: section.querySelector('[data-v2-opportunity-source="ai_prompt_tracker"]'),
    gsc_generative_ai: section.querySelector('[data-v2-opportunity-source="gsc_generative_ai"]'),
  };
  let loadedForKey = null;
  let observedScopeKey;
  let scopeGeneration = 0;
  let requestPending = false;
  const relevanceFields = ["product_terms","buyer_terms","exclude_terms"];
  const relevanceStatus = section.querySelector("[data-v2-relevance-status]");
  const relevanceSave = section.querySelector("[data-v2-relevance-save]");
  const relevanceInputs = Object.fromEntries(relevanceFields.map(key=>[key,section.querySelector('[data-v2-relevance="'+key+'"]')]));
  let relevanceDomain = "",relevanceRevision=null,relevanceDirty=false,relevanceSaving=false;
  const relevanceKey = domain => "seo-tool:relevance:v1:"+domain;
  const readRelevance = domain => {
    try {
      const stored = JSON.parse(globalThis.localStorage.getItem(relevanceKey(domain))||"{}");
      return Object.fromEntries(relevanceFields.map(key=>[key,Array.isArray(stored[key])?stored[key]:[]]));
    } catch { return Object.fromEntries(relevanceFields.map(key=>[key,[]])); }
  };
  const syncRelevanceInputs = domain => {
    if (relevanceDomain===domain) return;
    relevanceDomain=domain;relevanceRevision=null;relevanceDirty=false;
    const profile=readRelevance(domain);
    for (const key of relevanceFields) if(relevanceInputs[key]) relevanceInputs[key].value=profile[key].join("\n");
    if(relevanceStatus) relevanceStatus.textContent=domain?"Editing: "+domain:"Select a website";
  };

  const marketCountry=section.querySelector("[data-v2-gsc-market-country]");
  const marketDevice=section.querySelector("[data-v2-gsc-market-device]");
  const gscMarketScope=()=>{const country=(marketCountry?.value??"").trim().toUpperCase(),device=marketDevice?.value??"";return country||device?{country,device}:null;};
  const evidencePanel=section.querySelector("[data-v2-page-evidence]");
  const evidenceUrl=section.querySelector("[data-v2-page-evidence-url]");
  const evidenceKeyword=section.querySelector("[data-v2-page-evidence-keyword]");
  const evidenceStatus=section.querySelector("[data-v2-page-evidence-status]");
  const evidenceRows=section.querySelector("[data-v2-page-evidence-results]");
  const evidenceHtml=section.querySelector("[data-v2-page-evidence-html]");
  const evidenceOtherUrl=section.querySelector("[data-v2-page-evidence-other-url]");
  const evidenceOtherHtml=section.querySelector("[data-v2-page-evidence-other-html]");
  const evidenceReport=section.querySelector("[data-v2-page-evidence-report]");
  const wpJson=section.querySelector("[data-v2-wp-evidence-json]"),wpStatus=section.querySelector("[data-v2-wp-evidence-status]"),wpReport=section.querySelector("[data-v2-wp-evidence-report]");
  const clearTechBatch = mountTechnicalCacheReport({
    section, fetchImpl, signal,
    getTarget: () => {
      const site = hostname(context?.get?.()?.domain);
      return site && hostname(target.value) === site ? site : null;
    },
  });
  const techKind=section.querySelector("[data-v2-tech-kind]"),techDevice=section.querySelector("[data-v2-tech-device]"),techStatus=section.querySelector("[data-v2-tech-status]"),techReport=section.querySelector("[data-v2-tech-report]");
  const ga4View=section.querySelector("[data-v2-ga4-view]"),ga4Days=section.querySelector("[data-v2-ga4-days]"),ga4Path=section.querySelector("[data-v2-ga4-path]"),ga4Status=section.querySelector("[data-v2-ga4-status]"),ga4Rows=section.querySelector("[data-v2-ga4-rows]");
  const valDays=section.querySelector("[data-v2-validation-days]"),valStatus=section.querySelector("[data-v2-validation-status]"),valSummary=section.querySelector("[data-v2-validation-summary]"),valRows=section.querySelector("[data-v2-validation-rows]");
  let valRequest=0;
  const clearVal=()=>{valRequest++;if(valStatus)valStatus.textContent="";if(valSummary)valSummary.textContent="";valRows?.replaceChildren();};
  let ga4Request=0;
  const clearGa4=()=>{ga4Request++;if(ga4Status)ga4Status.textContent="";ga4Rows?.replaceChildren();};
  let evidenceRequest=0;
  const clearEvidence=()=>{evidenceRequest++;if(evidenceStatus)evidenceStatus.textContent="";evidenceRows?.replaceChildren();if(evidenceReport)evidenceReport.textContent="";if(wpStatus)wpStatus.textContent="";if(wpReport)wpReport.textContent="";if(techStatus)techStatus.textContent="";if(techReport)techReport.textContent="";};
  const recommendationSelect=section.querySelector("[data-v2-recommendation-scope]");
  const recommendationScope=()=>recommendationSelect?.value==="global_gsc"?"global_gsc":"market";
  const scopeKey = () => {
    const market = context?.get?.();
    return JSON.stringify([hostname(target.value), market?.domain, market?.location_code, market?.language_code, recommendationScope(), gscMarketScope()]);
  };

  const renderSources = (data) => {
    for (const source of ["organic_keywords","top_pages","gsc_pages","ai_visibility","ai_prompt_tracker","gsc_generative_ai"]) {
      const card = sourceCards[source];
      const status = card?.querySelector("b");
      const evidence = data?.sources?.[source];
      if (!card || !status) continue;
      card.dataset.available = evidence?.available ? "true" : "false";
      card.dataset.optional = ["ai_visibility","ai_prompt_tracker","gsc_generative_ai"].includes(source)?"true":"false";
      if (!data) {
        status.textContent = "待加载";
        continue;
      }
      if (source === "gsc_pages") {
        status.textContent = evidence?.available
          ? ((evidence.coverage?.current_days??0)<28?"Partial · ":"Ready · ") + (evidence.latest_date ?? "stored") + " · " + (evidence.coverage?.current_days ?? 0) + "/" + (evidence.coverage?.requested_days ?? 28) + " days"
          : "Optional · no D1 data";
      } else if (source === "ai_visibility") {
        status.textContent = evidence?.available
          ? "Ready · D1 · " + ((evidence.platforms ?? []).join(" + ") || "stored")
          : "Optional · no D1 history";
      } else if (source === "ai_prompt_tracker") {
        status.textContent = evidence?.available
          ? "Ready · D1 · " + (evidence.observed_prompts ?? 0) + "/" + (evidence.tracked_prompts ?? 0) + " observed"
          : "Optional · no Prompt observations";
      } else if (source === "gsc_generative_ai") {
        status.textContent = evidence?.available
          ? "Ready · D1 · " + (evidence.appearance ?? "selected") + " · property-global"
          : "Optional · no selected/synced first-party data";
      } else {
        status.textContent = formatOpportunityCacheEvidence(evidence, data?.recommendation_scope);
      }
    }
  };

  const renderCounts = (data) => {
    const counts = summarizeOpportunityCounts(data);
    Object.entries(counts).forEach(([key,value]) => {
      const node = section.querySelector('[data-v2-opportunity-count="' + key + '"]');
      if (node) node.textContent = data ? num(value) : "—";
    });
  };

  const renderWorkflowStats = (data) => {
    const stats=data?.workflow_stats;
    const values={
      completed_7d:stats?.last_7_days?.completed,
      started_7d:stats?.last_7_days?.started,
      in_progress:stats?.current?.in_progress,
      snoozed:stats?.current?.snoozed,
      completed_30d:stats?.last_30_days?.completed,
    };
    for(const [key,value] of Object.entries(values)){
      const node=section.querySelector('[data-v2-workflow-stat="'+key+'"]');
      if(node)node.textContent=value===null||value===undefined?"—":num(value);
    }
  };

  const renderNextBestAction = (data) => {
    const next = data?.next_best_action;
    nextBestProvenance.replaceChildren();
    if (!next?.page) {
      nextBestCard.hidden = true;
      nextBestOpenPage.dataset.v2OpportunityPage = "";
      nextBestOpenPage.hidden = false;
      nextBestResearch.dataset.v2OpportunityKeyword = "";
      nextBestResearch.dataset.v2OpportunityAiVisibility = "";
      nextBestResearch.textContent = "Research Recommended Query";
      return;
    }
    nextBestCard.hidden = false;
    const provenance = opportunityEvidenceDetails(next, data);
    if (provenance) nextBestProvenance.append(provenance);
    nextBestActionLabel.textContent = next.action_label || next.action || "Review";
    nextBestActionLabel.dataset.action = next.action || "monitor";
    nextBestWhy.textContent = next.why_now || "Top-ranked transparent opportunity from current local evidence.";
    nextBestScore.textContent = num(next.priority_score);
    nextBestPage.textContent = next.page;
    nextBestPage.title = next.page;
    nextBestQuery.textContent = next.query || "No single query selected";
    nextBestQuery.title = next.query || "";
    const aiWorkspace = ["dataforseo_ai_history", "ai_prompt_tracker_d1", "gsc_generative_ai_d1"].includes(next.query_source);
    nextBestSource.textContent = next.query_source === "gsc_query_page"
      ? "GSC Query+Page"
      : next.query_source === "dataforseo_cache"
        ? "DataForSEO cache"
        : next.query_source === "dataforseo_ai_history"
          ? "AI History · D1"
          : next.query_source === "ai_prompt_tracker_d1"
            ? "Prompt Tracker · D1"
            : next.query_source === "gsc_generative_ai_d1"
              ? "GSC Generative · D1"
              : "Page-level evidence";
    nextBestOpenPage.dataset.v2OpportunityPage = next.page;
    nextBestOpenPage.hidden = aiWorkspace;
    nextBestResearch.dataset.v2OpportunityKeyword = aiWorkspace ? "" : next.query || "";
    nextBestResearch.dataset.v2OpportunityAiVisibility = aiWorkspace ? "true" : "";
    nextBestResearch.textContent = aiWorkspace ? "Open AI Visibility" : "Research Recommended Query";
    nextBestResearch.disabled = aiWorkspace ? false : !next.query;
  };

  const workflowBadge = (item) => {
    const badge=document.createElement("span");
    const status=item?.workflow?.status||"new";
    badge.className="v2-workflow-status";
    badge.dataset.status=status;
    badge.textContent=status==="in_progress"?"In Progress":status==="done"?"Done":status==="snoozed"?"Snoozed":"New";
    if(item?.workflow?.snooze_until)badge.title="Snoozed until "+item.workflow.snooze_until;
    return badge;
  };

  const workflowControls = (item) => {
    const wrap=document.createElement("div");
    wrap.className="v2-workflow-controls";
    const status=item?.workflow?.status||"new";
    const add=(label,nextStatus)=>{
      const button=document.createElement("button");
      button.type="button";
      button.textContent=label;
      button.dataset.v2WorkflowStatus=nextStatus;
      button.dataset.v2WorkflowPage=item.page||item.url||"";
      button.dataset.v2WorkflowAction=typeof item.action==="string"?item.action:(item.action?.code||item.next_best_action?.action||"");
      button.dataset.v2WorkflowQuery=item.query||item.next_best_action?.query||"";
      button.dataset.v2WorkflowScore=String(item.priority_score??item.next_best_action?.priority_score??"");
      button.dataset.v2WorkflowTrackerId=String(item?.evidence?.tracker_id??item?.next_best_action?.evidence?.tracker_id??"");
      wrap.append(button);
    };
    if(status==="new"){
      add("Start","in_progress");
      add("Done","done");
      add("Snooze 7d","snoozed");
    }else if(status==="in_progress"){
      add("Done","done");
      add("Snooze 7d","snoozed");
      add("Reset","new");
    }else{
      add("Reopen","new");
    }

    const noteButton=document.createElement("button");
    noteButton.type="button";
    noteButton.textContent=item?.workflow?.note?"Edit Note":"Add Note";
    noteButton.dataset.v2WorkflowNoteEdit="true";
    wrap.append(noteButton);

    const editor=document.createElement("div");
    editor.className="v2-workflow-note-editor";
    editor.hidden=true;
    const input=document.createElement("textarea");
    input.maxLength=2000;
    input.rows=2;
    input.value=item?.workflow?.note||"";
    input.placeholder="记录已做的修改、待验证事项或后续计划…";
    input.dataset.v2WorkflowNoteInput="true";
    const actions=document.createElement("div");
    actions.className="v2-workflow-note-actions";
    const save=document.createElement("button");
    save.type="button";
    save.textContent="Save Note";
    save.dataset.v2WorkflowNoteSave="true";
    save.dataset.v2WorkflowStatus=status;
    save.dataset.v2WorkflowPage=item.page||item.url||"";
    save.dataset.v2WorkflowAction=typeof item.action==="string"?item.action:(item.action?.code||item.next_best_action?.action||"");
    save.dataset.v2WorkflowQuery=item.query||item.next_best_action?.query||"";
    save.dataset.v2WorkflowScore=String(item.priority_score??item.next_best_action?.priority_score??"");
    save.dataset.v2WorkflowTrackerId=String(item?.evidence?.tracker_id??item?.next_best_action?.evidence?.tracker_id??"");
    save.dataset.v2WorkflowSnoozeUntil=item?.workflow?.snooze_until||"";
    const cancel=document.createElement("button");
    cancel.type="button";
    cancel.textContent="Cancel";
    cancel.dataset.v2WorkflowNoteCancel="true";
    actions.append(save,cancel);
    editor.append(input,actions);
    wrap.append(editor);
    return wrap;
  };

  const renderActionQueue = (data) => {
    const queue = Array.isArray(data?.action_queue) ? data.action_queue : [];
    actionQueueCount.textContent = String(queue.length);
    actionQueueCandidates.textContent = String(data?.workflow_summary?.active_candidates ?? queue.length);
    actionQueueHidden.textContent = String(data?.workflow_summary?.suppressed ?? 0);
    actionQueueBody.replaceChildren();
    if (!queue.length) {
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=10;cell.className="v2-organic-empty";
      cell.textContent=data?.ready
        ? "当前没有需要立即执行的页面；Monitor-only 页面不会进入 Action Queue。"
        : "证据不足，先加载 Organic Keywords / Top Pages 或同步 GSC。";
      row.append(cell);actionQueueBody.append(row);return;
    }

    queue.forEach((item)=>{
      const row=document.createElement("tr");
      const rank=document.createElement("td");rank.textContent=String(item.rank??"—");
      const workstream=document.createElement("td");workstream.className="v2-action-queue-workstream";workstream.dataset.workstream=item.workstream||"monitor";workstream.textContent=item.workstream||"monitor";
      const actionCell=document.createElement("td"),action=document.createElement("span");
      action.className="v2-organic-action";action.dataset.action=item.action||"monitor";action.textContent=item.action_label||item.action||"Review";actionCell.append(action);
      const page=document.createElement("td"),link=document.createElement("a");
      link.href=item.page;link.target="_blank";link.rel="noopener noreferrer";link.className="v2-organic-url v2-opportunity-page";link.textContent=item.page;link.title=item.page;page.append(link);
      const query=document.createElement("td");query.className="v2-action-queue-query";query.textContent=item.query||"—";
      if(item.query_source)query.title=item.query_source==="gsc_query_page"
        ?"GSC Query+Page"
        :item.query_source==="dataforseo_ai_history"
          ?"AI History · D1"
          :item.query_source==="ai_prompt_tracker_d1"
            ?"Prompt Tracker · D1"
            :item.query_source==="gsc_generative_ai_d1"
              ?"GSC Generative · D1"
              :"DataForSEO cache";
      const score=document.createElement("td");score.textContent=num(item.priority_score);
      const confidence=document.createElement("td");confidence.textContent=item.confidence||"—";
      confidence.title=item.confidence_reason||"Evidence coverage, not probability";
      const provenance=opportunityEvidenceDetails(item,data);
      if(provenance)confidence.append(provenance);
      const workflow=document.createElement("td");workflow.className="v2-workflow-cell";workflow.append(workflowBadge(item),workflowControls(item));
      const why=document.createElement("td");why.className="v2-action-queue-why";why.textContent=item.why_now||"—";why.title=item.why_now||"";
      const next=document.createElement("td"),actions=document.createElement("div");actions.className="v2-organic-competitor-actions";
      if(item.action==="review_cannibalization"){
        const overlap=document.createElement("button");
        overlap.type="button";
        overlap.dataset.v2OpportunityGscOverlap=item.query||"";
        overlap.textContent="Open GSC Overlap";
        actions.append(overlap);
      }else if(["ai_visibility_recovery","ai_prompt_recovery","gsc_generative_recovery"].includes(item.action)||["dataforseo_ai_history","ai_prompt_tracker_d1","gsc_generative_ai_d1"].includes(item.query_source)){
        const ai=document.createElement("button");
        ai.type="button";
        ai.dataset.v2OpportunityAiVisibility="true";
        ai.textContent="Open AI Visibility";
        actions.append(ai);
      }else{
        const pageButton=document.createElement("button");pageButton.type="button";pageButton.dataset.v2OpportunityPage=item.page;pageButton.textContent="Page";
        actions.append(pageButton);
      }
      if(item.query&&!["dataforseo_ai_history","ai_prompt_tracker_d1","gsc_generative_ai_d1"].includes(item.query_source)){
        const research=document.createElement("button");research.type="button";research.dataset.v2OpportunityKeyword=item.query;research.textContent="Research";actions.append(research);
      }
      next.append(actions);
      row.append(rank,workstream,actionCell,page,query,score,confidence,workflow,why,next);
      actionQueueBody.append(row);
    });
  };

  const renderWorkflowActivity = (data) => {
    const events=Array.isArray(data?.workflow_activity)?data.workflow_activity:[];
    workflowActivityCount.textContent=String(events.length);
    workflowActivityBody.replaceChildren();
    if(!events.length){
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=7;cell.className="v2-organic-empty";
      cell.textContent="还没有 Workflow Activity。点击 Start / Done / Snooze 后会自动记录。";
      row.append(cell);workflowActivityBody.append(row);return;
    }
    events.slice(0,10).forEach((event)=>{
      const row=document.createElement("tr");
      const time=document.createElement("td");
      const parsed=new Date(event.created_at);
      time.textContent=Number.isNaN(parsed.getTime())?(event.created_at||"—"):parsed.toLocaleString();
      time.title=event.created_at||"";
      const transition=document.createElement("td"),badge=document.createElement("span");
      badge.className="v2-workflow-transition";
      badge.dataset.toStatus=event.to_status||"new";
      const from=event.from_status?event.from_status.replace("_"," "):"created";
      const to=(event.to_status||"new").replace("_"," ");
      badge.textContent=event.from_status&&event.from_status===event.to_status?"note updated":from+" → "+to;transition.append(badge);
      const action=document.createElement("td");action.textContent=(event.action_code||"—").replaceAll("_"," ");
      const page=document.createElement("td"),link=document.createElement("a");
      link.href=event.page_url||"#";link.target="_blank";link.rel="noopener noreferrer";link.className="v2-organic-url";link.textContent=event.page_url||"—";page.append(link);
      const query=document.createElement("td");query.className="v2-workflow-activity-query";query.textContent=event.query||"—";query.title=event.query||"";
      const note=document.createElement("td");note.className="v2-workflow-activity-note";note.textContent=event.note||"—";note.title=event.note||"";
      const score=document.createElement("td");score.textContent=num(event.priority_score);
      row.append(time,transition,action,page,query,note,score);workflowActivityBody.append(row);
    });
  };

  const renderWorkflowOutcomes = (data) => {
    const outcomes=Array.isArray(data?.workflow_outcomes)?data.workflow_outcomes:[];
    workflowOutcomeTotal.textContent=String(outcomes.length);
    workflowOutcomeReady.textContent=String(outcomes.filter((item)=>item.status==="ready").length);
    workflowOutcomesBody.replaceChildren();

    if(!outcomes.length){
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=10;cell.className="v2-organic-empty";
      cell.textContent="还没有可验证的 Done 动作。完成任务并持续同步 GSC 后，这里会自动出现前后对比。";
      row.append(cell);workflowOutcomesBody.append(row);return;
    }

    const percent=(value)=>finite(value)===null?"—":(value>0?"+":"")+num(value)+"%";
    const positionChange=(value)=>finite(value)===null?"—":(value>0?"+":"")+num(value)+" positions";
    const metric=(before,after,change,suffix="")=>{
      const left=finite(before)===null?"—":num(before)+suffix;
      const right=finite(after)===null?"—":num(after)+suffix;
      return left+" → "+right+" · "+change;
    };

    outcomes.forEach((item)=>{
      const row=document.createElement("tr");
      const completed=document.createElement("td");
      const completedDate=new Date(item.completed_at);
      completed.textContent=Number.isNaN(completedDate.getTime())?(item.completed_at||"—"):completedDate.toLocaleDateString();
      completed.title=item.completed_at||"";

      const observed=document.createElement("td"),badge=document.createElement("span");
      badge.className="v2-outcome-badge";
      badge.dataset.outcome=item.status==="ready"?(item.observed?.code||"stable"):item.status;
      if(item.status==="ready"){
        badge.textContent=item.observed?.label||"Ready";
      }else if(item.status==="waiting_for_post_data"){
        badge.textContent="Waiting for post data";
      }else if(item.status==="collecting_post_data"){
        badge.textContent="Collecting post data";
      }else{
        badge.textContent="Need baseline";
      }
      observed.append(badge);

      const coverage=document.createElement("td");
      coverage.textContent=(item.coverage?.before_days??0)+"/"+(item.coverage?.target_days??7)+" before · "+(item.coverage?.after_days??0)+"/"+(item.coverage?.target_days??7)+" after";

      const action=document.createElement("td");action.textContent=(item.action_code||"—").replaceAll("_"," ");
      const page=document.createElement("td"),link=document.createElement("a");
      link.href=item.page_url||"#";link.target="_blank";link.rel="noopener noreferrer";link.className="v2-organic-url";link.textContent=item.page_url||"—";page.append(link);
      const query=document.createElement("td");query.className="v2-outcome-query";query.textContent=item.query||"—";query.title=item.query||"";

      const clicks=document.createElement("td");
      clicks.textContent=metric(item.before?.clicks,item.after?.clicks,percent(item.change?.clicks_percent));
      const impressions=document.createElement("td");
      impressions.textContent=metric(item.before?.impressions,item.after?.impressions,percent(item.change?.impressions_percent));
      const position=document.createElement("td");
      position.textContent=metric(item.before?.position,item.after?.position,positionChange(item.change?.position_improvement));
      const scope=document.createElement("td");scope.textContent=item.scope==="page_fallback"?"Page fallback":item.scope==="query_page"?"Query+Page":"Page";
      scope.title=item.scope==="page_fallback"?"Query+Page history was unavailable, so this comparison uses page-level GSC data.":"";

      row.append(completed,observed,coverage,action,page,query,clicks,impressions,position,scope);
      workflowOutcomesBody.append(row);
    });
  };

  const renderAiPromptOutcomes = (data) => {
    const outcomes=Array.isArray(data?.ai_prompt_workflow_outcomes)?data.ai_prompt_workflow_outcomes:[];
    const summary=data?.ai_prompt_workflow_outcome_summary??{};
    aiPromptOutcomeRecovered.textContent=String(summary.recovered??outcomes.filter((item)=>["citation_recovered","mention_recovered"].includes(item?.observed?.code)).length);
    aiPromptOutcomeReady.textContent=String(summary.ready??outcomes.filter((item)=>item.status==="ready").length);
    aiPromptOutcomeTotal.textContent=String(summary.total??outcomes.length);
    aiPromptOutcomesBody.replaceChildren();

    if(!outcomes.length){
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=9;cell.className="v2-organic-empty";
      cell.textContent="还没有完成并绑定 Saved Prompt 的 AI Recovery workflow。";
      row.append(cell);aiPromptOutcomesBody.append(row);return;
    }

    const signal=(observation)=>{
      if(!observation)return "—";
      return "Mention "+(observation.target_domain_mentioned===true?"Yes":observation.target_domain_mentioned===false?"No":"—")+
        " · Citation "+(observation.target_domain_cited===true?"Yes":observation.target_domain_cited===false?"No":"—");
    };

    outcomes.forEach((item)=>{
      const row=document.createElement("tr");

      const completed=document.createElement("td");
      const completedDate=new Date(item.completed_at);
      completed.textContent=Number.isNaN(completedDate.getTime())?(item.completed_at||"—"):completedDate.toLocaleDateString();
      completed.title=item.completed_at||"";

      const observed=document.createElement("td"),badge=document.createElement("span");
      badge.className="v2-outcome-badge";
      badge.dataset.outcome=item?.observed?.code||item.status||"waiting";
      badge.textContent=item?.observed?.label||"Waiting";
      observed.append(badge);

      const tracker=document.createElement("td");
      tracker.textContent=(item.tracker_name||"Prompt")+" · #"+(item.tracker_id||"—");

      const platform=document.createElement("td");
      platform.textContent=[item.platform,item.model_name].filter(Boolean).join(" · ")||"—";

      const prompt=document.createElement("td");
      prompt.className="v2-ai-prompt-outcome-prompt";
      prompt.textContent=item.prompt||"—";
      prompt.title=item.prompt||"";

      const baseline=document.createElement("td");
      baseline.textContent=signal(item.baseline);
      baseline.title=item.baseline?.observed_at||"";

      const after=document.createElement("td");
      after.textContent=signal(item.after);
      after.title=item.after?.observed_at||"";

      const citations=document.createElement("td");
      citations.textContent=(item.baseline?.citation_count??0)+" → "+(item.after?.citation_count??"—");

      const cost=document.createElement("td");
      cost.textContent=item.after?.actual_cost_usd==null?"—":"$"+Number(item.after.actual_cost_usd).toFixed(6).replace(/0+$/,"").replace(/\.$/,"");

      row.append(completed,observed,tracker,platform,prompt,baseline,after,citations,cost);
      aiPromptOutcomesBody.append(row);
    });
  };

  const renderRows = (data) => {
    const rows = Array.isArray(data?.opportunities) ? data.opportunities : [];
    body.replaceChildren();
    if (!rows.length) {
      const row=document.createElement("tr"),cell=document.createElement("td");
      cell.colSpan=12;cell.className="v2-organic-empty";
      const globalScope = data?.recommendation_scope === "global_gsc";
      cell.textContent = !data ? "请加载当前范围的推荐。" : !data.ready && globalScope
        ? "全站 GSC 暂无可用证据。请检查 GSC 数据及日期覆盖。"
        : !data?.ready && data?.missing_sources?.length
          ? "证据不足：请检查上方标记为缺少缓存的报表。"
          : !data?.ready ? "已有缓存未提供可评估的记录，请查看来源行数和待核查线索。"
            : "当前证据没有生成可展示的页面机会。";
      row.append(cell);body.append(row);return;
    }
    rows.slice(0,100).forEach((item)=>{
      const row=document.createElement("tr");
      const priority=document.createElement("td"), score=document.createElement("b");
      score.className="v2-opportunity-score";score.textContent=num(item.priority_score);priority.append(score);

      const page=document.createElement("td"),link=document.createElement("a");
      link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";link.className="v2-organic-url v2-opportunity-page";link.textContent=item.relative_url||item.url;page.append(link);

      const actionCell=document.createElement("td"),action=document.createElement("span");
      action.className="v2-organic-action";action.dataset.action=item.action?.code||"monitor";action.textContent=item.action?.label||"Monitor";action.title=item.action?.reason||"";actionCell.append(action);

      const traffic=document.createElement("td");traffic.textContent=num(item.metrics?.organic_traffic);
      const quickWins=document.createElement("td");
      const dfsQuickWins=item.metrics?.quick_win_keywords??0;
      const gscQuickWins=item.metrics?.gsc_query_opportunities??0;
      quickWins.textContent="DFS "+num(dfsQuickWins)+" · GSC "+num(gscQuickWins);
      const quickWinDetails=[];
      if(item.quick_win_keywords?.length){
        quickWinDetails.push(...item.quick_win_keywords.slice(0,4).map((kw)=>"DFS · "+kw.keyword+" (#"+kw.position+", vol "+(kw.search_volume??"—")+")"));
      }
      if(item.gsc_query_opportunities?.length){
        quickWinDetails.push(...item.gsc_query_opportunities.slice(0,4).map((kw)=>"GSC · "+kw.keyword+" (#"+(kw.position??"—")+", imp "+(kw.impressions??"—")+", vol "+(kw.search_volume??"—")+")"));
      }
      if(quickWinDetails.length)quickWins.title=quickWinDetails.join("\n");
      const risk=document.createElement("td");risk.textContent=num(item.metrics?.declining_keywords)+" / "+num(item.metrics?.lost_keywords);
      const commercial=document.createElement("td");commercial.textContent=num(item.metrics?.commercial_quick_wins);
      const gsc=document.createElement("td");gsc.className="v2-opportunity-gsc";
      if(item.evidence?.gsc_pages){
        const hasPageMetrics=finite(item.metrics?.gsc_impressions)!==null;
        gsc.textContent=hasPageMetrics
          ? "Clicks "+num(item.metrics?.gsc_clicks)+" · Imp "+num(item.metrics?.gsc_impressions)+" · Pos "+num(item.metrics?.gsc_position)
          : "Query signals "+num(item.metrics?.gsc_query_opportunities);
        const details=[];
        if(item.ctr_screen)details.push("Provisional CTR floor "+(item.ctr_screen.floor*100).toFixed(1)+"% · Wilson upper "+(item.ctr_screen.upper*100).toFixed(2)+"% · review only");
        if(hasPageMetrics)details.push("Page CTR "+(finite(item.metrics?.gsc_ctr)===null?"—":(item.metrics.gsc_ctr*100).toFixed(2)+"%")+" · Clicks change "+num(item.metrics?.gsc_clicks_change_percent)+"%");
        if(item.gsc_query_opportunities?.length)details.push(...item.gsc_query_opportunities.slice(0,5).map((kw)=>kw.keyword+" · imp "+(kw.impressions??"—")+" · pos "+(kw.position??"—")+" · DFS match "+(kw.provider_match?"yes":"no")));
        gsc.title=details.join("\n");
      }else{
        gsc.textContent="—";
      }
      const breakdown=document.createElement("td");breakdown.className="v2-opportunity-breakdown";
      breakdown.textContent="Base "+num(item.components?.base_score)+" · Risk "+num(item.components?.risk_points)+" · QW "+num(item.components?.quick_win_points)+" · Traffic "+num(item.components?.traffic_points)+" · Intent "+num(item.components?.business_intent_points)+" · GSC +"+num(item.components?.gsc_reality_points);
      const confidence=document.createElement("td");confidence.textContent=item.confidence||"—";
      confidence.title=item.confidence_reason||"Evidence coverage, not probability";
      const provenance=opportunityEvidenceDetails(item,data);
      if(provenance)confidence.append(provenance);
      const workflow=document.createElement("td");workflow.className="v2-workflow-cell";workflow.append(workflowBadge(item));
      if((item.action?.code||"monitor")!=="monitor")workflow.append(workflowControls(item));

      const next=document.createElement("td"),actions=document.createElement("div");actions.className="v2-organic-competitor-actions";
      const pageKeywords=document.createElement("button");pageKeywords.type="button";pageKeywords.dataset.v2OpportunityPage=item.url;pageKeywords.textContent="Page Keywords";
      actions.append(pageKeywords);
      const researchKeyword=item.next_best_action?.query||item.gsc_query_opportunities?.[0]?.keyword||item.quick_win_keywords?.[0]?.keyword;
      if(researchKeyword){
        const research=document.createElement("button");research.type="button";research.dataset.v2OpportunityKeyword=researchKeyword;research.textContent="Research QW";actions.append(research);
      }
      next.append(actions);
      row.append(priority,page,actionCell,traffic,quickWins,risk,commercial,gsc,breakdown,confidence,workflow,next);body.append(row);
    });
  };

  const render = (data) => {
    renderSources(data);
    const formulaNode=section.querySelector("[data-v2-score-scope-formula]");
    if(formulaNode)formulaNode.textContent=!data?"":data.recommendation_scope==="global_gsc"?"全站 GSC：GSC Reality 证据分（最多20）；关键词竞争审核采用独立评分，不可与市场分数直接比较。":"当前市场：DataForSEO 基础分 + 合格国家级 GSC 证据（最多20），总分最高100。"+(data.country_evidence?.available?" 已匹配 "+data.country_evidence.matched_rows+" 条 "+data.country_evidence.country+" 关键词页面记录。":" 当前无合格国家级证据。")+" 没有 GSC 时保持原基础分。";
    const scopeNote=section.querySelector("[data-v2-recommendation-scope-note]");
    if(scopeNote)scopeNote.textContent=!data?"范围已改变，请加载当前范围的推荐。":data.analysis_scope?.note??"";
    const reviewSummary=section.querySelector("[data-v2-scope-review-summary]"),reviewRows=section.querySelector("[data-v2-scope-review-rows]");
    if(reviewSummary)reviewSummary.textContent=data?(data.scope_review?.count??0)+" 条待核查线索 · 不等于已确认垃圾词或语言错误。":"";
    if(reviewRows){reviewRows.replaceChildren();for(const x of data?.scope_review?.rows??[]){const p=document.createElement("p");p.textContent=[x.query,x.page,({url_locale_hint_differs:"URL语言线索不同",domain_like_query_unverified:"域名型搜索词，相关性待核查",cross_locale_overlap_hreflang_review:"不同语言版本，先检查hreflang"})[x.reason]??x.reason].filter(Boolean).join(" · ");reviewRows.append(p);}}
    renderCounts(data);
    renderWorkflowStats(data);
    renderNextBestAction(data);
    renderActionQueue(data);
    renderWorkflowActivity(data);
    renderWorkflowOutcomes(data);
    renderAiPromptOutcomes(data);
    renderRows(data);
    if(data?.relevance_storage?.source==="d1"&& !relevanceDirty){const s=data.relevance_storage;relevanceRevision=s.revision;if(s.revision>0&&s.profile){for(const k of relevanceFields)if(relevanceInputs[k])relevanceInputs[k].value=(s.profile[k]??[]).join("\n");}}
    if(relevanceStatus && data?.relevance){const x=data.relevance.exclusions; relevanceStatus.textContent=(data.relevance_storage?.source==="d1"?"数据库配置 · revision "+data.relevance_storage.revision:"数据库配置不可用（需迁移0026）")+" · "+(data.relevance.configured?"已配置":"未配置")+" · Excluded source rows: DFS "+(x?.dataforseo_rows??0)+" / GSC "+(x?.gsc_query_page_rows??0)+(x?.examples?.length?" · Examples: "+x.examples.map(row=>row.query).join("; "):"");}
    const baselineNode=section.querySelector("[data-v2-ctr-baseline]");
    if(baselineNode){
      const b=data?.ctr_baseline;
      const bands=Object.entries(b?.bands??{}).map(([band,v])=>band+": "+(v.eligible?(v.ctr*100).toFixed(2)+"% observed · "+v.pairs+" pairs · "+num(v.impressions)+" impressions":"insufficient / fallback"));
      baselineNode.textContent=!data?"":[data.recommendation_scope==="market"?(data.country_evidence?.available?"GSC CTR: "+data.country_evidence.country+" · 全设备 · 搜索语言未验证":"当前市场暂无合格国家级 GSC 基准，不使用全站基准"):"GSC: property-global, all devices, language unspecified.",
        b?.start&&b?.end?b.start+" – "+b.end:null,b?.available?"Historical baseline available for eligible bands":"Provisional fallback",
        "History "+(b?.days??0)+"/28 days",...bands,b?.disclaimer].filter(Boolean).join(" · ");
    }
    const marketSummary=section.querySelector("[data-v2-gsc-market-summary]");
    const marketBody=section.querySelector("[data-v2-gsc-market-rows]");
    const diagnostic=data?.gsc_market_diagnostics;
    if(marketSummary) marketSummary.textContent=diagnostic?[diagnostic.scope?.country||"All countries",diagnostic.scope?.device||"All devices","Language unknown",diagnostic.coverage?"Coverage "+diagnostic.coverage.current_days+"/28 days":null,diagnostic.note].filter(Boolean).join(" · "):"设置国家或设备后重算。";
    const marketOverlap=section.querySelector("[data-v2-gsc-market-overlap]");
    if(marketOverlap) marketOverlap.textContent=diagnostic?.coverage?.current_days===28?"Potential query overlaps: "+(diagnostic.overlap_candidates?.length??0)+" · "+(diagnostic.overlap_candidates??[]).slice(0,3).map(x=>x.query+": "+x.primary_page?.page_url+" / "+x.competing_page?.page_url).join(" | ")+" · Verify language, reciprocal hreflang, canonical and intent; not a merge recommendation.":"Overlap review requires 28 successful uncapped days.";
    if(marketBody){
      marketBody.replaceChildren();
      for(const r of diagnostic?.rows??[]){
        const tr=document.createElement("tr");
        for(const value of [r.query,r.page,num(r.clicks),num(r.impressions),num(r.position),(r.ctr*100).toFixed(2)+"%",r.ctr_screen?.flag?"Review · "+r.ctr_screen.method:r.ctr_screen?.method?"No flag":"Insufficient evidence"]){
          const td=document.createElement("td");td.textContent=value;tr.append(td);
        }
        marketBody.append(tr);
      }
    }
    const missing=data?.missing_sources??[];
    const empty=data?.empty_sources??[];
    const marketInputs = ["organic_keywords", "top_pages"]
      .reduce((sum, source) => sum + (data?.sources?.[source]?.input_rows ?? 0), 0);
    meta.textContent=!data?"":[
      "Opportunity Engine "+(data?.formula?.version??"v0.1"),
      "Cache only · $0",
      data?.recommendation_scope === "global_gsc" ? "DataForSEO 不计入全站 GSC 评估"
        : `DataForSEO 评估输入 ${marketInputs} 行`,
      data?.recommendation_scope !== "global_gsc" && missing.length ? "缺少缓存: "+missing.join(", ") : null,
      data?.recommendation_scope !== "global_gsc" && empty.length ? "缓存为空: "+empty.join(", ") : null,
      data?.sources?.gsc_pages ? (data?.recommendation_scope==="market"?(data?.country_evidence?.available?"国家级 GSC 已匹配 · 全站不计分":"GSC 已存储 · 国家级证据不足"):"GSC 全站证据 · 检查覆盖天数") : "GSC optional · no stored page data",
      data?.sources?.ai_visibility ? "AI History ready · D1" : "AI History optional · no stored data",
      data?.sources?.ai_prompt_tracker ? "Prompt Tracker ready · D1" : "Prompt Tracker optional · no observations",
      data?.sources?.gsc_generative_ai ? "GSC Generative ready · D1 · property-global" : "GSC Generative optional · no first-party history",
      data?.ai_prompt_workflow_outcome_summary
        ? "AI Outcomes "+(data.ai_prompt_workflow_outcome_summary.ready??0)+" ready · "+(data.ai_prompt_workflow_outcome_summary.recovered??0)+" recovered"
        : null,
      data?.workflow_summary ? "Workflow active "+(data.workflow_summary.active??0)+" · hidden "+(data.workflow_summary.suppressed??0) : null,
      data?.disclaimer,
    ].filter(Boolean).join(" · ");
  };

  const syncScope = () => {
    const key = scopeKey();
    if (key === observedScopeKey) return;
    const hadOutput = loadedForKey !== null || requestPending;
    observedScopeKey = key;
    scopeGeneration++;
    loadedForKey = null;
    requestPending = false;
    run.disabled = false;
    if (hadOutput) {
      render(null);
      setStatus?.("推荐范围已改变，请加载当前范围的推荐。","info");
    }
  };

  const load = async () => {
    syncScope();
    const market=context?.get?.();
    const domain=hostname(target.value);
    if(requestPending||!domain||!market?.location_code||!market?.language_code)return;
    syncRelevanceInputs(domain);
    const requestedKey=scopeKey();
    const generation = scopeGeneration;
    requestPending = true;
    run.disabled=true;setStatus?.("正在从现有 Organic 缓存计算 Opportunity Center，本次费用 $0…","info");
    try{
      const response=await fetchImpl(OPPORTUNITY_ENDPOINT,{
        method:"POST",
        headers:{"content-type":"application/json",accept:"application/json"},
        body:JSON.stringify({target:domain,location_code:market.location_code,language_code:market.language_code,recommendation_scope:recommendationScope(),...(gscMarketScope()?{gsc_market_scope:gscMarketScope()}:{}),}),
      });
      const payload=await response.json().catch(()=>({}));
      if(signal?.aborted || generation!==scopeGeneration || requestedKey!==scopeKey())return;
      if(!response.ok||!payload.ok)throw new Error(payload?.error?.message||"Opportunity Center 计算失败");
      loadedForKey=requestedKey;render(payload.data);activateTab?.(section,"opportunities");
      setStatus?.(
        payload.data?.ready
          ? "Opportunity Center 已重算：只读取缓存，本次费用 $0。"
          : "Opportunity Center 暂缺可评估证据。请查看来源卡片，本次费用 $0。",
        payload.data?.ready?"success":"warning"
      );
    }catch(error){
      if(!signal?.aborted && generation===scopeGeneration && requestedKey===scopeKey())setStatus?.(error?.message||"Opportunity Center 计算失败","error");
    }finally{
      if(generation===scopeGeneration){
        requestPending=false;
        run.disabled=false;
      }
    }
  };

  for(const input of Object.values(relevanceInputs))input?.addEventListener("input",()=>{relevanceDirty=true;},{signal});
  relevanceSave?.addEventListener("click",async()=>{
    const domain=hostname(target.value);
    if(!domain||domain!==relevanceDomain){syncRelevanceInputs(domain);return;}
    const profile=Object.fromEntries(relevanceFields.map(key=>[key,(relevanceInputs[key]?.value??"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean)]));
    if(relevanceFields.some(key=>profile[key].length>80||profile[key].some(x=>x.length>120||!/[\p{L}\p{N}]/u.test(x)))){
      if(relevanceStatus)relevanceStatus.textContent="Invalid phrases: up to 80 per field, 120 characters each.";return;
    }
    if(relevanceSaving)return;
    if(relevanceRevision===null){if(relevanceStatus)relevanceStatus.textContent="请先重算读取数据库版本；未保存。";return;}
    relevanceSaving=true;relevanceSave.disabled=true;
    try{const r=await fetchImpl(RELEVANCE_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,profile,expected_revision:relevanceRevision})});const p=await r.json();if(!r.ok||!p.ok)throw Error(p.error?.message??"保存失败");if(domain!==hostname(target.value))return;relevanceRevision=p.data.revision;relevanceDirty=false;try{globalThis.localStorage.removeItem(relevanceKey(domain));}catch{}loadedForKey=null;await load();}
    catch(e){if(domain===hostname(target.value)&&relevanceStatus)relevanceStatus.textContent=e.message+"（未覆盖数据库）";}
    finally{relevanceSaving=false;relevanceSave.disabled=false;}
  },{signal});
  section.querySelector("[data-v2-next-best-evidence]")?.addEventListener("click",()=>{
    clearEvidence();if(evidenceUrl)evidenceUrl.value=nextBestOpenPage.dataset.v2OpportunityPage||"";
    if(evidenceKeyword)evidenceKeyword.value=nextBestResearch.dataset.v2OpportunityKeyword||"";
    for(const node of [evidenceHtml,evidenceOtherHtml,evidenceOtherUrl,wpJson])if(node)node.value="";
    if(evidencePanel){evidencePanel.open=true;evidencePanel.scrollIntoView?.({block:"nearest"});}
  },{signal});
  for(const node of [evidenceUrl,evidenceKeyword,evidenceHtml,evidenceOtherUrl,evidenceOtherHtml])node?.addEventListener("input",clearEvidence,{signal});
  section.querySelector("[data-v2-page-evidence-serp]")?.addEventListener("click",async()=>{
    clearEvidence();const id=evidenceRequest,market=context?.get?.(),domain=hostname(target.value),page=evidenceUrl?.value,keyword=evidenceKeyword?.value;
    if(!domain||!page||!keyword||!market?.location_code||!market?.language_code){if(evidenceStatus)evidenceStatus.textContent="Select site, market, page and keyword.";return;}
    if(evidenceStatus)evidenceStatus.textContent="Reading cache only…";
    try{
      const response=await fetchImpl(PAGE_EVIDENCE_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,page,keyword,location_code:market.location_code,language_code:market.language_code})});
      const payload=await response.json();if(id!==evidenceRequest)return;
      if(!response.ok||!payload.ok)throw new Error(payload?.error?.message||"Cache read failed.");
      const d=payload.data;
      if(evidenceStatus)evidenceStatus.textContent=[d.note,d.checked_at||d.fetched_at,d.scope?.device,"Exact page ranks: "+(d.exact_page_positions?.join(", ")||"not observed")].filter(Boolean).join(" · ");
      for(const r of d.items??[]){
        const tr=document.createElement("tr");for(const value of [r.position,r.url+(r.exact_page?" (target page)":r.own_site?" (own site)":""),r.title||"—",r.description||"—"]){const td=document.createElement("td");td.textContent=value;tr.append(td);}evidenceRows?.append(tr);
      }
    }catch(error){if(id===evidenceRequest&&evidenceStatus)evidenceStatus.textContent=error.message||"Cache read failed.";}
  },{signal});
  section.querySelector("[data-v2-page-evidence-inspect]")?.addEventListener("click",()=>{
    if(!evidenceReport)return;
    try{
      const own=inspectPastedHtml(evidenceHtml?.value,evidenceUrl?.value);
      const other=evidenceOtherHtml?.value?.trim()?inspectPastedHtml(evidenceOtherHtml.value,evidenceOtherUrl?.value):null;
      evidenceReport.textContent=JSON.stringify({own,...(other?{comparison:comparePageEvidence(own,other),other}: {})},null,2);
    }catch(error){evidenceReport.textContent=error.message||"HTML inspection failed.";}
  },{signal});
  wpJson?.addEventListener("input",clearEvidence,{signal});
  section.querySelector("[data-v2-wp-evidence-read]")?.addEventListener("click",async()=>{
    clearEvidence();const id=evidenceRequest,domain=hostname(target.value),page=evidenceUrl?.value,keyword=evidenceKeyword?.value;
    if(wpStatus)wpStatus.textContent="Reading public REST, no credentials…";
    try{const result=await readPublicWpEvidence({domain,page,keyword});if(id!==evidenceRequest)return;
      const report=buildWpBrief({domain,page,keyword,...result});if(wpReport)wpReport.textContent=JSON.stringify(report,null,2);
      if(wpStatus)wpStatus.textContent="Published body retrieved; verify front-end rendering separately.";
    }catch(error){if(id===evidenceRequest&&wpStatus)wpStatus.textContent=error.message||"Public REST unavailable.";}
  },{signal});
  section.querySelector("[data-v2-wp-evidence-import]")?.addEventListener("click",()=>{
    clearEvidence();const domain=hostname(target.value),page=evidenceUrl?.value,keyword=evidenceKeyword?.value;
    try{const records=importPublicWpRecords(wpJson?.value,domain);const report=buildWpBrief({domain,page,keyword,records});
      if(wpReport)wpReport.textContent=JSON.stringify(report,null,2);if(wpStatus)wpStatus.textContent="Imported published records inspected locally.";
    }catch(error){if(wpStatus)wpStatus.textContent=error.message||"Import failed.";}
  },{signal});
  const runTechnical=async(allow)=>{
    clearEvidence();const id=evidenceRequest,domain=hostname(target.value),page=evidenceUrl?.value,kind=techKind?.value,device=techDevice?.value;
    if(techStatus)techStatus.textContent=allow?"Reading cache or requesting one Google diagnostic…":"Reading cache only…";
    try{
      const response=await fetchImpl(TECHNICAL_EVIDENCE_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,page,kind,device,allow_google_request:allow})});
      const p=await response.json();if(id!==evidenceRequest)return;
      if(!response.ok||!p.ok)throw Error((p.error?.code??"")+" · "+(p.error?.message??"Unavailable"));
      if(techStatus)techStatus.textContent=[p.meta?.source,p.meta?.checked_at,p.data?.note].filter(Boolean).join(" · ");
      if(techReport)techReport.textContent=JSON.stringify(p.data,null,2);
    }catch(error){if(id===evidenceRequest&&techStatus)techStatus.textContent=error.message;}
  };
  for(const n of [techKind,techDevice])n?.addEventListener("change",clearEvidence,{signal});
  section.querySelector("[data-v2-tech-cache]")?.addEventListener("click",()=>runTechnical(false),{signal});
  section.querySelector("[data-v2-tech-run]")?.addEventListener("click",()=>runTechnical(true),{signal});
  const runGa4=async(allow)=>{
    clearGa4();const id=ga4Request,domain=hostname(target.value),view=ga4View?.value,days=Number(ga4Days?.value),path=ga4Path?.value?.trim();
    if(ga4Status)ga4Status.textContent=allow?"Reading cache or requesting one GA4 report…":"Reading cache only…";
    try{
      const response=await fetchImpl(GA4_COMMERCIAL_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,view,days,...(path?{path}:{}),allow_google_request:allow})});
      const p=await response.json();if(id!==ga4Request)return;
      if(!response.ok||!p.ok)throw Error((p.error?.code??"")+" · "+(p.error?.message??"Unavailable"));
      const d=p.data,q=d.quality??{};
      if(ga4Status)ga4Status.textContent=[p.meta?.source,p.meta?.checked_at,d.key_event?"Key event: "+d.key_event:null,d.window?.property_timezone,"Rows: "+(d.row_count??0),...Object.entries(q).filter(([,v])=>v).map(([k])=>k),d.note].filter(Boolean).join(" · ");
      const pct=n=>typeof n==="number"?(100*n).toFixed(2)+"%":"—";
      for(const r of d.rows??[]){
        const tr=document.createElement("tr");for(const value of [r.label,r.sessions??"—",r.engaged_sessions??"—",pct(r.engagement_rate),pct(r.key_event_session_rate),r.review]){const td=document.createElement("td");td.textContent=value;tr.append(td);}ga4Rows?.append(tr);
      }
    }catch(error){if(id===ga4Request&&ga4Status)ga4Status.textContent=error.message;}
  };
  for(const n of [ga4View,ga4Days,ga4Path])n?.addEventListener("input",clearGa4,{signal});
  section.querySelector("[data-v2-ga4-use-page]")?.addEventListener("click",()=>{
    clearGa4();try{const url=new URL(nextBestOpenPage.dataset.v2OpportunityPage);if(hostname(url.href)!==hostname(target.value))throw Error();if(ga4Path)ga4Path.value=url.pathname;}catch{if(ga4Status)ga4Status.textContent="No recommended URL on the selected site.";}
  },{signal});
  section.querySelector("[data-v2-ga4-cache]")?.addEventListener("click",()=>runGa4(false),{signal});
  section.querySelector("[data-v2-ga4-run]")?.addEventListener("click",()=>runGa4(true),{signal});
  valDays?.addEventListener("change",clearVal,{signal});
  section.querySelector("[data-v2-validation-read]")?.addEventListener("click",async()=>{
    clearVal();const id=valRequest,domain=hostname(target.value);
    if(valStatus)valStatus.textContent="Reading stored GSC and workflow events…";
    try{
      const r=await fetchImpl(VALIDATION_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,days:Number(valDays?.value)})});
      const p=await r.json();if(id!==valRequest)return;if(!r.ok||!p.ok)throw Error(p.error?.message??"Audit unavailable.");
      const d=p.data;if(valStatus)valStatus.textContent=d.note;
      if(valSummary)valSummary.textContent=JSON.stringify({summary:d.summary,score_snapshots:d.snapshot_count},null,2);
      for(const x of d.rows??[]){const tr=document.createElement("tr");for(const v of [x.page+(x.query?" · "+x.query:""),x.action,x.score??"—",x.before.days+"/"+d.days+" → "+x.after.days+"/"+d.days,x.clicks_change_percent===null?"—":x.clicks_change_percent+"%",x.ready?x.observed:x.reasons.join(", ")]){const td=document.createElement("td");td.textContent=v;tr.append(td);}valRows?.append(tr);}
    }catch(e){if(id===valRequest&&valStatus)valStatus.textContent=e.message;}
  },{signal});
  section.querySelector("[data-v2-validation-capture]")?.addEventListener("click",async()=>{
    clearVal();const id=valRequest,domain=hostname(target.value),market=context?.get?.();
    if(!domain||!market?.location_code||!market?.language_code){if(valStatus)valStatus.textContent="Select site and market.";return;}
    if(valStatus)valStatus.textContent="Computing and saving immutable daily score snapshot…";
    try{
      const r=await fetchImpl(OPPORTUNITY_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({target:domain,location_code:market.location_code,language_code:market.language_code,recommendation_scope:recommendationScope(),capture_score_snapshot:true})});
      const p=await r.json();if(id!==valRequest)return;if(!r.ok||!p.ok||p.data?.score_snapshot?.error)throw Error(p.data?.score_snapshot?.error??p.error?.message??"Capture unavailable.");
      const x=p.data.score_snapshot;if(valStatus)valStatus.textContent="Saved "+x.captured+" new score records · "+x.day+" · "+x.version+" (same-day duplicates preserved).";
    }catch(e){if(id===valRequest&&valStatus)valStatus.textContent=e.message;}
  },{signal});
  recommendationSelect?.addEventListener("change",load,{signal});
  marketCountry?.addEventListener("input",syncScope,{signal});
  marketDevice?.addEventListener("change",syncScope,{signal});
  run.addEventListener("click",load,{signal});
  opportunityTab?.addEventListener("click",()=>{
    activateTab?.(section,"opportunities");
    if(loadedForKey!==scopeKey())load();
  },{signal});
  section.querySelectorAll("[data-v2-opportunity-go]").forEach((button)=>button.addEventListener("click",()=>activateTab?.(section,button.dataset.v2OpportunityGo),{signal}));
  section.querySelectorAll("[data-v2-opportunity-ai-visibility]").forEach((button)=>button.addEventListener("click",()=>{if(globalThis.location)globalThis.location.hash="ai-visibility";},{signal}));
  const saveWorkflow = async (button, extra = {}) => {
    if(loadedForKey!==scopeKey())return;
    const generation = scopeGeneration;
    const siteDomain=hostname(target.value);
    const status=button.dataset.v2WorkflowStatus;
    if(!siteDomain||!status)return;
    const payload={
      site_domain:siteDomain,
      page_url:button.dataset.v2WorkflowPage,
      action_code:button.dataset.v2WorkflowAction,
      query:button.dataset.v2WorkflowQuery||"",
      status,
      priority_score:button.dataset.v2WorkflowScore===""?null:Number(button.dataset.v2WorkflowScore),
    };
    if(button.dataset.v2WorkflowTrackerId)payload.tracker_id=Number(button.dataset.v2WorkflowTrackerId);
    if(Object.hasOwn(extra,"note"))payload.note=extra.note;
    if(status==="snoozed"){
      payload.snooze_until=Object.hasOwn(extra,"note")&&button.dataset.v2WorkflowSnoozeUntil
        ? button.dataset.v2WorkflowSnoozeUntil
        : new Date(Date.now()+7*86400000).toISOString();
    }
    button.disabled=true;
    setStatus?.("正在更新 SEO Action Workflow；只写 D1，本次费用 $0…","info");
    try{
      const response=await fetchImpl(WORKFLOW_ENDPOINT,{
        method:"POST",
        headers:{"content-type":"application/json",accept:"application/json"},
        body:JSON.stringify(payload),
      });
      const result=await response.json().catch(()=>({}));
      if(signal?.aborted || generation!==scopeGeneration)return;
      if(!response.ok||!result.ok)throw new Error(result?.error?.message||"Workflow 更新失败");
      loadedForKey=null;
      await load();
      if(!signal?.aborted && generation===scopeGeneration)setStatus?.("Workflow 已更新并重新计算 Action Queue，本次费用 $0。","success");
    }catch(error){
      if(!signal?.aborted && generation===scopeGeneration)setStatus?.(error?.message||"Workflow 更新失败","error");
    }finally{
      button.disabled=false;
    }
  };

  const openPageKeywords = (pageUrl) => {
    const value=String(pageUrl||"").trim();
    if(!value)return;
    target.value=value;
    target.dispatchEvent(new Event("input",{bubbles:true}));
    activateTab?.(section,"keywords");
  };
  const researchKeyword = (keyword) => {
    const value=String(keyword||"").trim();
    if(!value)return;
    const input=section.closest(".v2-app-shell")?.querySelector("#keyword")||document.querySelector("#keyword");
    if(input){input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}));}
    if(globalThis.location)globalThis.location.hash="keywords";
  };
  const openAiVisibility = () => {
    if(globalThis.location)globalThis.location.hash="ai-visibility";
  };

  const handleOpportunityActionClick = (event) => {
    const noteEdit=event.target.closest("[data-v2-workflow-note-edit]");
    if(noteEdit){
      const controls=noteEdit.closest(".v2-workflow-controls");
      const editor=controls?.querySelector(".v2-workflow-note-editor");
      if(editor)editor.hidden=false;
      controls?.querySelector("[data-v2-workflow-note-input]")?.focus?.();
      return;
    }
    const noteCancel=event.target.closest("[data-v2-workflow-note-cancel]");
    if(noteCancel){
      const editor=noteCancel.closest(".v2-workflow-note-editor");
      if(editor)editor.hidden=true;
      return;
    }
    const noteSave=event.target.closest("[data-v2-workflow-note-save]");
    if(noteSave){
      const editor=noteSave.closest(".v2-workflow-note-editor");
      const input=editor?.querySelector("[data-v2-workflow-note-input]");
      saveWorkflow(noteSave,{note:input?.value??""});
      return;
    }
    const workflowButton=event.target.closest("[data-v2-workflow-status]");
    if(workflowButton){saveWorkflow(workflowButton);return;}
    const overlapButton=event.target.closest("[data-v2-opportunity-gsc-overlap]");
    if(overlapButton){
      activateTab?.(section,"gsc");
      section.querySelector('[data-v2-gsc-performance-view="cannibalization"]')?.click?.();
      return;
    }
    const aiButton=event.target.closest("[data-v2-opportunity-ai-visibility]");
    if(aiButton){openAiVisibility();return;}
    const pageButton=event.target.closest("[data-v2-opportunity-page]");
    if(pageButton){openPageKeywords(pageButton.dataset.v2OpportunityPage);return;}
    const keywordButton=event.target.closest("[data-v2-opportunity-keyword]");
    if(keywordButton)researchKeyword(keywordButton.dataset.v2OpportunityKeyword);
  };
  body.addEventListener("click",handleOpportunityActionClick,{signal});
  actionQueueBody.addEventListener("click",handleOpportunityActionClick,{signal});
  nextBestOpenPage.addEventListener("click",()=>openPageKeywords(nextBestOpenPage.dataset.v2OpportunityPage),{signal});
  nextBestResearch.addEventListener("click",()=>{
    if(nextBestResearch.dataset.v2OpportunityAiVisibility==="true"){openAiVisibility();return;}
    researchKeyword(nextBestResearch.dataset.v2OpportunityKeyword);
  },{signal});

  const reset=()=>{syncScope();clearVal();clearGa4();clearTechBatch();if(ga4Path)ga4Path.value="";syncRelevanceInputs(hostname(target.value));clearEvidence();for(const node of [evidenceUrl,evidenceKeyword,evidenceHtml,evidenceOtherUrl,evidenceOtherHtml,wpJson])if(node)node.value="";};
  target.addEventListener("input",reset,{signal});
  const unsubscribe=context?.subscribe?.(reset)??(()=>{});
  return ()=>unsubscribe();
}
