import { classifyOrganicKeywordAction } from "../src/v2/intelligence/organic-keyword-actions.js";
import { classifyOrganicPageAction } from "../src/v2/intelligence/organic-page-actions.js";
import { buildOrganicPositionChanges, classifyOrganicPositionChange } from "../src/v2/organic/organic-position-changes.js";
import { mountOrganicHistoryTab, organicHistoryPanelMarkup } from "./v2-organic-history-ui.js";
import { mountOrganicOpportunityTab, organicOpportunityPanelMarkup } from "./v2-organic-opportunity-ui.js";
import { mountGscPerformanceTab, gscPerformancePanelMarkup } from "./v2-gsc-intelligence-ui.js";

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

export function summarizeCachedRankingPages(items, domain) {
  const pages = new Map();
  for (const item of items) {
    if (!item?.keyword || !item.ranking_url || hostnameForTarget(item.ranking_url) !== domain) continue;
    let url;
    try { url = new URL(item.ranking_url); } catch { continue; }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    url.hash = "";
    if (!pages.has(url.href)) {
      pages.set(url.href, {
        url: url.href, relative_url: url.pathname + url.search,
        organic_keywords: 0, organic_traffic: null,
        positions: { top_3: 0, top_10: 0, top_20: 0 },
        changes: { new: 0, up: 0, down: 0, lost: 0 },
        keywords: new Set(),
      });
    }
    const page = pages.get(url.href);
    const keyword = item.keyword.trim().toLowerCase();
    if (!keyword || page.keywords.has(keyword)) continue;
    page.keywords.add(keyword);
    page.organic_keywords += 1;
    const traffic = finite(item.estimated_traffic);
    if (traffic !== null) page.organic_traffic = (page.organic_traffic ?? 0) + traffic;
    const position = finite(item.position);
    if (position !== null && position > 0) {
      if (position <= 3) page.positions.top_3 += 1;
      if (position <= 10) page.positions.top_10 += 1;
      if (position <= 20) page.positions.top_20 += 1;
    }
    const change = formatOrganicMovement(item).code;
    if (Object.hasOwn(page.changes, change)) page.changes[change] += 1;
  }
  return [...pages.values()]
    .map(({ keywords, ...page }) => page)
    .sort((a, b) => (b.organic_traffic ?? -1) - (a.organic_traffic ?? -1) || b.organic_keywords - a.organic_keywords);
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

export function filterOrganicKeywordRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const movement = String(filters.movement ?? "");
  const intent = String(filters.intent ?? "");
  const action = String(filters.action ?? "");
  const minVolume = filters.minVolume === "" || filters.minVolume == null ? null : finite(filters.minVolume);
  const maxKd = filters.maxKd === "" || filters.maxKd == null ? null : finite(filters.maxKd);

  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.keyword ?? "").toLowerCase().includes(query) && !String(row.ranking_url ?? "").toLowerCase().includes(query)) return false;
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

export function filterOrganicPageRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const action = String(filters.action ?? "");
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.relative_url ?? row.url ?? "").toLowerCase().includes(query)) return false;
    if (action && classifyOrganicPageAction(row, { mode }).code !== action) return false;
    return true;
  });
}

export function filterOrganicChangeRows(rows, filters = {}, mode = "own") {
  const query = String(filters.query ?? "").trim().toLowerCase();
  const change = String(filters.change ?? "");
  const action = String(filters.action ?? "");
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (query && !String(row.keyword ?? "").toLowerCase().includes(query) && !String(row.ranking_url ?? "").toLowerCase().includes(query)) return false;
    const classification = row.change?.code ? row.change : classifyOrganicPositionChange(row);
    if (change && classification.code !== change) return false;
    if (action && classifyOrganicKeywordAction(row, { mode }).code !== action) return false;
    return true;
  });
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
        <p>从网站或单个页面进入自然搜索关键词，先复用 7 天缓存，再由 Cost Guard 明确确认实时 DataForSEO 请求。</p>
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
      <div class="v2-organic-filterbar">
        <input type="search" placeholder="搜索关键词或 Ranking URL" data-v2-organic-filter="query">
        <select data-v2-organic-filter="position"><option value="">All positions</option><option value="top3">Top 3</option><option value="4-10">4–10</option><option value="11-20">11–20</option><option value="21-50">21–50</option><option value="51-100">51–100</option></select>
        <select data-v2-organic-filter="movement"><option value="">All movement</option><option value="new">New</option><option value="up">Improved</option><option value="down">Declined</option><option value="lost">Lost</option><option value="stable">Stable</option></select>
        <select data-v2-organic-filter="intent"><option value="">All intent</option><option value="informational">Informational</option><option value="commercial">Commercial</option><option value="transactional">Transactional</option><option value="navigational">Navigational</option></select>
        <input type="number" min="0" step="1" placeholder="Min volume" data-v2-organic-filter="minVolume">
        <input type="number" min="0" max="100" step="1" placeholder="Max KD" data-v2-organic-filter="maxKd">
        <select data-v2-organic-filter="action"><option value="">All actions</option><option value="protect">Protect</option><option value="quick_win">Quick Win</option><option value="recover">Recover</option><option value="reclaim">Reclaim</option><option value="improve">Improve</option><option value="monitor">Monitor</option><option value="study_winner">Study Winner</option><option value="study_gain">Study Gain</option><option value="competitor_weakness">Competitor Weakness</option><option value="gap_opportunity">Gap Opportunity</option><option value="study">Study</option></select>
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
      <div class="v2-organic-status" data-v2-organic-report-status="pages" role="status"></div>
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
      <div class="v2-organic-status" data-v2-organic-report-status="changes" role="status"></div>
      <div class="v2-organic-change-cards">
        <button type="button" data-v2-change-card="new"><span>New</span><b data-v2-change-count="new">—</b></button>
        <button type="button" data-v2-change-card="improved"><span>Improved</span><b data-v2-change-count="improved">—</b></button>
        <button type="button" data-v2-change-card="declined"><span>Declined</span><b data-v2-change-count="declined">—</b></button>
        <button type="button" data-v2-change-card="lost"><span>Lost</span><b data-v2-change-count="lost">—</b></button>
      </div>
      <div class="v2-organic-pages-filters">
        <input type="search" placeholder="Filter keyword or URL" data-v2-organic-changes-filter="query">
        <select data-v2-organic-changes-filter="change"><option value="">All changes</option><option value="new">New</option><option value="improved">Improved</option><option value="declined">Declined</option><option value="lost">Lost</option><option value="stable">Stable</option></select>
        <select data-v2-organic-changes-filter="action"><option value="">All actions</option><option value="protect">Protect</option><option value="quick_win">Quick Win</option><option value="recover">Recover</option><option value="reclaim">Reclaim</option><option value="improve">Improve</option><option value="monitor">Monitor</option><option value="study_winner">Study Winner</option><option value="study_gain">Study Gain</option><option value="competitor_weakness">Competitor Weakness</option><option value="gap_opportunity">Gap Opportunity</option><option value="study">Study</option></select>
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
      <div class="v2-organic-status" data-v2-organic-report-status="competitors" role="status"></div>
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

function activateTab(section, tabId) {
  const status = section.querySelector("[data-v2-organic-status]");
  if (status) status.hidden = ["pages", "changes", "competitors"].includes(tabId);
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
  const target = section.querySelector("[data-v2-organic-target]");
  const depth = section.querySelector("[data-v2-organic-depth]");
  const allowPaid = section.querySelector("[data-v2-organic-allow-paid]");
  const run = section.querySelector("[data-v2-organic-run]");
  const body = section.querySelector("[data-v2-organic-body]");
  const previous = section.querySelector("[data-v2-organic-prev]");
  const next = section.querySelector("[data-v2-organic-next]");
  const pageLabel = section.querySelector("[data-v2-organic-page]");
  const countLabel = section.querySelector("[data-v2-organic-count]");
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
  let rows = [];
  let pageRows = [];
  let changeRows = [];
  let competitorRows = [];
  let page = 1;
  let pagesPage = 1;
  let changesPage = 1;
  let competitorsPage = 1;
  let targetDirty = false;

  const currentMode = () => organicTargetMode(target.value, context?.get?.()?.domain);
  const syncMode = () => {
    const mode = currentMode();
    modeBadge.textContent = mode === "own" ? "OWN SITE" : "COMPETITOR RESEARCH";
    modeBadge.dataset.mode = mode;
    return mode;
  };

  const renderTable = () => {
    const mode = syncMode();
    const filtered = filterOrganicKeywordRows(rows, filtersFrom(section), mode);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (page > totalPages) page = totalPages;
    const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    body.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 11; cell.className = "v2-organic-empty"; cell.textContent = rows.length ? "当前筛选条件下没有关键词。" : "尚未加载关键词。"; row.append(cell); body.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr");
        const keywordCell = document.createElement("td"), keywordButton = document.createElement("button");
        keywordButton.type = "button"; keywordButton.className = "v2-organic-keyword"; keywordButton.textContent = item.keyword || "—"; keywordButton.dataset.v2OrganicKeyword = item.keyword || ""; keywordCell.append(keywordButton);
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
    countLabel.textContent = filtered.length + " / " + rows.length + " rows";
    pageLabel.textContent = "Page " + page + " / " + totalPages;
    previous.disabled = page <= 1; next.disabled = page >= totalPages;
  };

  const renderPages = () => {
    const mode = syncMode();
    const filters = Object.fromEntries([...section.querySelectorAll("[data-v2-organic-pages-filter]")].map((field) => [field.dataset.v2OrganicPagesFilter, field.value]));
    const filtered = filterOrganicPageRows(pageRows, filters, mode);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (pagesPage > totalPages) pagesPage = totalPages;
    const visible = filtered.slice((pagesPage - 1) * PAGE_SIZE, pagesPage * PAGE_SIZE);
    pagesBody.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 11; cell.className = "v2-organic-empty"; cell.textContent = pageRows.length ? "当前筛选条件下没有页面。" : "尚未加载 Top Pages。"; row.append(cell); pagesBody.append(row);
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
    pagesCountLabel.textContent = filtered.length + " / " + pageRows.length + " rows";
    pagesPageLabel.textContent = "Page " + pagesPage + " / " + totalPages;
    pagesPrevious.disabled = pagesPage <= 1; pagesNext.disabled = pagesPage >= totalPages;
  };

  const renderChanges = () => {
    const mode = syncMode();
    const filters = Object.fromEntries([...section.querySelectorAll("[data-v2-organic-changes-filter]")].map((field) => [field.dataset.v2OrganicChangesFilter, field.value]));
    const filtered = filterOrganicChangeRows(changeRows, filters, mode);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (changesPage > totalPages) changesPage = totalPages;
    const visible = filtered.slice((changesPage - 1) * PAGE_SIZE, changesPage * PAGE_SIZE);
    changesBody.replaceChildren();
    if (!visible.length) {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 9; cell.className = "v2-organic-empty"; cell.textContent = changeRows.length ? "当前筛选条件下没有排名变化。" : "尚未加载 Position Changes。"; row.append(cell); changesBody.append(row);
    } else {
      visible.forEach((item) => {
        const row = document.createElement("tr"), classification = item.change?.code ? item.change : classifyOrganicPositionChange(item);
        const keywordCell = document.createElement("td"); keywordCell.textContent = item.keyword || "—"; keywordCell.className = "v2-organic-change-keyword";
        const changeCell = document.createElement("td"); changeCell.textContent = classification.label; changeCell.dataset.movement = classification.code === "improved" ? "up" : classification.code === "declined" ? "down" : classification.code;
        const positionCell = document.createElement("td"); positionCell.textContent = number(item.position);
        const absoluteCell = document.createElement("td");
        const delta = finite(item.movement?.absolute_delta);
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
    changesCountLabel.textContent = filtered.length + " / " + changeRows.length + " rows";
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
      cell.colSpan = 10; cell.className = "v2-organic-empty"; cell.textContent = competitorRows.length ? "当前筛选条件下没有竞争对手。" : "尚未发现 Organic Competitors。"; row.append(cell); competitorsBody.append(row);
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

  const renderOverview = (data, meta) => {
    const organic = data?.organic ?? {}, positions = organic.positions ?? {};
    const values = { keywords:number(organic.ranked_keywords), traffic:number(organic.estimated_monthly_traffic), value:money(organic.estimated_paid_traffic_cost_usd), top3:number(positions.top_3), top10:number(positions.top_10), top20:number(positions.top_20) };
    Object.entries(values).forEach(([key,value]) => { const element = section.querySelector('[data-v2-organic-metric="' + key + '"]'); if (element) element.textContent = value; });
    if (!data) {
      section.querySelector("[data-v2-organic-summary]").textContent = "当前目标和市场暂无已加载的总览数据。";
      return;
    }
    const source = meta?.cached ? "7-day cache" : "DataForSEO live";
    const update = data?.update_window?.last_updated_at ? " · SERP updated " + new Date(data.update_window.last_updated_at).toLocaleDateString("zh-CN") : "";
    section.querySelector("[data-v2-organic-summary]").textContent = [data?.target, source, "Depth " + (meta?.cached_from_depth ?? data?.depth ?? "—"), "Returned " + (data?.returned_count ?? rows.length), "Total " + (data?.total_count ?? "—")].filter(Boolean).join(" · ") + update;
  };

  const reports = {
    keywords: {
      label: "Organic Keywords", endpoint: ENDPOINT, button: run,
      target: (value) => value.trim(), useDepth: true,
      show(data, meta) {
        rows = Array.isArray(data?.items) ? data.items : [];
        page = 1;
        renderOverview(data, meta);
        renderTable();
      },
    },
    pages: {
      label: "Top Pages", endpoint: PAGES_ENDPOINT, button: pagesRun,
      target: hostnameForTarget, useDepth: true,
      show(data) {
        pageRows = Array.isArray(data?.items) ? data.items : [];
        pagesPage = 1;
        renderPages();
      },
    },
    changes: {
      label: "Position Changes", endpoint: CHANGES_ENDPOINT, button: changesRun,
      target: (value) => value.trim(), useDepth: true,
      show(data) {
        changeRows = Array.isArray(data?.items) ? data.items : [];
        changesPage = 1;
        const summary = data?.change_summary?.aggregate ?? {};
        for (const key of ["new", "improved", "declined", "lost"]) {
          const node = section.querySelector('[data-v2-change-count="' + key + '"]');
          if (node) node.textContent = number(summary[key]);
        }
        const from = data?.change_window?.previous_updated_at;
        const to = data?.change_window?.last_updated_at;
        changeWindow.textContent = from && to
          ? "Provider update: " + new Date(from).toLocaleDateString("zh-CN") + " → " + new Date(to).toLocaleDateString("zh-CN")
          : "Latest provider update window · 固定时间范围不可用";
        renderChanges();
      },
    },
    competitors: {
      label: "Organic Competitors", endpoint: COMPETITORS_ENDPOINT, button: competitorsRun,
      target: hostnameForTarget, useDepth: false,
      show(data) {
        competitorRows = Array.isArray(data?.competitors) ? data.competitors : [];
        competitorsPage = 1;
        renderCompetitors();
      },
    },
  };

  const reportInput = (report) => {
    const market = context?.get?.();
    const value = report.target(target.value);
    if (!market?.location_code || !market?.language_code || !value) return null;
    return {
      target: value,
      location_code: market.location_code,
      language_code: market.language_code,
      ...(report.useDepth ? { depth: Number(depth.value) } : {}),
    };
  };

  const fetchReport = async (endpoint, input, allowLiveRequest = false) => {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ...input, allow_live_request: allowLiveRequest }),
      signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 409 && payload?.error?.code === "LIVE_REQUEST_CONFIRMATION_REQUIRED") return null;
    if (!response.ok || !payload.ok) throw new Error(payload?.error?.message || "报表查询失败");
    return payload;
  };

  const readReportFallback = async (tabId, report, input) => {
    if (tabId !== "pages" && tabId !== "changes") return null;
    if (input.depth > 100) {
      const quick = await fetchReport(report.endpoint, { ...input, depth: 100 });
      if (quick) return { payload: quick, message: "已读取同市场的 Quick 100 报表缓存，本次费用 $0。" };
    }
    const keywords = await fetchReport(ENDPOINT, input);
    const items = keywords?.data?.items;
    if (!Array.isArray(items) || !items.length) return null;
    const data = tabId === "pages"
      ? { items: summarizeCachedRankingPages(items, input.target) }
      : buildOrganicPositionChanges(keywords.data);
    if (!data.items.length) return null;
    if (tabId === "changes") data.change_summary.aggregate = data.change_summary.returned;
    return {
      payload: { data },
      message: "基于当前市场已缓存的 " + items.length + " 条 Organic Keywords 生成的样本，本次费用 $0。如需刷新独立报表，请在确认付费后点击加载。",
    };
  };

  const loadReport = async (tabId, manual = false) => {
    const reportId = tabId === "overview" ? "keywords" : tabId;
    const report = reports[reportId];
    if (!report) return;
    const input = reportInput(report);
    if (!input) return;
    const key = JSON.stringify(input);
    if (!manual && report.request?.key === key) return;

    const previousKey = report.request?.key;
    const request = { key };
    report.request = request;
    const isCurrent = () => !signal.aborted
      && report.request === request
      && JSON.stringify(reportInput(report)) === key;
    const status = reportId === "keywords"
      ? section.querySelector("[data-v2-organic-status]")
      : section.querySelector('[data-v2-organic-report-status="' + reportId + '"]');
    const showStatus = (message, state) => {
      status.textContent = message;
      status.dataset.state = state;
    };
    const allowLiveRequest = manual && allowPaid.checked;
    if (allowLiveRequest) allowPaid.checked = false;
    if (previousKey !== key) report.show(null);
    report.button.disabled = true;
    showStatus("正在检查 " + report.label + " 缓存…", "info");

    try {
      const payload = await fetchReport(report.endpoint, input, allowLiveRequest);
      if (!isCurrent()) return;
      if (payload) {
        report.show(payload.data, payload.meta);
        showStatus(payload.meta?.cached
          ? report.label + " 已读取缓存，本次费用 $0。"
          : report.label + " 已更新，实际 API 费用已记录。", "success");
        return;
      }
      const fallback = await readReportFallback(reportId, report, input);
      if (!isCurrent()) return;
      if (fallback) {
        report.show(fallback.payload.data, fallback.payload.meta);
        showStatus(fallback.message, "info");
        return;
      }
      showStatus("当前目标和市场暂无兼容缓存，本次费用 $0。需要实时数据时，勾选上方付费选项，再点击加载。", "warning");
    } catch (error) {
      if (isCurrent()) showStatus(error?.message || report.label + " 查询失败", "error");
    } finally {
      if (report.request === request) report.button.disabled = false;
    }
  };

  const activeTab = () => section.querySelector('[data-v2-organic-tab][aria-selected="true"]')?.dataset.v2OrganicTab;
  const loadActiveReport = () => loadReport(activeTab());

  const opportunityCleanup = mountOrganicOpportunityTab({
    section,
    target,
    context,
    fetchImpl,
    signal,
    activateTab,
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

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (activeTab() !== "overview") activateTab(section, "keywords");
    loadReport("keywords", true);
  }, { signal });
  target.addEventListener("input",()=>{targetDirty=true;syncMode();},{signal});
  target.addEventListener("change", loadActiveReport, { signal });
  depth.addEventListener("change", loadActiveReport, { signal });
  section.querySelectorAll("[data-v2-organic-tab]").forEach((button) => button.addEventListener("click", () => {
    const tabId = button.dataset.v2OrganicTab;
    activateTab(section, tabId);
    loadReport(tabId);
  }, { signal }));
  section.querySelectorAll("[data-v2-organic-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{page=1;renderTable();},{signal}));
  section.querySelectorAll("[data-v2-organic-pages-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{pagesPage=1;renderPages();},{signal}));
  section.querySelectorAll("[data-v2-organic-changes-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{changesPage=1;renderChanges();},{signal}));
  section.querySelectorAll("[data-v2-organic-competitors-filter]").forEach((field)=>field.addEventListener(field.tagName==="INPUT"?"input":"change",()=>{competitorsPage=1;renderCompetitors();},{signal}));
  competitorsRun.addEventListener("click", () => loadReport("competitors", true), { signal });
  competitorsPrevious.addEventListener("click",()=>{if(competitorsPage>1){competitorsPage-=1;renderCompetitors();}},{signal});
  competitorsNext.addEventListener("click",()=>{competitorsPage+=1;renderCompetitors();},{signal});
  competitorsBody.addEventListener("click",(event)=>{
    const analyze=event.target.closest("[data-v2-analyze-competitor]");
    if(analyze){target.value=analyze.dataset.v2AnalyzeCompetitor;targetDirty=true;syncMode();activateTab(section,"keywords");loadReport("keywords");return;}
    const gap=event.target.closest("[data-v2-competitor-gap]");
    if(gap){const input=root.querySelector("#gapCompetitorDomain");if(input)input.value=gap.dataset.v2CompetitorGap;const gapTab=root.querySelector('[data-v2-competitor-tab="gap"]');gapTab?.click?.();if(locationLike)locationLike.hash="competitors";}
  },{signal});
  section.querySelectorAll("[data-v2-change-card]").forEach((button)=>button.addEventListener("click",()=>{const select=section.querySelector('[data-v2-organic-changes-filter="change"]');if(select){select.value=select.value===button.dataset.v2ChangeCard?"":button.dataset.v2ChangeCard;changesPage=1;renderChanges();}},{signal}));
  changesRun.addEventListener("click", () => loadReport("changes", true), { signal });
  changesPrevious.addEventListener("click",()=>{if(changesPage>1){changesPage-=1;renderChanges();}},{signal});
  changesNext.addEventListener("click",()=>{changesPage+=1;renderChanges();},{signal});
  pagesRun.addEventListener("click", () => loadReport("pages", true), { signal });
  pagesPrevious.addEventListener("click",()=>{if(pagesPage>1){pagesPage-=1;renderPages();}},{signal});
  pagesNext.addEventListener("click",()=>{pagesPage+=1;renderPages();},{signal});
  pagesBody.addEventListener("click",(event)=>{const button=event.target.closest("[data-v2-organic-page-url]");if(!button)return;target.value=button.dataset.v2OrganicPageUrl;targetDirty=true;syncMode();activateTab(section,"keywords");loadReport("keywords");},{signal});
  previous.addEventListener("click",()=>{if(page>1){page-=1;renderTable();}},{signal});
  next.addEventListener("click",()=>{page+=1;renderTable();},{signal});
  body.addEventListener("click",(event)=>{const button=event.target.closest("[data-v2-organic-keyword]");if(!button)return;const input=root.querySelector("#keyword");if(input){input.value=button.dataset.v2OrganicKeyword;input.dispatchEvent(new Event("input",{bubbles:true}));}if(locationLike)locationLike.hash="keywords";},{signal});

  const unsubscribe = context?.subscribe?.((market) => {
    if (!targetDirty || !target.value.trim()) {
      target.value = market?.domain || "";
      targetDirty = false;
    }
    syncMode();
    loadActiveReport();
  }) ?? (() => {});
  renderTable();
  renderPages();
  renderChanges();
  renderCompetitors();
  return ()=>{gscCleanup();opportunityCleanup();historyCleanup();unsubscribe();controller.abort();};
}
