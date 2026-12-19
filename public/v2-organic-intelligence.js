import { classifyOrganicKeywordAction } from "../src/v2/intelligence/organic-keyword-actions.js";
import { classifyOrganicPageAction } from "../src/v2/intelligence/organic-page-actions.js";
import { classifyOrganicPositionChange } from "../src/v2/organic/organic-position-changes.js";
import { mountOrganicHistoryTab, organicHistoryPanelMarkup } from "./v2-organic-history-ui.js";
import { mountOrganicOpportunityTab, organicOpportunityPanelMarkup } from "./v2-organic-opportunity-ui.js";
import { mountGscPerformanceTab, gscPerformancePanelMarkup } from "./v2-gsc-intelligence-ui.js";
import { organicChangesCsv, organicKeywordCsv, organicPagesCsv } from "./v2-organic-keywords-export.js";

const ENDPOINT = "/api/v2/organic/keywords";
const PAGES_ENDPOINT = "/api/v2/organic/pages";
const CHANGES_ENDPOINT = "/api/v2/organic/changes";
const COMPETITORS_ENDPOINT = "/api/v2/organic/competitors";
const PAGE_SIZE = 50;

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function number(value) {
  const parsed = finite(value);
  return parsed === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(parsed);
}

function money(value) {
  const parsed = finite(value);
  return parsed === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(parsed);
}

function hostnameForTarget(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function organicReportCacheMissMessage(label, depth) {
  const quickHint = depth > 100 ? "可先将 Depth 切换为「Quick · 100」，再检查缓存（$0）。" : "";
  return `当前目标没有兼容的 ${label} 缓存。${quickHint}勾选“允许本次付费请求”后再次加载，才会调用 DataForSEO。`;
}

export function organicTargetMode(target, ownDomain) {
  const targetHost = hostnameForTarget(target);
  const ownHost = hostnameForTarget(ownDomain);
  return targetHost && ownHost && targetHost === ownHost ? "own" : "competitor";
}

export function formatOrganicMovement(row = {}) {
  const movement = row.movement ?? {};
  if (movement.is_lost) return { code: "lost", label: "Lost", delta: null };
  if (movement.is_new) return { code: "new", label: "New", delta: null };
  if (movement.is_up) return { code: "up", label: "Improved", delta: finite(movement.absolute_delta) };
  if (movement.is_down) return { code: "down", label: "Declined", delta: finite(movement.absolute_delta) };
  return { code: "stable", label: "Stable", delta: finite(movement.absolute_delta) };
}

function positionMatches(position, bucket) {
  const value = finite(position);
  if (!bucket) return true;
  if (value === null) return false;
  if (bucket === "top3") return value <= 3;
  if (bucket === "4-10") return value >= 4 && value <= 10;
  if (bucket === "11-20") return value >= 11 && value <= 20;
  if (bucket === "21-50") return value >= 21 && value <= 50;
  if (bucket === "51-100") return value >= 51 && value <= 100;
  return true;
}

function rowMarketKey(row) {
  return (row.location_code ?? "?") + "/" + (row.language_code || "?");
}

function rowMarketLabel(row) {
  const country = row.location_name || row.location_code || "地区未知";
  return country + " · " + (row.language_code || "语种未知");
}

function appendRowMarket(cell, item, snapshot) {
  if (snapshot?.market?.scope !== "worldwide") return;
  const label = document.createElement("small");
  label.className = "v2-organic-row-market";
  label.textContent = rowMarketLabel(item);
  cell.append(label);
}

function resetRowMarkets(field, rows, market) {
  if (!field) return;
  field.replaceChildren(new Option("已加载的全部市场", ""));
  field.hidden = market?.scope !== "worldwide" || !rows.length;
  if (field.hidden) return;
  const markets = new Map(rows.map(row => [rowMarketKey(row), rowMarketLabel(row)]));
  for (const [key, label] of [...markets].sort((a, b) => a[1].localeCompare(b[1]))) {
    field.add(new Option(label, key));
  }
}

export function filterOrganicKeywordRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const movement = String(filters.movement ?? "");
  const intent = String(filters.intent ?? "");
  const action = String(filters.action ?? "");
  const minVolume = filters.minVolume === "" || filters.minVolume == null ? null : finite(filters.minVolume);
  const maxKd = filters.maxKd === "" || filters.maxKd == null ? null : finite(filters.maxKd);

  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.keyword ?? "").toLowerCase().includes(query) && !String(row.ranking_url ?? "").toLowerCase().includes(query)) return false;
    if (filters.rowMarket && rowMarketKey(row) !== filters.rowMarket) return false;
    if (!positionMatches(row.position, filters.position)) return false;
    const movementView = formatOrganicMovement(row);
    if (movement && movementView.code !== movement) return false;
    if (intent && String(row.intent?.primary ?? "") !== intent) return false;
    if (minVolume !== null && (finite(row.search_volume) ?? -Infinity) < minVolume) return false;
    if (maxKd !== null && (finite(row.keyword_difficulty) ?? Infinity) > maxKd) return false;
    if (action && classifyOrganicKeywordAction(row, { mode }).code !== action) return false;
    return true;
  });
}

function compareReportNumbers(left, right, direction) {
  const a = finite(left), b = finite(right);
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return direction * (a - b);
}

export function filterOrganicPageRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const action = String(filters.action ?? "");
  const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && ![row.relative_url, row.url].some(value => String(value ?? "").toLowerCase().includes(query))) return false;
    if (action && classifyOrganicPageAction(row, { mode }).code !== action) return false;
    return true;
  });
  const compareUrl = (a,b) => String(a.url ?? "").localeCompare(String(b.url ?? ""));
  if (filters.sort === "url") return filtered.sort(compareUrl);
  if (!["traffic", "keywords", "top10"].includes(filters.sort)) return filtered;
  const field = { traffic: "organic_traffic", keywords: "organic_keywords" }[filters.sort];
  const value = row => field ? row[field] : row.positions?.top_10;
  return filtered.sort((a,b)=>compareReportNumbers(value(a), value(b), -1) || compareUrl(a,b));
}

export function filterOrganicChangeRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const change = String(filters.change ?? "");
  const action = String(filters.action ?? "");
  const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.keyword ?? "").toLowerCase().includes(query) && !String(row.ranking_url ?? "").toLowerCase().includes(query)) return false;
    if (filters.rowMarket && rowMarketKey(row) !== filters.rowMarket) return false;
    const classification = row.change?.code ? row.change : classifyOrganicPositionChange(row);
    if (change && classification.code !== change) return false;
    if (action && classifyOrganicKeywordAction(row, { mode }).code !== action) return false;
    return true;
  });
  const sort = filters.sort;
  if (!["movement", "position", "volume"].includes(sort)) return filtered;
  const value = row => {
    if (sort === "position") return row.position;
    if (sort === "volume") return row.search_volume;
    const { delta } = formatOrganicMovement(row);
    return delta === null ? null : Math.abs(delta);
  };
  return filtered.sort((a,b)=>compareReportNumbers(value(a), value(b), sort === "position" ? 1 : -1) ||
    String(a.keyword ?? "").localeCompare(String(b.keyword ?? "")) ||
    String(a.ranking_url ?? "").localeCompare(String(b.ranking_url ?? "")));
}

export function filterOrganicCompetitorRows(rows, filters = {}) {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const type = String(filters.type ?? "");
  const minSimilarity = filters.minSimilarity === "" || filters.minSimilarity == null ? null : finite(filters.minSimilarity);
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.domain ?? "").toLowerCase().includes(query)) return false;
    if (type === "business" && row.business_competitor !== true) return false;
    if (type === "seo" && row.business_competitor === true) return false;
    if (minSimilarity !== null && (finite(row.relevance?.keyword_similarity_percent) ?? -Infinity) < minSimilarity) return false;
    return true;
  });
}

function ensureStyles(documentLike) {
  if (documentLike.querySelector('link[data-v2-organic-styles]')) return;
  const link = documentLike.createElement("link");
  link.rel = "stylesheet";
  link.href = "./v2-organic-intelligence.css";
  link.dataset.v2OrganicStyles = "";
  documentLike.head.append(link);
}

export function createOrganicIntelligenceWorkspace(documentLike = document) {
  ensureStyles(documentLike);
  const section = documentLike.createElement("section");
  section.className = "v2-organic-workspace";
  section.dataset.v2View = "website";
  section.innerHTML = `
    <div class="v2-organic-hero">
      <div>
        <div class="v2-organic-eyebrow">SITE EXPLORER · ORGANIC INTELLIGENCE</div>
        <h2>Organic Intelligence</h2>
        <p data-v2-organic-scope-note>全球范围覆盖供应商收录的国家和语种，查询深度限制返回条数。</p>
      </div>
      <div class="v2-organic-mode" data-v2-organic-mode>OWN SITE</div>
    </div>
    <form class="v2-organic-targetbar" data-v2-organic-form>
      <label class="v2-organic-target"><span>Target</span><input type="text" data-v2-organic-target placeholder="example.com 或 https://example.com/page/" autocomplete="off" required></label>
      <label><span>Depth</span><select data-v2-organic-depth><option value="100">Quick · 100</option><option value="500" selected>Standard · 500</option><option value="1000">Deep · 1000</option></select></label>
      <button type="submit" data-v2-organic-run>Analyze Organic Keywords</button>
      <label class="v2-organic-paid"><input type="checkbox" data-v2-organic-allow-paid><span>无兼容缓存时，允许本次付费请求</span></label>
    </form>
    <div class="v2-organic-status" data-v2-organic-status role="status">输入目标后先检查缓存；未勾选付费确认时不会调用 DataForSEO。</div>
    <div class="v2-organic-tabs" role="tablist" aria-label="Organic Intelligence views">
      <button type="button" class="active" role="tab" aria-selected="true" data-v2-organic-tab="overview">Overview</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="keywords">Organic Keywords</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="pages">Top Pages</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="changes">Position Changes</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="competitors">Organic Competitors</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="opportunities">Opportunities</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="gsc">GSC Performance</button>
      <button type="button" role="tab" aria-selected="false" data-v2-organic-tab="history">Organic History</button>
    </div>
    <div class="v2-organic-panel active" data-v2-organic-panel="overview">
      <div class="v2-organic-metrics">
        <article><span>Organic Keywords</span><b data-v2-organic-metric="keywords">—</b></article>
        <article><span>Organic Traffic</span><b data-v2-organic-metric="traffic">—</b></article>
        <article><span>Traffic Value</span><b data-v2-organic-metric="value">—</b></article>
        <article><span>Top 3</span><b data-v2-organic-metric="top3">—</b></article>
        <article><span>Top 10</span><b data-v2-organic-metric="top10">—</b></article>
        <article><span>Top 20</span><b data-v2-organic-metric="top20">—</b></article>
      </div>
      <div class="v2-organic-summary" data-v2-organic-summary>尚未加载 Organic Intelligence。</div>
    </div>
    <div class="v2-organic-panel" data-v2-organic-panel="keywords" hidden>
      <p class="v2-organic-summary" data-v2-organic-keywords-scope>尚未加载关键词。</p>
      <div class="v2-organic-filterbar">
        <input type="search" placeholder="搜索关键词或 Ranking URL" data-v2-organic-filter="query">
        <select aria-label="按已加载的地区和语种筛选" data-v2-organic-filter="rowMarket" hidden></select>
        <select data-v2-organic-filter="position"><option value="">All positions</option><option value="top3">Top 3</option><option value="4-10">4–10</option><option value="11-20">11–20</option><option value="21-50">21–50</option><option value="51-100">51–100</option></select>
        <select data-v2-organic-filter="movement"><option value="">All movement</option><option value="new">New</option><option value="up">Improved</option><option value="down">Declined</option><option value="lost">Lost</option><option value="stable">Stable</option></select>
        <select data-v2-organic-filter="intent"><option value="">All intent</option><option value="informational">Informational</option><option value="commercial">Commercial</option><option value="transactional">Transactional</option><option value="navigational">Navigational</option></select>
        <input type="number" min="0" step="1" placeholder="Min volume" data-v2-organic-filter="minVolume">
        <input type="number" min="0" max="100" step="1" placeholder="Max KD" data-v2-organic-filter="maxKd">
        <select data-v2-organic-filter="action"><option value="">All actions</option><option value="protect">Protect</option><option value="quick_win">Quick Win</option><option value="recover">Recover</option><option value="reclaim">Reclaim</option><option value="improve">Improve</option><option value="monitor">Monitor</option><option value="study_winner">Study Winner</option><option value="study_gain">Study Gain</option><option value="competitor_weakness">Competitor Weakness</option><option value="gap_opportunity">Gap Opportunity</option><option value="study">Study</option></select>
      </div>
      <div class="v2-organic-filterbar"><button type="button" data-v2-organic-translate disabled>翻译当前页关键词</button><span data-v2-organic-translate-status aria-live="polite">按需将当前页关键词发送至 Globalso，原始指标不变。需独立服务授权。</span></div>
      <div class="v2-organic-export">
        <button type="button" data-v2-organic-export="current_page" disabled>导出当前页 CSV</button>
        <button type="button" data-v2-organic-export="all_loaded_matches" disabled>导出全部已加载匹配项 CSV</button>
        <span>导出仅使用已加载的数据，不会追加查询。</span>
      </div>
      <div class="v2-organic-table-shell">
        <table class="v2-organic-table"><thead><tr><th>Keyword</th><th>Intent</th><th>Position</th><th>Movement</th><th>Traffic</th><th>Volume</th><th>KD</th><th>CPC</th><th>Ranking URL</th><th>SERP Features</th><th>Action</th></tr></thead>
          <tbody data-v2-organic-body><tr><td colspan="11" class="v2-organic-empty">尚未加载关键词。</td></tr></tbody>
        </table>
      </div>
      <div class="v2-organic-pager"><span data-v2-organic-count>0 rows</span><div><button type="button" data-v2-organic-prev>Previous</button><span data-v2-organic-page>Page 1</span><button type="button" data-v2-organic-next>Next</button></div></div>
    </div>
    <div class="v2-organic-panel" data-v2-organic-panel="pages" hidden>
      <div class="v2-organic-pages-head">
        <div><b>Top Pages</b><span>按 Organic Traffic 查看最重要的页面；点击关键词数量可直接进入该页面的 Organic Keywords。</span></div>
        <button type="button" data-v2-organic-pages-run>Load Top Pages</button>
      </div>
      <p class="v2-organic-summary" data-v2-organic-pages-scope></p>
      <div class="v2-organic-pages-filters">
        <input type="search" placeholder="Filter URL" data-v2-organic-pages-filter="query">
        <select data-v2-organic-pages-filter="action">
          <option value="">All page actions</option>
          <option value="protect">Protect</option>
          <option value="growing">Growing</option>
          <option value="at_risk">At Risk</option>
          <option value="reclaim">Reclaim</option>
          <option value="improve">Improve</option>
          <option value="monitor">Monitor</option>
          <option value="study_winner">Study Winner</option>
          <option value="study_gain">Study Gain</option>
          <option value="competitor_weakness">Competitor Weakness</option>
          <option value="study">Study</option>
        </select>
        <select aria-label="Top Pages 排序" data-v2-organic-pages-filter="sort">
          <option value="">供应商顺序</option><option value="traffic">预估流量 ↓</option><option value="keywords">排名关键词 ↓</option>
          <option value="top10">Top 10 数量 ↓</option><option value="url">页面 URL A–Z</option>
        </select>
      </div>
      <div class="v2-organic-export">
        <button type="button" data-v2-organic-report-export="pages" data-export-scope="current_page" disabled>导出当前页 CSV</button>
        <button type="button" data-v2-organic-report-export="pages" data-export-scope="all_loaded_matches" disabled>导出全部已加载匹配项 CSV</button>
        <span>筛选、排序和翻页仅使用已加载样本。</span>
      </div>
      <div class="v2-organic-table-shell">
        <table class="v2-organic-table v2-organic-pages-table">
          <thead><tr><th>Page</th><th>Traffic</th><th>Keywords</th><th>Top 3</th><th>Top 10</th><th>Top 20</th><th>New</th><th>Up</th><th>Down</th><th>Lost</th><th>Action</th></tr></thead>
          <tbody data-v2-organic-pages-body><tr><td colspan="11" class="v2-organic-empty">尚未加载 Top Pages。</td></tr></tbody>
        </table>
      </div>
      <div class="v2-organic-pager"><span data-v2-organic-pages-count>0 rows</span><div><button type="button" data-v2-organic-pages-prev>Previous</button><span data-v2-organic-pages-page>Page 1</span><button type="button" data-v2-organic-pages-next>Next</button></div></div>
    </div>
    <div class="v2-organic-panel" data-v2-organic-panel="changes" hidden>
      <div class="v2-organic-pages-head">
        <div><b>Latest Position Changes</b><span data-v2-organic-change-window>相对于 DataForSEO 上一次数据库更新，不代表固定 7/30/90 天。</span></div>
        <button type="button" data-v2-organic-changes-run>Load Position Changes</button>
      </div>
      <p class="v2-organic-summary" data-v2-organic-changes-scope></p>
      <div class="v2-organic-change-cards">
        <button type="button" data-v2-change-card="new"><span>New</span><b data-v2-change-count="new">—</b></button>
        <button type="button" data-v2-change-card="improved"><span>Improved</span><b data-v2-change-count="improved">—</b></button>
        <button type="button" data-v2-change-card="declined"><span>Declined</span><b data-v2-change-count="declined">—</b></button>
        <button type="button" data-v2-change-card="lost"><span>Lost</span><b data-v2-change-count="lost">—</b></button>
      </div>
      <p class="v2-organic-summary">上方计数来自供应商汇总，表格筛选仅作用于已加载的关键词。</p>
      <div class="v2-organic-pages-filters">
        <input type="search" placeholder="Filter keyword or URL" data-v2-organic-changes-filter="query">
        <select aria-label="按已加载的地区和语种筛选" data-v2-organic-changes-filter="rowMarket" hidden></select>
        <select data-v2-organic-changes-filter="change"><option value="">All changes</option><option value="new">New</option><option value="improved">Improved</option><option value="declined">Declined</option><option value="lost">Lost</option><option value="stable">Stable</option></select>
        <select data-v2-organic-changes-filter="action"><option value="">All actions</option><option value="protect">Protect</option><option value="quick_win">Quick Win</option><option value="recover">Recover</option><option value="reclaim">Reclaim</option><option value="improve">Improve</option><option value="monitor">Monitor</option><option value="study_winner">Study Winner</option><option value="study_gain">Study Gain</option><option value="competitor_weakness">Competitor Weakness</option><option value="gap_opportunity">Gap Opportunity</option><option value="study">Study</option></select>
        <select aria-label="Position Changes 排序" data-v2-organic-changes-filter="sort">
          <option value="">供应商顺序</option><option value="movement">绝对排名变化幅度 ↓</option>
          <option value="position">当前自然排名 ↑</option><option value="volume">搜索量 ↓</option>
        </select>
      </div>
      <div class="v2-organic-export">
        <button type="button" data-v2-organic-report-export="changes" data-export-scope="current_page" disabled>导出当前页 CSV</button>
        <button type="button" data-v2-organic-report-export="changes" data-export-scope="all_loaded_matches" disabled>导出全部已加载匹配项 CSV</button>
        <span>筛选、排序和翻页仅使用已加载关键词，含未变动项。</span>
      </div>
      <div class="v2-organic-table-shell">
        <table class="v2-organic-table v2-organic-changes-table">
          <thead><tr><th>Keyword</th><th>Change</th><th>Organic Pos.</th><th>Absolute Change</th><th>Volume</th><th>KD</th><th>Traffic</th><th>Ranking URL</th><th>Action</th></tr></thead>
          <tbody data-v2-organic-changes-body><tr><td colspan="9" class="v2-organic-empty">尚未加载 Position Changes。</td></tr></tbody>
        </table>
      </div>
      <div class="v2-organic-pager"><span data-v2-organic-changes-count>0 rows</span><div><button type="button" data-v2-organic-changes-prev>Previous</button><span data-v2-organic-changes-page>Page 1</span><button type="button" data-v2-organic-changes-next>Next</button></div></div>
    </div>
    <div class="v2-organic-panel" data-v2-organic-panel="competitors" hidden>
      <div class="v2-organic-pages-head">
        <div><b>Organic Competitors</b><span>基于共同进入 Google Top 20 的关键词发现 SEO 竞争对手，并排除大型通用平台。</span></div>
        <button type="button" data-v2-organic-competitors-run>Discover Competitors</button>
      </div>
      <p class="v2-organic-summary" data-v2-organic-competitors-scope></p>
      <div class="v2-organic-competitor-note">Keyword Similarity = Shared Keywords / √(Your Keywords × Competitor Keywords)。这是透明的关键词重叠指标，不代表商业竞争强度。</div>
      <div class="v2-organic-competitor-filters">
        <input type="search" placeholder="Filter domain" data-v2-organic-competitors-filter="query">
        <select data-v2-organic-competitors-filter="type"><option value="">All competitor types</option><option value="business">Business + SEO</option><option value="seo">SEO only</option></select>
        <input type="number" min="0" max="100" step="1" placeholder="Min similarity %" data-v2-organic-competitors-filter="minSimilarity">
      </div>
      <div class="v2-organic-table-shell">
        <table class="v2-organic-table v2-organic-competitors-table">
          <thead><tr><th>Domain</th><th>Similarity</th><th>Shared</th><th>Your Coverage</th><th>Their Overlap</th><th>Organic Keywords</th><th>Traffic</th><th>Avg Pos.</th><th>Type</th><th>Actions</th></tr></thead>
          <tbody data-v2-organic-competitors-body><tr><td colspan="10" class="v2-organic-empty">尚未发现 Organic Competitors。</td></tr></tbody>
        </table>
      </div>
      <div class="v2-organic-pager"><span data-v2-organic-competitors-count>0 rows</span><div><button type="button" data-v2-organic-competitors-prev>Previous</button><span data-v2-organic-competitors-page>Page 1</span><button type="button" data-v2-organic-competitors-next>Next</button></div></div>
    </div>
    ${organicOpportunityPanelMarkup()}
    ${gscPerformancePanelMarkup()}
    ${organicHistoryPanelMarkup()}
  `;
  return section;
}

function renderActiveTab(section, tabId) {
  section.querySelectorAll("[data-v2-organic-tab]").forEach((button) => {
    const active = button.dataset.v2OrganicTab === tabId;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  section.querySelectorAll("[data-v2-organic-panel]").forEach((panel) => {
    const active = panel.dataset.v2OrganicPanel === tabId;
    panel.hidden = !active;
    panel.classList.toggle("active", active);
  });
}

function setStatus(section, message, state = "info") {
  const status = section.querySelector("[data-v2-organic-status]");
  status.textContent = message;
  status.dataset.state = state;
}

function filtersFrom(section) {
  return Object.fromEntries([...section.querySelectorAll("[data-v2-organic-filter]")].map((field) => [field.dataset.v2OrganicFilter, field.value]));
}

function movementText(row) {
  const movement = formatOrganicMovement(row);
  if (movement.delta === null || movement.delta === 0) return movement.label;
  return movement.delta > 0 ? movement.label + " +" + movement.delta : movement.label + " " + movement.delta;
}

function featureText(features) {
  const rows = Array.isArray(features) ? features : [];
  if (!rows.length) return "—";
  const shown = rows.slice(0, 3).map((value) => value.replaceAll("_", " "));
  return shown.join(" · ") + (rows.length > 3 ? " +" + (rows.length - 3) : "");
}

export function mountOrganicIntelligence({ root, context, fetchImpl = globalThis.fetch, locationLike = globalThis.location } = {}) {
  const section = root?.querySelector?.(".v2-organic-workspace");
  if (!section || typeof fetchImpl !== "function") return () => {};

  const form = section.querySelector("[data-v2-organic-form]");
  const scopeControl = root.querySelector("[data-v2-organic-scope]");
  const keywordMarkets = section.querySelector('[data-v2-organic-filter="rowMarket"]');
  const changeMarkets = section.querySelector('[data-v2-organic-changes-filter="rowMarket"]');
  const supportsWorldwide = tab => ["overview", "keywords", "pages", "changes"].includes(tab);
  let activeTab = "overview";
  const target = section.querySelector("[data-v2-organic-target]");
  const depth = section.querySelector("[data-v2-organic-depth]");
  const allowPaid = section.querySelector("[data-v2-organic-allow-paid]");
  const run = section.querySelector("[data-v2-organic-run]");
  const body = section.querySelector("[data-v2-organic-body]");
  const previous = section.querySelector("[data-v2-organic-prev]");
  const next = section.querySelector("[data-v2-organic-next]");
  const pageLabel = section.querySelector("[data-v2-organic-page]");
  const countLabel = section.querySelector("[data-v2-organic-count]");
  const exportButtons = [...section.querySelectorAll("[data-v2-organic-export]")];
  const reportExportButtons = [...section.querySelectorAll("[data-v2-organic-report-export]")];
  const modeBadge = section.querySelector("[data-v2-organic-mode]");
  const pagesRun = section.querySelector("[data-v2-organic-pages-run]");
  const pagesBody = section.querySelector("[data-v2-organic-pages-body]");
  const pagesPrevious = section.querySelector("[data-v2-organic-pages-prev]");
  const pagesNext = section.querySelector("[data-v2-organic-pages-next]");
  const pagesPageLabel = section.querySelector("[data-v2-organic-pages-page]");
  const pagesCountLabel = section.querySelector("[data-v2-organic-pages-count]");
  const changesRun = section.querySelector("[data-v2-organic-changes-run]");
  const changesBody = section.querySelector("[data-v2-organic-changes-body]");
  const changesPrevious = section.querySelector("[data-v2-organic-changes-prev]");
  const changesNext = section.querySelector("[data-v2-organic-changes-next]");
  const changesPageLabel = section.querySelector("[data-v2-organic-changes-page]");
  const changesCountLabel = section.querySelector("[data-v2-organic-changes-count]");
  const changeWindow = section.querySelector("[data-v2-organic-change-window]");
  const competitorsRun = section.querySelector("[data-v2-organic-competitors-run]");
  const competitorsBody = section.querySelector("[data-v2-organic-competitors-body]");
  const competitorsPrevious = section.querySelector("[data-v2-organic-competitors-prev]");
  const competitorsNext = section.querySelector("[data-v2-organic-competitors-next]");
  const competitorsPageLabel = section.querySelector("[data-v2-organic-competitors-page]");
  const competitorsCountLabel = section.querySelector("[data-v2-organic-competitors-count]");
  const controller = new AbortController();
  const signal = controller.signal;
  const translateButton=section.querySelector("[data-v2-organic-translate]"),translateStatus=section.querySelector("[data-v2-organic-translate-status]");
  let translationLanguage=null,translatedRows=new Map(),translationGeneration=0,translationBusy=false;
  let rows = [];
  let pageRows = [];
  let changeRows = [];
  let competitorRows = [];
  let page = 1;
  let pagesPage = 1;
  let changesPage = 1;
  let competitorsPage = 1;
  let targetDirty = false;
  let reportScopeKey;
  let reportGeneration = 0;
  let keywordRequestPending = false;
  let keywordSnapshot = null;
  const keywordScopeLabel = section.querySelector("[data-v2-organic-keywords-scope]");
  const pendingReports = new Set();
  const loadedReports = new Set();
  const reportSnapshots = new Map();
  const reportLabels = Object.fromEntries(["pages", "changes", "competitors"].map(
    (name) => [name, section.querySelector(`[data-v2-organic-${name}-scope]`)],
  ));
  const defaultChangeWindow = changeWindow.textContent;
  const renderChangeSummary = (data) => {
    const summary = data?.change_summary?.aggregate ?? {};
    for (const key of ["new", "improved", "declined", "lost"]) {
      section.querySelector(`[data-v2-change-count="${key}"]`).textContent = number(summary[key]);
    }
    const from = data?.change_window?.previous_updated_at;
    const to = data?.change_window?.last_updated_at;
    changeWindow.textContent = from && to
      ? "Provider update: " + new Date(from).toLocaleDateString("zh-CN") + " → " + new Date(to).toLocaleDateString("zh-CN")
      : defaultChangeWindow;
  };

  const currentMode = () => organicTargetMode(target.value, context?.get?.()?.domain);
  const filteredKeywordRows = () => filterOrganicKeywordRows(rows, filtersFrom(section), currentMode());
  const currentPageRows = (filtered, pageNumber = page) => filtered.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE);
  const reportFilters = (tab) => Object.fromEntries(
    [...section.querySelectorAll(`[data-v2-organic-${tab}-filter]`)].map(field => [
      field.getAttribute(`data-v2-organic-${tab}-filter`), field.value,
    ]),
  );
  const updateReportCounts = (tab, element, loaded, matched) => {
    const snapshot = reportSnapshots.get(tab);
    const totalLabel = tab === "changes" ? "供应商匹配关键词" : "供应商匹配页面";
    element.textContent = snapshot
      ? `${totalLabel} ${number(snapshot.providerTotal)} · 已加载 ${number(loaded)} · 筛选匹配 ${number(matched)}`
      : "尚未加载样本";
    for (const button of reportExportButtons) {
      if (button.dataset.v2OrganicReportExport === tab) button.disabled = !snapshot || matched === 0;
    }
  };
  const syncMode = () => {
    const mode = currentMode();
    modeBadge.textContent = mode === "own" ? "OWN SITE" : "COMPETITOR RESEARCH";
    modeBadge.dataset.mode = mode;
    return mode;
  };

  const renderTable = () => {
    const mode = syncMode();
    const filtered = filteredKeywordRows();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (page > totalPages) page = totalPages;
    const visible = currentPageRows(filtered);
    body.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 11; cell.className = "v2-organic-empty";
      cell.textContent = rows.length ? "当前筛选条件下没有关键词。" : keywordSnapshot ? "本次查询未返回关键词。" : "尚未加载关键词。";
      row.append(cell); body.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr");
        const keywordCell = document.createElement("td"), keywordButton = document.createElement("button");
        keywordButton.type = "button"; keywordButton.className = "v2-organic-keyword"; keywordButton.textContent = item.keyword || "—"; keywordButton.dataset.v2OrganicKeyword = item.keyword || ""; keywordCell.append(keywordButton);const translated=translatedRows.get(item.keyword);if(translated){const zh=document.createElement("div");zh.className="v2-organic-translation";zh.style.cssText="font-size:12px;opacity:.78;margin-top:4px;white-space:normal;overflow-wrap:anywhere";zh.textContent=translated;keywordCell.append(zh);}
        if (keywordSnapshot?.market?.scope === "worldwide") {
          keywordButton.title = "仅带入关键词，研究市场请在关键词研究页确认";
        }
        appendRowMarket(keywordCell, item, keywordSnapshot);
        const intentCell = document.createElement("td"); intentCell.textContent = item.intent?.primary || "—";
        const positionCell = document.createElement("td"); positionCell.textContent = number(item.position);
        const movementCell = document.createElement("td"), movement = formatOrganicMovement(item); movementCell.textContent = movementText(item); movementCell.dataset.movement = movement.code;
        const trafficCell = document.createElement("td"); trafficCell.textContent = number(item.estimated_traffic);
        const volumeCell = document.createElement("td"); volumeCell.textContent = number(item.search_volume);
        const kdCell = document.createElement("td"); kdCell.textContent = number(item.keyword_difficulty);
        const cpcCell = document.createElement("td"); cpcCell.textContent = money(item.cpc_usd);
        const urlCell = document.createElement("td");
        if (item.ranking_url) { const link = document.createElement("a"); link.href = item.ranking_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.className = "v2-organic-url"; link.textContent = item.relative_url || item.ranking_url; urlCell.append(link); } else urlCell.textContent = "—";
        const featuresCell = document.createElement("td"); featuresCell.className = "v2-organic-features"; featuresCell.textContent = featureText(item.serp_features);
        const actionCell = document.createElement("td"), action = classifyOrganicKeywordAction(item, { mode }), badge = document.createElement("span"); badge.className = "v2-organic-action"; badge.dataset.action = action.code; badge.textContent = action.label; badge.title = action.reason; actionCell.append(badge);
        row.append(keywordCell, intentCell, positionCell, movementCell, trafficCell, volumeCell, kdCell, cpcCell, urlCell, featuresCell, actionCell); body.append(row);
      });
    }
    countLabel.textContent = keywordSnapshot
      ? "供应商匹配关键词 " + number(keywordSnapshot.providerTotal) + " · 已加载 " + number(rows.length) + " · 筛选匹配 " + number(filtered.length)
      : "尚未加载样本";
    pageLabel.textContent = "Page " + page + " / " + totalPages;
    previous.disabled = page <= 1; next.disabled = page >= totalPages;
    for (const button of exportButtons) button.disabled = !keywordSnapshot || !visible.length;
    if(translateButton)translateButton.disabled=translationBusy||!translationLanguage||!visible.some(x=>typeof x.keyword==="string"&&x.keyword.trim());
  };

  const renderPages = () => {
    const mode = syncMode();
    const filtered = filterOrganicPageRows(pageRows, reportFilters("pages"), mode);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (pagesPage > totalPages) pagesPage = totalPages;
    const visible = currentPageRows(filtered, pagesPage);
    pagesBody.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 11; cell.className = "v2-organic-empty";
      cell.textContent = pageRows.length ? "当前筛选条件下没有页面。" : loadedReports.has("pages") ? "本次查询未返回页面。" : "尚未加载 Top Pages。";
      row.append(cell); pagesBody.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr");
        const pageCell = document.createElement("td"), link = document.createElement("a");
        link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.className = "v2-organic-url v2-organic-page-url"; link.textContent = item.relative_url || item.url; pageCell.append(link);
        const trafficCell = document.createElement("td"); trafficCell.textContent = number(item.organic_traffic);
        const keywordsCell = document.createElement("td"), keywordsButton = document.createElement("button");
        keywordsButton.type = "button"; keywordsButton.className = "v2-organic-page-keywords"; keywordsButton.dataset.v2OrganicPageUrl = item.url; keywordsButton.textContent = number(item.organic_keywords); keywordsButton.title = "查看这个页面排名的 Organic Keywords"; keywordsCell.append(keywordsButton);
        const positions = item.positions ?? {}, changes = item.changes ?? {};
        const cells = [positions.top_3, positions.top_10, positions.top_20, changes.new, changes.up, changes.down, changes.lost].map((value) => { const cell = document.createElement("td"); cell.textContent = number(value); return cell; });
        const actionCell = document.createElement("td"), action = classifyOrganicPageAction(item, { mode }), badge = document.createElement("span");
        badge.className = "v2-organic-action"; badge.dataset.action = action.code; badge.textContent = action.label; badge.title = action.reason; actionCell.append(badge);
        row.append(pageCell, trafficCell, keywordsCell, ...cells, actionCell); pagesBody.append(row);
      });
    }
    updateReportCounts("pages", pagesCountLabel, pageRows.length, filtered.length);
    pagesPageLabel.textContent = "Page " + pagesPage + " / " + totalPages;
    pagesPrevious.disabled = pagesPage <= 1; pagesNext.disabled = pagesPage >= totalPages;
  };

  const renderChanges = () => {
    const mode = syncMode();
    const filtered = filterOrganicChangeRows(changeRows, reportFilters("changes"), mode);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (changesPage > totalPages) changesPage = totalPages;
    const visible = currentPageRows(filtered, changesPage);
    changesBody.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 9; cell.className = "v2-organic-empty";
      cell.textContent = changeRows.length ? "当前筛选条件下没有排名变化。" : loadedReports.has("changes") ? "本次查询未返回排名变化。" : "尚未加载 Position Changes。";
      row.append(cell); changesBody.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr"), classification = item.change?.code ? item.change : classifyOrganicPositionChange(item);
        const keywordCell = document.createElement("td"); keywordCell.textContent = item.keyword || "—"; keywordCell.className = "v2-organic-change-keyword";
        appendRowMarket(keywordCell, item, reportSnapshots.get("changes"));
        const changeCell = document.createElement("td"); changeCell.textContent = classification.label; changeCell.dataset.movement = classification.code === "improved" ? "up" : classification.code === "declined" ? "down" : classification.code;
        const positionCell = document.createElement("td"); positionCell.textContent = number(item.position);
        const absoluteCell = document.createElement("td");
        const delta = formatOrganicMovement(item).delta;
        absoluteCell.textContent = classification.code === "lost"
          ? (finite(item.movement?.previous_absolute_position) === null ? "Lost" : "Lost from #" + number(item.movement.previous_absolute_position))
          : delta === null ? "—" : delta > 0 ? "+" + number(delta) : number(delta);
        const volumeCell = document.createElement("td"); volumeCell.textContent = number(item.search_volume);
        const kdCell = document.createElement("td"); kdCell.textContent = number(item.keyword_difficulty);
        const trafficCell = document.createElement("td"); trafficCell.textContent = number(item.estimated_traffic);
        const urlCell = document.createElement("td");
        if (item.ranking_url) { const link = document.createElement("a"); link.href = item.ranking_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.className = "v2-organic-url"; link.textContent = item.relative_url || item.ranking_url; urlCell.append(link); } else urlCell.textContent = "—";
        const actionCell = document.createElement("td"), action = classifyOrganicKeywordAction(item, { mode }), badge = document.createElement("span");
        badge.className = "v2-organic-action"; badge.dataset.action = action.code; badge.textContent = action.label; badge.title = action.reason; actionCell.append(badge);
        row.append(keywordCell, changeCell, positionCell, absoluteCell, volumeCell, kdCell, trafficCell, urlCell, actionCell); changesBody.append(row);
      });
    }
    updateReportCounts("changes", changesCountLabel, changeRows.length, filtered.length);
    changesPageLabel.textContent = "Page " + changesPage + " / " + totalPages;
    changesPrevious.disabled = changesPage <= 1; changesNext.disabled = changesPage >= totalPages;
  };

  const renderCompetitors = () => {
    const filters = Object.fromEntries([...section.querySelectorAll("[data-v2-organic-competitors-filter]")].map((field) => [field.dataset.v2OrganicCompetitorsFilter, field.value]));
    const filtered = filterOrganicCompetitorRows(competitorRows, filters);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (competitorsPage > totalPages) competitorsPage = totalPages;
    const visible = filtered.slice((competitorsPage - 1) * PAGE_SIZE, competitorsPage * PAGE_SIZE);
    competitorsBody.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 10; cell.className = "v2-organic-empty";
      cell.textContent = competitorRows.length ? "当前筛选条件下没有竞争对手。" : loadedReports.has("competitors") ? "本次查询未返回竞争对手。" : "尚未发现 Organic Competitors。";
      row.append(cell); competitorsBody.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr");
        const domainCell = document.createElement("td"), domain = document.createElement("button");
        domain.type = "button"; domain.className = "v2-organic-competitor-domain"; domain.dataset.v2OrganicCompetitorDomain = item.domain; domain.textContent = item.domain; domainCell.append(domain);
        const similarityCell = document.createElement("td"); similarityCell.textContent = finite(item.relevance?.keyword_similarity_percent) === null ? "—" : number(item.relevance.keyword_similarity_percent) + "%";
        const sharedCell = document.createElement("td"); sharedCell.textContent = number(item.shared_keywords);
        const yourCoverageCell = document.createElement("td"); yourCoverageCell.textContent = finite(item.relevance?.your_coverage_percent) === null ? "—" : number(item.relevance.your_coverage_percent) + "%";
        const theirOverlapCell = document.createElement("td"); theirOverlapCell.textContent = finite(item.relevance?.their_overlap_percent) === null ? "—" : number(item.relevance.their_overlap_percent) + "%";
        const keywordsCell = document.createElement("td"); keywordsCell.textContent = number(item.organic_keywords);
        const trafficCell = document.createElement("td"); trafficCell.textContent = number(item.organic_traffic);
        const avgCell = document.createElement("td"); avgCell.textContent = number(item.avg_position);
        const typeCell = document.createElement("td"), type = document.createElement("span");
        type.className = "v2-organic-competitor-type"; type.dataset.type = item.business_competitor ? "business" : "seo"; type.textContent = item.business_competitor ? "Business + SEO" : "SEO"; typeCell.append(type);
        const actionsCell = document.createElement("td"), actions = document.createElement("div"); actions.className = "v2-organic-competitor-actions";
        const analyze = document.createElement("button"); analyze.type = "button"; analyze.dataset.v2AnalyzeCompetitor = item.domain; analyze.textContent = "Analyze";
        const gap = document.createElement("button"); gap.type = "button"; gap.dataset.v2CompetitorGap = item.domain; gap.textContent = "Keyword Gap";
        actions.append(analyze,gap); actionsCell.append(actions);
        row.append(domainCell,similarityCell,sharedCell,yourCoverageCell,theirOverlapCell,keywordsCell,trafficCell,avgCell,typeCell,actionsCell); competitorsBody.append(row);
      });
    }
    competitorsCountLabel.textContent = filtered.length + " / " + competitorRows.length + " rows";
    competitorsPageLabel.textContent = "Page " + competitorsPage + " / " + totalPages;
    competitorsPrevious.disabled = competitorsPage <= 1; competitorsNext.disabled = competitorsPage >= totalPages;
  };

  const liveUsage = meta => {
    const cost = finite(meta?.actual_cost_usd);
    const fee = cost === null ? "费用待核对" : "$" + cost;
    return "实际 API 费用 " + fee + " · 供应商请求 " + number(meta?.provider_requests) + " 次";
  };

  const reportScopeText = (targetValue, market, meta) => {
    const source = meta?.cached === true ? "DataForSEO · 7-day cache" : meta?.cached === false ? "DataForSEO live" : "数据来源未确认";
    return [targetValue, market.location_name || market.location_code, market.language_name || market.language_code, source].filter(Boolean).join(" · ");
  };

  const renderOverview = (data, meta, market) => {
    const organic = data?.organic ?? {}, positions = organic.positions ?? {};
    const values = { keywords:number(organic.ranked_keywords), traffic:number(organic.estimated_monthly_traffic), value:money(organic.estimated_paid_traffic_cost_usd), top3:number(positions.top_3), top10:number(positions.top_10), top20:number(positions.top_20) };
    Object.entries(values).forEach(([key,value]) => { const element = section.querySelector('[data-v2-organic-metric="' + key + '"]'); if (element) element.textContent = value; });
    const scope = data ? reportScopeText(data.target, market, meta) : "尚未加载关键词。";
    const capturedAt = meta?.cached_at ?? data?.generated_at;
    const timeLabel = capturedAt ? " · 快照 " + capturedAt : "";
    keywordScopeLabel.textContent = scope + timeLabel;
    const update = data?.update_window?.last_updated_at ? " · SERP updated " + new Date(data.update_window.last_updated_at).toLocaleDateString("zh-CN") : "";
    const missingPositions = data && [positions.top_3, positions.top_10, positions.top_20].some(value => value == null)
      ? " · 部分累计排名缺少完整区间"
      : "";
    section.querySelector("[data-v2-organic-summary]").textContent = data
      ? [scope, "Depth " + (meta?.requested_depth ?? data.depth ?? "—"), "Returned " + (data.returned_count ?? rows.length), "Provider total " + number(data.provider_total_count)].join(" · ") + timeLabel + update + missingPositions
      : "尚未加载 Organic Intelligence。";
  };

  const syncReportScope = () => {
    const profile = context?.get?.();
    const mode = supportsWorldwide(activeTab) ? scopeControl?.value || "market" : "local";
    const worldwide = mode === "worldwide";
    if (scopeControl && root.dataset.v2ExplorerMode !== mode) {
      root.dataset.v2ExplorerMode = mode;
      section.querySelector("[data-v2-organic-scope-note]").textContent = worldwide
        ? "全球范围覆盖 DataForSEO 收录的地区和语种。深度限制返回条数，同一关键词可能出现在多个市场。"
        : mode === "local"
          ? "竞品和历史趋势使用顶部所选市场。机会和 GSC 按各自面板的范围分析。"
          : "关键词、热门页面和排名变化使用顶部所选的国家或地区及语种。";
    }
    const market = worldwide ? { scope: "worldwide", location_name: "全球", language_name: "所有语种" } : profile;
    const request = {
      target: target.value.trim(),
      depth: Number(depth.value),
      ...(worldwide ? { scope: "worldwide" } : {
        location_code: market?.location_code, language_code: market?.language_code,
      }),
    };
    const key = JSON.stringify([profile?.domain, request]);
    if (key !== reportScopeKey) {
      reportScopeKey = key;
      reportGeneration++;
      allowPaid.checked = false;
      resetRowMarkets(keywordMarkets, []);
      resetRowMarkets(changeMarkets, []);
      const invalidated = keywordSnapshot || keywordRequestPending || loadedReports.size || pendingReports.size;
      if (keywordSnapshot || keywordRequestPending) {
        keywordSnapshot = null;
        rows = [];
        page = 1;
        translationGeneration++;
        translationLanguage = null;
        translatedRows.clear();
        renderOverview(null);
        renderTable();
      }
      if (loadedReports.size) {
        loadedReports.clear();
        reportSnapshots.clear();
        pageRows = [];
        changeRows = [];
        competitorRows = [];
        pagesPage = changesPage = competitorsPage = 1;
        for (const label of Object.values(reportLabels)) label.textContent = "";
        renderChangeSummary();
        renderPages();
        renderChanges();
        renderCompetitors();
      }
      if (translateStatus) translateStatus.textContent = worldwide
        ? "全球结果可能包含多种语言。请切换到单一市场后再翻译。"
        : "请先加载当前市场的关键词。";
      setStatus(section, invalidated
        ? "查询范围已改变，请重新加载报表。若之前授权实时查询，请核对费用记录。"
        : "优先读取 7 天缓存。未勾选付费确认时，不会发起实时分析。", "info");
    }
    return { market, request };
  };

  const activateTab = (workspace, tabId) => {
    if (activeTab !== tabId) allowPaid.checked = false;
    activeTab = tabId;
    syncReportScope();
    renderActiveTab(workspace, tabId);
  };
  const openMarketReport = (workspace, tabId) => {
    if (scopeControl && supportsWorldwide(tabId)) scopeControl.value = "market";
    activateTab(workspace, tabId);
  };
  const hasScope = request => request.scope === "worldwide" || (request.location_code && request.language_code);
  const matchesScope = (request, data) => (request.scope === "worldwide") === (data?.scope === "worldwide");

  const loadReport = async ({ tab, label, endpoint, button, domainOnly, includeDepth, render }) => {
    const { market, request } = syncReportScope();
    const reportTarget = domainOnly ? hostnameForTarget(request.target) : request.target;
    if (pendingReports.has(tab) || !hasScope(request) || !reportTarget || (tab === "competitors" && request.scope === "worldwide")) return;
    const generation = reportGeneration;
    const allowLive = allowPaid.checked;
    allowPaid.checked = false;
    pendingReports.add(tab);
    button.disabled = true;
    setStatus(section, `正在检查 ${label} 的兼容缓存…`, "info");
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          target: reportTarget,
          ...(request.scope === "worldwide" ? { scope: "worldwide" } : {
            location_code: request.location_code, language_code: request.language_code,
          }),
          ...(includeDepth ? { depth: request.depth } : {}),
          allow_live_request: allowLive,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (signal.aborted) return;
      syncReportScope();
      if (generation !== reportGeneration) return;
      if (response.status === 409 && payload.error?.code === "LIVE_REQUEST_CONFIRMATION_REQUIRED") {
        setStatus(section, organicReportCacheMissMessage(label, includeDepth ? request.depth : null), "warning");
        return;
      }
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message || `${label} 查询失败`);
      if (!matchesScope(request, payload.data)) throw new Error("报表范围不匹配，已停止显示。请核对费用记录。");
      loadedReports.add(tab);
      const capturedAt = payload.meta?.cached_at ?? payload.data?.generated_at ?? null;
      if (includeDepth) {
        reportSnapshots.set(tab, {
          target: reportTarget,
          market,
          source: payload.meta?.cached === true ? "dataforseo_cache" : payload.meta?.cached === false ? "dataforseo_live" : null,
          capturedAt,
          depth: request.depth,
          cacheDepth: payload.meta?.cached === true ? payload.meta.cached_from_depth : null,
          providerTotal: payload.data?.provider_total_count,
          changeWindow: payload.data?.change_window,
        });
      }
      reportLabels[tab].textContent = reportScopeText(reportTarget, market, payload.meta) +
        (includeDepth && capturedAt ? " · 快照 " + capturedAt : "");
      render(payload.data);
      activateTab(section, tab);
      setStatus(section, payload.meta?.cached ? `${label} 已读取：缓存命中，本次费用 $0。`
        : `${label} 已更新 · ${liveUsage(payload.meta)}`, "success");
    } catch (error) {
      if (!signal.aborted && generation === reportGeneration) setStatus(section, error?.message || `${label} 查询失败`, "error");
    } finally {
      pendingReports.delete(tab);
      button.disabled = false;
    }
  };

  const load = async () => {
    const { market, request } = syncReportScope();
    if (keywordRequestPending || !hasScope(request) || !request.target) return;
    if (!supportsWorldwide(activeTab) && scopeControl) scopeControl.value = "market";
    const generation = reportGeneration;
    const allowLive = allowPaid.checked;
    allowPaid.checked = false;
    keywordRequestPending = true;
    run.disabled = true; setStatus(section, "正在检查兼容的 7 天缓存…", "info");
    try {
      const response = await fetchImpl(ENDPOINT, { method:"POST", headers:{"content-type":"application/json",accept:"application/json"}, body:JSON.stringify({ ...request, allow_live_request:allowLive }) });
      const payload = await response.json().catch(() => ({}));
      if (signal.aborted) return;
      syncReportScope();
      if (generation !== reportGeneration) return;
      if (response.status === 409 && payload?.error?.code === "LIVE_REQUEST_CONFIRMATION_REQUIRED") { setStatus(section, organicReportCacheMissMessage("Organic Keywords", request.depth), "warning"); return; }
      if (!response.ok || !payload.ok) throw new Error(payload?.error?.message || "Organic Keywords 查询失败");
      if (!matchesScope(request, payload.data)) throw new Error("关键词范围不匹配，已停止显示。请核对费用记录。");
      translationGeneration++;
      translatedRows.clear();
      translationLanguage = market.language_code ?? null;
      if (translateStatus) translateStatus.textContent = translationLanguage
        ? "源语言按本次查询市场选择：" + translationLanguage + "。点击发送当前页关键词给 Globalso（可能有外部服务费用，需授权）。"
        : "批量翻译需选择单一市场。点击关键词仅带入词条，请在关键词研究页确认市场。";
      rows = Array.isArray(payload.data?.items) ? payload.data.items : [];
      keywordSnapshot = {
        target: payload.data?.target || request.target,
        market,
        source: payload.meta?.cached === true ? "dataforseo_cache" : payload.meta?.cached === false ? "dataforseo_live" : null,
        capturedAt: payload.meta?.cached_at ?? payload.data?.generated_at,
        depth: request.depth,
        cacheDepth: payload.meta?.cached === true ? payload.meta.cached_from_depth : null,
        providerTotal: payload.data?.provider_total_count,
      };
      page = 1;
      resetRowMarkets(keywordMarkets, rows, market);
      renderOverview(payload.data, payload.meta, market);
      renderTable();
      activateTab(section, "keywords");
      setStatus(section, payload.meta?.cached ? "Organic Keywords 已读取：缓存命中，本次费用 $0。" : "Organic Keywords 已更新 · " + liveUsage(payload.meta) + " · 结果缓存 7 天。", "success");
    } catch (error) {
      if (!signal.aborted && generation === reportGeneration) setStatus(section, error?.message || "Organic Keywords 查询失败", "error");
    } finally {
      keywordRequestPending = false;
      run.disabled = false;
    }
  };

  const opportunityCleanup = mountOrganicOpportunityTab({
    section,
    target,
    context,
    fetchImpl,
    signal,
    activateTab: openMarketReport,
    setStatus: (message, state) => setStatus(section, message, state),
  });

  const gscCleanup = mountGscPerformanceTab({
    section,
    target,
    context,
    fetchImpl,
    locationLike,
    signal,
    activateTab,
  });

  const historyCleanup = mountOrganicHistoryTab({
    section,
    target,
    allowPaid,
    context,
    fetchImpl,
    signal,
    activateTab,
    setStatus: (message, state) => setStatus(section, message, state),
  });

  form.addEventListener("submit",(event)=>{event.preventDefault();load();},{signal});
  target.addEventListener("input",()=>{targetDirty=true;syncMode();syncReportScope();},{signal});
  depth.addEventListener("change",syncReportScope,{signal});
  scopeControl?.addEventListener("change", syncReportScope, { signal });
  section.querySelectorAll("[data-v2-organic-tab]").forEach((button)=>button.addEventListener("click",()=>activateTab(section,button.dataset.v2OrganicTab),{signal}));
  section.querySelectorAll("[data-v2-organic-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{page=1;renderTable();},{signal}));
  section.querySelectorAll("[data-v2-organic-pages-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{pagesPage=1;renderPages();},{signal}));
  section.querySelectorAll("[data-v2-organic-changes-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{changesPage=1;renderChanges();},{signal}));
  section.querySelectorAll("[data-v2-organic-competitors-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{competitorsPage=1;renderCompetitors();},{signal}));
  competitorsRun.addEventListener("click", () => loadReport({
    tab: "competitors", label: "Organic Competitors", endpoint: COMPETITORS_ENDPOINT, button: competitorsRun, domainOnly: true,
    render(data) {
      competitorRows = Array.isArray(data?.competitors) ? data.competitors : [];
      competitorsPage = 1;
      renderCompetitors();
    },
  }), { signal });
  competitorsPrevious.addEventListener("click",()=>{if(competitorsPage>1){competitorsPage-=1;renderCompetitors();}},{signal});
  competitorsNext.addEventListener("click",()=>{competitorsPage+=1;renderCompetitors();},{signal});
  competitorsBody.addEventListener("click",(event)=>{
    const analyze=event.target.closest("[data-v2-analyze-competitor]");
    if(analyze){target.value=analyze.dataset.v2AnalyzeCompetitor;targetDirty=true;syncMode();openMarketReport(section,"keywords");load();return;}
    const gap=event.target.closest("[data-v2-competitor-gap]");
    if(gap){const input=root.querySelector("#gapCompetitorDomain");if(input)input.value=gap.dataset.v2CompetitorGap;const gapTab=root.querySelector('[data-v2-competitor-tab="gap"]');gapTab?.click?.();if(locationLike)locationLike.hash="competitors";}
  },{signal});
  section.querySelectorAll("[data-v2-change-card]").forEach((button)=>button.addEventListener("click",()=>{const select=section.querySelector('[data-v2-organic-changes-filter="change"]');if(select){select.value=select.value===button.dataset.v2ChangeCard?"":button.dataset.v2ChangeCard;changesPage=1;renderChanges();}},{signal}));
  changesRun.addEventListener("click", () => loadReport({
    tab: "changes", label: "Position Changes", endpoint: CHANGES_ENDPOINT, button: changesRun, includeDepth: true,
    render(data) {
      changeRows = Array.isArray(data?.items) ? data.items : [];
      resetRowMarkets(changeMarkets, changeRows, reportSnapshots.get("changes")?.market);
      changesPage = 1;
      renderChangeSummary(data);
      renderChanges();
    },
  }), { signal });
  changesPrevious.addEventListener("click",()=>{if(changesPage>1){changesPage-=1;renderChanges();}},{signal});
  changesNext.addEventListener("click",()=>{changesPage+=1;renderChanges();},{signal});
  pagesRun.addEventListener("click", () => loadReport({
    tab: "pages", label: "Top Pages", endpoint: PAGES_ENDPOINT, button: pagesRun, domainOnly: true, includeDepth: true,
    render(data) {
      pageRows = Array.isArray(data?.items) ? data.items : [];
      pagesPage = 1;
      renderPages();
    },
  }), { signal });
  pagesPrevious.addEventListener("click",()=>{if(pagesPage>1){pagesPage-=1;renderPages();}},{signal});
  pagesNext.addEventListener("click",()=>{pagesPage+=1;renderPages();},{signal});
  pagesBody.addEventListener("click",(event)=>{const button=event.target.closest("[data-v2-organic-page-url]");if(!button)return;target.value=button.dataset.v2OrganicPageUrl;targetDirty=true;syncMode();activateTab(section,"keywords");load();},{signal});
  const downloadCsv = (csv, filename) => {
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = section.ownerDocument.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  for (const button of exportButtons) button.addEventListener("click", () => {
    syncReportScope();
    if (!keywordSnapshot) return;
    const scope = button.dataset.v2OrganicExport;
    const filtered = filteredKeywordRows();
    const currentPage = scope === "current_page";
    const exported = currentPage ? currentPageRows(filtered) : filtered;
    if (!exported.length) return;
    const csv = organicKeywordCsv(exported, {
      ...keywordSnapshot, scope, page: currentPage ? page : null,
      loadedCount: rows.length, matchCount: filtered.length,
    });
    downloadCsv(csv, currentPage ? `organic-keywords-page-${page}.csv` : "organic-keywords-loaded-matches.csv");
  }, { signal });
  for (const button of reportExportButtons) button.addEventListener("click", () => {
    syncReportScope();
    const tab = button.dataset.v2OrganicReportExport;
    const snapshot = reportSnapshots.get(tab);
    if (!snapshot) return;
    const isPages = tab === "pages";
    const sourceRows = isPages ? pageRows : changeRows;
    const pageNumber = isPages ? pagesPage : changesPage;
    const filters = reportFilters(tab);
    const filterRows = isPages ? filterOrganicPageRows : filterOrganicChangeRows;
    const filtered = filterRows(sourceRows, filters, currentMode());
    const scope = button.dataset.exportScope;
    const currentPage = scope === "current_page";
    const exported = currentPage ? currentPageRows(filtered, pageNumber) : filtered;
    if (!exported.length) return;
    const toCsv = isPages ? organicPagesCsv : organicChangesCsv;
    const csv = toCsv(exported, {
      ...snapshot, scope, page: currentPage ? pageNumber : null, sort: filters.sort || "provider",
      loadedCount: sourceRows.length, matchCount: filtered.length,
    });
    const report = isPages ? "top-pages" : "position-changes";
    downloadCsv(csv, currentPage ? `${report}-page-${pageNumber}.csv` : `${report}-loaded-matches.csv`);
  }, { signal });

  translateButton?.addEventListener("click",async()=>{
    if(translationBusy||!translationLanguage)return;
    const texts=[...new Set(currentPageRows(filteredKeywordRows()).map(x=>x.keyword).filter(x=>typeof x==="string"&&x.trim()))];
    if(!texts.length)return;
    const gen=translationGeneration,language=translationLanguage;translationBusy=true;renderTable();
    try{if(translateStatus)translateStatus.textContent="正在请求翻译…";const r=await fetchImpl("/api/v2/translation",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({texts,source_language:language,allow_provider_request:true})});const p=await r.json();if(gen!==translationGeneration||signal.aborted)return;if(!r.ok||!p.ok)throw Error(p.error?.message??"翻译失败");for(const x of p.data.translations??[])if(texts.includes(x.text)&&typeof x.translation==="string")translatedRows.set(x.text,x.translation);if(translateStatus)translateStatus.textContent=(p.meta.cached?"缓存命中":"请求 "+p.meta.provider_requests+" 次")+" · 提交字符 "+p.meta.submitted_characters+" · 翻译仅供阅读";
    }catch(e){if(gen===translationGeneration&&translateStatus)translateStatus.textContent=e.message;}finally{translationBusy=false;if(!signal.aborted)renderTable();}
  },{signal});
  previous.addEventListener("click",()=>{if(page>1){page-=1;renderTable();}},{signal});
  next.addEventListener("click",()=>{page+=1;renderTable();},{signal});
  body.addEventListener("click",(event)=>{const button=event.target.closest("[data-v2-organic-keyword]");if(!button)return;const input=root.querySelector("#keyword");if(input){input.value=button.dataset.v2OrganicKeyword;input.dispatchEvent(new Event("input",{bubbles:true}));}if(locationLike)locationLike.hash="keywords";},{signal});

  const unsubscribe = context?.subscribe?.((market)=>{if(!targetDirty || !target.value.trim()){target.value=market?.domain || "";targetDirty=false;}syncMode();syncReportScope();}) ?? (()=>{});
  syncReportScope();
  renderTable();
  renderPages();
  renderChanges();
  renderCompetitors();
  return ()=>{gscCleanup();opportunityCleanup();historyCleanup();unsubscribe();controller.abort();};
}
