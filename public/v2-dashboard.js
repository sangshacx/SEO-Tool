export const DASHBOARD_EMPTY_TREND_COPY = "需要至少两份快照才能显示趋势";

import { mountDashboardRefresh } from "./v2-dashboard-refresh.js";

const DECISION_ENDPOINT = "/api/v2/organic/opportunities";

const METRICS = Object.freeze([
  { id: "organic_keywords", label: "Organic Keywords", module: "organic", field: "organic_keywords", route: "#keywords" },
  { id: "organic_traffic", label: "Organic Traffic", module: "organic", field: "organic_traffic", route: "#website" },
  { id: "traffic_value", label: "Traffic Value", module: "organic", field: "traffic_value", route: "#website", currency: true },
  { id: "domain_rank", label: "Domain Rank", module: "backlinks", field: "domain_rank", route: "#website" },
  { id: "backlinks", label: "Backlinks", module: "backlinks", field: "backlinks", route: "#backlinks" },
  { id: "referring_domains", label: "Referring Domains", module: "backlinks", field: "referring_domains", route: "#backlinks" },
]);

const ROUTES = Object.freeze(Object.fromEntries(METRICS.map((metric) => [metric.id, metric.route])));
const TREND_RANGES = Object.freeze([30, 90, 180, 365]);
const TREND_CONFIG = Object.freeze({
  organic: {
    title: "Organic Traffic & Keywords",
    moduleNames: ["organic", "organic_overview"],
    series: [
      { label: "Organic Traffic", keys: ["organic_traffic", "traffic"], className: "v2-dashboard-line primary" },
      { label: "Organic Keywords", keys: ["organic_keywords", "keywords"], className: "v2-dashboard-line secondary" },
    ],
  },
  backlinks: {
    title: "Backlinks & Referring Domains",
    moduleNames: ["backlinks", "backlink_overview"],
    series: [
      { label: "Backlinks", keys: ["backlinks", "value"], className: "v2-dashboard-line primary" },
      { label: "Referring Domains", keys: ["referring_domains", "domains"], className: "v2-dashboard-line secondary" },
    ],
  },
});

function valueAt(module, field) {
  if (!module || module.availability === "unavailable") return null;
  const source = module.data || module;
  const value = source?.[field];
  return value === undefined || value === null || value === "" ? null : value;
}

function number(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dashboardPayload(payload) {
  return payload?.data || payload || {};
}

function modulesFrom(payload) {
  return dashboardPayload(payload).modules || {};
}

function moduleFrom(payload, names) {
  const modules = modulesFrom(payload);
  return names.map((name) => modules[name]).find(Boolean) || { availability: "unavailable" };
}

function modulesNamed(payload, names) {
  const modules = modulesFrom(payload);
  return names.map((name) => modules[name]).filter(Boolean);
}

function rowsFrom(module) {
  const data = module?.data || module || {};
  if (Array.isArray(data.rows)) return data.rows;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.recent_items)) return data.recent_items;
  if (Array.isArray(data.alerts)) return data.alerts;
  return Array.isArray(data) ? data : [];
}

function text(element, value) {
  element.textContent = value == null || value === "" ? "—" : String(value);
  return element;
}

function dateLabel(value, label = "更新于") {
  if (!value) return "更新时间未知";
  const parsed = new Date(value);
  const date = Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
  return label + " " + date;
}

export function formatDashboardMetric(module, field, { currency = false } = {}) {
  const value = valueAt(module, field);
  if (value === null) return "暂无数据";
  const numeric = number(value);
  if (numeric === null) return String(value);
  if (currency) return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(numeric);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(numeric);
}

export function formatDashboardDelta(current, previous, { currency = false } = {}) {
  const now = number(current);
  const before = number(previous);
  if (now === null || before === null) return "";
  const delta = now - before;
  const prefix = delta > 0 ? "+" : "";
  if (currency) return `${prefix}${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(delta)}`;
  return `${prefix}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(delta)}`;
}

export function formatDashboardScope(module, fallbackScope = {}) {
  const scope = module?.scope || fallbackScope || {};
  const site = scope.site || scope.domain || fallbackScope.domain;
  const country = scope.country || scope.location_name || fallbackScope.location_name;
  const language = scope.language || scope.language_name || fallbackScope.language_name;
  const source = module?.source ? ({ d1: "D1", kv_cache: "KV 缓存", live: "实时快照" }[module.source] || module.source) : "来源未知";
  return [[site, country, language].filter(Boolean).join(" · "), source, dateLabel(module?.updated_at || module?.freshness?.updated_at)].filter(Boolean).join(" · ");
}

export function limitDashboardRows(rows, limit = 10) {
  return Array.isArray(rows) ? rows.slice(0, Math.max(0, limit)) : [];
}

export function selectDashboardTrendPoints(points, days, now = new Date()) {
  const cutoff = now.getTime() - Number(days) * 86400000;
  return (Array.isArray(points) ? points : []).filter((point) => { const at = new Date(point.captured_at || point.snapshot_at || point.date || 0).getTime(); return at >= cutoff && at <= now.getTime(); });
}

export function trendState(points) {
  return Array.isArray(points) && points.length >= 2 ? { state: "ready", points } : { state: "empty", message: DASHBOARD_EMPTY_TREND_COPY };
}

export function dashboardDetailRoute(metric) {
  return ROUTES[metric] || "#overview";
}

export function createDashboardScopeContext(root, context) {
  const select = root.querySelector("[data-v2-overview-scope]");
  return {
    subscribe(subscriber) {
      let market;
      let previous;
      const publish = () => {
        if (root.dataset.v2ActiveView !== "overview" || !market?.domain) return;
        const mode = select.value;
        root.dataset.v2OverviewMode = mode;
        const scope = mode === "worldwide"
          ? { domain: market.domain, scope: "worldwide", location_name: "全球", language_name: "所有语种" }
          : market;
        const key = JSON.stringify(scope);
        if (key === previous) return;
        previous = key;
        return subscriber(scope);
      };
      const unsubscribe = context.subscribe((value) => {
        market = value;
        return publish();
      });
      select.addEventListener("change", publish);
      root.addEventListener("v2-view-change", publish);
      return () => {
        select.removeEventListener("change", publish);
        root.removeEventListener("v2-view-change", publish);
        unsubscribe();
      };
    },
  };
}

export function buildDashboardRequestUrl(scope = {}) {
  if (scope.scope === "worldwide") {
    const query = new URLSearchParams({ site: String(scope.domain || scope.site || ""), scope: "worldwide" });
    return `/api/v2/dashboard?${query.toString()}`;
  }
  const query = new URLSearchParams({
    site: String(scope.domain || scope.site || ""),
    location_code: String(scope.location_code || ""),
    language_code: String(scope.language_code || ""),
  });
  return `/api/v2/dashboard?${query.toString()}`;
}

export function buildDashboardDecisionRequest(scope = {}) {
  return {
    target: String(scope.domain || scope.site || ""),
    location_code: Number(scope.location_code || 0),
    language_code: String(scope.language_code || ""),
  };
}

export function createDashboardLoader({ fetchImpl, onLoading = () => {}, onSuccess = () => {}, onError = () => {} } = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("Fetch is not available.");
  let requestId = 0;
  let renderedData = false;
  return Object.freeze({
    hasRenderedData: () => renderedData,
    async load(scope) {
      const current = ++requestId;
      onLoading(scope, renderedData);
      try {
        const response = await fetchImpl(buildDashboardRequestUrl(scope), { headers: { accept: "application/json" } });
        const payload = await response.json().catch(() => ({}));
        if (current !== requestId) return { stale: true };
        if (!response.ok || payload.ok === false) {
          const error = new Error(payload?.error?.message || (response.status === 503 ? "总览数据暂时不可用，请重试。" : "无法读取总览数据。"));
          error.status = response.status;
          throw error;
        }
        renderedData = true;
        onSuccess(payload, scope);
        return { stale: false };
      } catch (error) {
        if (current !== requestId) return { stale: true };
        onError(error, scope, renderedData);
        throw error;
      }
    },
  });
}

function card(metric, payload, scope) {
  const module = moduleFrom(payload, metric.module === "organic" ? ["organic", "organic_overview"] : ["backlinks", "backlink_overview"]);
  const previous = module?.previous || module?.previous_snapshot || {};
  const current = valueAt(module, metric.field);
  const delta = formatDashboardDelta(current, previous[metric.field], { currency: metric.currency });
  const article = document.createElement("article");
  article.className = "v2-dashboard-card";
  const link = document.createElement("a");
  link.href = metric.route;
  link.dataset.v2Go = metric.route.slice(1);
  link.className = "v2-dashboard-card-link";
  const label = document.createElement("span");
  label.className = "v2-dashboard-label";
  text(label, metric.label);
  const value = document.createElement("strong");
  value.className = "v2-dashboard-value";
  text(value, formatDashboardMetric(module, metric.field, { currency: metric.currency }));
  const deltaNode = document.createElement("span");
  deltaNode.className = `v2-dashboard-delta ${delta.startsWith("-") ? "down" : ""}`;
  text(deltaNode, delta || "无上一份快照");
  const source = document.createElement("small");
  source.className = "v2-dashboard-source";
  text(source, formatDashboardScope(module, scope));
  link.append(label, value, deltaNode, source);
  article.append(link);
  return article;
}

function annotationNode(module, scope) {
  const note = document.createElement("small");
  note.className = "v2-dashboard-annotation";
  text(note, formatDashboardScope(module, scope));
  return note;
}

function annotationGroup(modules, scope) {
  const available = (Array.isArray(modules) ? modules : []).filter((module) => module && module.availability !== "unavailable");
  if (!available.length) return null;
  const wrapper = document.createElement("div");
  wrapper.className = "v2-dashboard-annotations";
  available.forEach((module) => wrapper.append(annotationNode(module, scope)));
  return wrapper;
}

function heading(title, route) {
  const row = document.createElement("div");
  row.className = "v2-dashboard-section-head";
  const titleNode = document.createElement("h3");
  text(titleNode, title);
  const link = document.createElement("a");
  link.href = route;
  link.dataset.v2Go = route.slice(1);
  text(link, "查看全部");
  row.append(titleNode, link);
  return row;
}

function table(headers, rows, rowValues, emptyCopy) {
  const wrapper = document.createElement("div");
  wrapper.className = "v2-dashboard-tablewrap";
  const element = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((label) => { const cell = document.createElement("th"); text(cell, label); headRow.append(cell); });
  head.append(headRow);
  const body = document.createElement("tbody");
  const limited = limitDashboardRows(rows);
  if (!limited.length) {
    const row = document.createElement("tr"); const cell = document.createElement("td"); cell.colSpan = headers.length; cell.className = "v2-dashboard-empty"; text(cell, emptyCopy); row.append(cell); body.append(row);
  } else limited.forEach((item) => {
    const row = document.createElement("tr");
    rowValues(item).forEach((value) => { const cell = document.createElement("td"); text(cell, value == null || value === "" ? "暂无数据" : value); row.append(cell); });
    body.append(row);
  });
  element.append(head, body); wrapper.append(element); return wrapper;
}

function trendPoints(payload, kind) {
  const config = TREND_CONFIG[kind];
  const module = moduleFrom(payload, config?.moduleNames || []);
  const data = module.data || module;
  return data?.trends?.[kind] || data?.history || [];
}

function valueFromPoint(point, keys) {
  for (const key of keys) {
    const value = number(point?.[key]);
    if (value !== null) return value;
  }
  return null;
}

function pathFromValues(values, width, height, max) {
  if (!Array.isArray(values) || values.filter((value) => value !== null).length < 2) return "";
  let hasPreviousValue = false;
  return values.map((value, index) => {
    if (value === null) { hasPreviousValue = false; return ""; }
    const command = hasPreviousValue ? "L" : "M";
    hasPreviousValue = true;
    return `${command}${(index / (values.length - 1)) * width} ${height - (value / max) * (height - 18)}`;
  }).filter(Boolean).join(" ");
}

function trend(payload, kind, days, scope, now) {
  const config = TREND_CONFIG[kind];
  const all = trendPoints(payload, kind);
  const points = selectDashboardTrendPoints(all, days, now);
  const state = trendState(points);
  const figure = document.createElement("figure");
  figure.className = "v2-dashboard-trend";
  const caption = document.createElement("figcaption");
  text(caption, config.title);
  figure.append(caption);
  const seriesValues = config.series.map((series) => ({
    ...series,
    values: points.map((point) => valueFromPoint(point, series.keys)),
  }));
  const legend = document.createElement("div");
  legend.className = "v2-dashboard-trend-legend";
  seriesValues.forEach((series) => {
    const item = document.createElement("span");
    item.className = `v2-dashboard-trend-key ${series.className.includes("secondary") ? "secondary" : "primary"}`;
    text(item, `${series.label}${series.values.filter((value) => value !== null).length < 2 ? " · 暂无数据" : ""}`);
    legend.append(item);
  });
  figure.append(legend);
  const note = annotationGroup([moduleFrom(payload, config.moduleNames)], scope);
  if (note) figure.append(note);
  if (state.state === "empty") { const empty = document.createElement("p"); empty.className = "v2-dashboard-empty"; text(empty, state.message); figure.append(empty); return figure; }
  const values = seriesValues.flatMap((series) => series.values.filter((value) => value !== null));
  const max = Math.max(...values, 1);
  const width = 640; const height = 180;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `${caption.textContent} ${days} 天趋势`);
  seriesValues.forEach((series) => {
    const path = pathFromValues(series.values, width, height, max);
    if (!path) return;
    const pathNode = document.createElementNS("http://www.w3.org/2000/svg", "path");
    pathNode.setAttribute("d", path);
    pathNode.setAttribute("class", series.className);
    if (typeof pathNode.className === "string") pathNode.className = series.className;
    svg.append(pathNode);
  });
  figure.append(svg);
  return figure;
}

function rowLabel(row) {
  if (!row || typeof row !== "object") return "暂无数据";
  if (row.label && row.detail) return `${row.label}：${row.detail}`;
  if (row.referring_domain && row.status) return `${row.referring_domain} · ${row.status}`;
  if (row.referring_domain) return row.referring_domain;
  if (row.title) return row.title;
  if (row.domain) return row.domain;
  if (row.keyword && row.competitor_domain) return `${row.keyword} · ${row.competitor_domain}`;
  if (row.keyword) return row.keyword;
  if (row.message) return row.message;
  if (row.label) return row.label;
  return "暂无数据";
}

function listGroup(title, module, route, emptyCopy, scope, rows = rowsFrom(module)) {
  const group = document.createElement("section"); group.className = "v2-dashboard-list-group";
  const groupHeading = document.createElement("div"); groupHeading.className = "v2-dashboard-list-group-head";
  const headingNode = document.createElement("h4"); text(headingNode, title);
  const link = document.createElement("a"); link.href = route; link.dataset.v2Go = route.slice(1); text(link, "查看全部");
  groupHeading.append(headingNode, link); group.append(groupHeading);
  if (module && module.availability !== "unavailable") group.append(annotationNode(module, scope));
  const list = document.createElement("ul");
  const limited = limitDashboardRows(rows);
  if (!limited.length) { const item = document.createElement("li"); item.className = "v2-dashboard-empty"; text(item, emptyCopy); list.append(item); }
  else limited.forEach((row) => { const item = document.createElement("li"); text(item, rowLabel(row)); list.append(item); });
  group.append(list); return group;
}

function listPanel(title, route, groups) {
  const panel = document.createElement("section"); panel.className = "v2-dashboard-list"; panel.append(heading(title, route), ...groups); return panel;
}

function manualResearchRows(module) {
  return rowsFrom(module).filter((item) => item?.outreach_recommendation === "research_first");
}

function savedProspectRows(module) {
  return rowsFrom(module).filter((item) => item?.outreach_recommendation !== "research_first" && ["new", "researching"].includes(item?.status));
}

function linkChangeRows(module) {
  const events = module?.data?.events;
  if (Array.isArray(events)) return events.filter((item) => ["new", "lost"].includes(item?.type));
  const alerts = module?.data?.alerts;
  return Array.isArray(alerts) ? alerts
    .filter((item) => ["BACKLINKS_LOST", "REFERRING_DOMAINS_LOST"].includes(item?.code))
    .map((item) => ({ type: "lost", label: `Lost · ${item.label || "Backlinks"}`, detail: item.detail || "" })) : [];
}

function warningRows(module) {
  return rowsFrom(module).filter((item) => /(?:SPAM|BROKEN)/.test(item?.code || ""));
}

function tablePanel(title, route, module, headers, rowValues, emptyCopy, scope) {
  const panel = document.createElement("section");
  panel.className = "v2-dashboard-table-panel";
  panel.append(heading(title, route));
  const note = annotationGroup([module], scope);
  if (note) panel.append(note);
  panel.append(table(headers, rowsFrom(module), rowValues, emptyCopy));
  return panel;
}

export function renderDashboard(root, payload, scope = {}, trendRange = 90, now = new Date()) {
  const dashboard = root.querySelector("[data-v2-dashboard]");
  if (!dashboard) return null;
  const body = dashboard.querySelector("[data-v2-dashboard-body]");
  body.replaceChildren();
  const meta = dashboardPayload(payload).meta || {};
  const overviewTime = meta.snapshot_captured_at
    ? dateLabel(meta.snapshot_captured_at, "总览快照写入于")
    : meta.updated_at
      ? dateLabel(meta.updated_at, meta.snapshot_captured_at === null ? "最新模块时间" : "总览记录时间")
      : "尚无总览数据";
  text(dashboard.querySelector("[data-v2-dashboard-updated]"), overviewTime);
  const warning = dashboard.querySelector("[data-v2-dashboard-warning]");
  const warnings = dashboardPayload(payload).warnings || [];
  text(warning, warnings.length ? warnings.join("；") : ""); warning.hidden = !warnings.length;
  const worldwide = scope.scope === "worldwide";
  if (worldwide) {
    const description = document.createElement("p");
    description.className = "v2-dashboard-annotation";
    description.textContent = "自然搜索数据来自 DataForSEO，覆盖其数据库收录的全部地区与语种。流量为估算，同一关键词可能出现在多个市场。关键词差距和所选市场建议可在市场总览查看。";
    body.append(description);
  }
  const grid = document.createElement("div"); grid.className = "v2-dashboard-metrics"; METRICS.forEach((metric) => grid.append(card(metric, payload, scope))); body.append(grid);
  const controls = document.createElement("div"); controls.className = "v2-dashboard-trend-controls";
  TREND_RANGES.forEach((range) => { const button = document.createElement("button"); button.type = "button"; button.dataset.v2DashboardRange = String(range); text(button, range === 180 ? "6m" : range === 365 ? "1y" : `${range}d`); button.setAttribute("aria-pressed", String(range === trendRange)); controls.append(button); }); body.append(controls);
  const trends = document.createElement("div"); trends.className = "v2-dashboard-trends"; trends.append(trend(payload, "organic", trendRange, scope, now), trend(payload, "backlinks", trendRange, scope, now)); body.append(trends);
  const keywordModule = moduleFrom(payload, ["top_keywords", "organic_keywords"]);
  const competitors = moduleFrom(payload, ["competitors", "competitor_summary"]);
  const tables = document.createElement("div"); tables.className = "v2-dashboard-tables";
  const keywordPanel = tablePanel("Top Organic Keywords", "#keywords", keywordModule,
    ["Keyword", ...(worldwide ? ["地区代码", "语种"] : []), "Position", "Volume", "Traffic", "KD", "CPC", "Ranking URL"],
    (row) => [row.keyword, ...(worldwide ? [row.location_code, row.language_code] : []), row.position, row.volume ?? row.search_volume, row.traffic ?? row.estimated_traffic, row.kd ?? row.keyword_difficulty, row.cpc ?? row.cpc_usd, row.url ?? row.ranking_url],
    worldwide ? "暂无全球快照。可通过「更新总览数据」查看更新选项。" : "暂无数据", scope);
  const competitorPanel = tablePanel("Competitors", "#competitors", competitors, ["Domain", "Ranked Keywords", "Competitor-only", "Traffic", "Keyword Gap", "Backlink Gap"], (row) => [row.domain, row.ranked_keywords, row.competitor_only_keywords, row.traffic ?? row.estimated_traffic, row.keyword_gap, row.backlink_gap], "暂无数据", scope);
  tables.append(keywordPanel, competitorPanel); body.append(tables);
  const keywordOpportunities = moduleFrom(payload, ["keyword_opportunities"]);
  const backlinkGap = moduleFrom(payload, ["backlink_gap"]);
  const prospects = moduleFrom(payload, ["backlink_opportunities"]);
  const workflow = moduleFrom(payload, ["workflow"]);
  const backlinkHistory = moduleFrom(payload, ["backlink_history"]);
  const lists = document.createElement("div"); lists.className = "v2-dashboard-lists"; lists.append(
    listPanel("Opportunities", "#opportunities", [
      ...(worldwide ? [] : [listGroup("High-value Keyword Gap", keywordOpportunities, "#opportunities", "暂无数据", scope)]),
      listGroup("High-quality Backlink Gap", backlinkGap, "#backlinks", "暂无数据", scope),
      listGroup("Manual-research domains", prospects, "#backlinks", "暂无数据", scope, manualResearchRows(prospects)),
    ]),
    listPanel("Risks & workflow", "#backlinks", [
      listGroup("New/lost backlinks", backlinkHistory, "#backlinks", "暂无数据", scope, linkChangeRows(backlinkHistory)),
      listGroup("Spam/broken-link warnings", backlinkHistory, "#backlinks", "暂无数据", scope, warningRows(backlinkHistory)),
      listGroup("Saved prospects awaiting action", workflow, "#backlinks", "暂无数据", scope, savedProspectRows(workflow)),
    ]),
  ); body.append(lists);
  return dashboard;
}

export function createDashboardOverview() {
  const section = document.createElement("section"); section.className = "v2-dashboard panel"; section.dataset.v2View = "overview"; section.dataset.v2Dashboard = "";
  section.innerHTML = '<div class="v2-dashboard-header"><div><div class="label">缓存数据总览</div><h1 id="v2DashboardSite">网站总览</h1><p class="lead" data-v2-dashboard-updated>正在准备总览…</p></div><div class="v2-dashboard-actions"><button type="button" data-v2-dashboard-refresh>更新总览数据</button><button type="button" data-v2-dashboard-retry hidden>重试读取总览</button></div></div><p class="v2-dashboard-status" data-v2-dashboard-status role="status"></p><p class="v2-dashboard-warning" data-v2-dashboard-warning role="alert" hidden></p><section class="v2-dashboard-decision" data-v2-dashboard-decision><div class="v2-dashboard-decision-head"><div><span>DECISION INTELLIGENCE · $0</span><h2>Next Best Action</h2></div><b data-v2-dashboard-decision-state>CHECKING</b></div><div class="v2-dashboard-decision-grid"><article><span>Action</span><b data-v2-dashboard-decision-action>—</b></article><article><span>Priority</span><b data-v2-dashboard-decision-score>—</b></article><article><span>Page</span><b data-v2-dashboard-decision-page>—</b></article><article><span>Recommended Query</span><b data-v2-dashboard-decision-query>—</b></article><article><span>Source</span><b data-v2-dashboard-decision-source>—</b><small data-v2-dashboard-decision-scope hidden></small></article><article><span>Workflow</span><b data-v2-dashboard-decision-workflow>—</b></article></div><div class="v2-dashboard-execution"><span><b data-v2-dashboard-execution-completed>—</b> Completed · 7d</span><span><b data-v2-dashboard-execution-progress>—</b> In Progress</span><span><b data-v2-dashboard-execution-snoozed>—</b> Snoozed</span></div><div class="v2-dashboard-outcomes"><span>OUTCOMES · observational</span><b data-v2-dashboard-outcome-ready>—</b><small>ready</small><b data-v2-dashboard-outcome-improved>—</b><small>improved</small><b data-v2-dashboard-outcome-waiting>—</b><small>waiting</small><i></i><b data-v2-dashboard-overlap-reviews>—</b><small>overlap reviews</small></div><p data-v2-dashboard-decision-why>正在读取本地 Opportunity evidence…</p><div class="v2-dashboard-decision-actions"><button type="button" data-v2-dashboard-open-opportunity>Open Opportunity Center</button><button type="button" data-v2-dashboard-research-query disabled>Research Recommended Query</button></div></section><div data-v2-dashboard-body></div>';
  return section;
}

export function mountDashboardDecision({
  root,
  context,
  fetchImpl = globalThis.fetch,
  locationLike = globalThis.location,
} = {}) {
  const panel = root?.querySelector?.("[data-v2-dashboard-decision]");
  if (!panel || !context || typeof fetchImpl !== "function") return () => {};

  const state = panel.querySelector("[data-v2-dashboard-decision-state]");
  const action = panel.querySelector("[data-v2-dashboard-decision-action]");
  const score = panel.querySelector("[data-v2-dashboard-decision-score]");
  const page = panel.querySelector("[data-v2-dashboard-decision-page]");
  const query = panel.querySelector("[data-v2-dashboard-decision-query]");
  const source = panel.querySelector("[data-v2-dashboard-decision-source]");
  const sourceScope = panel.querySelector("[data-v2-dashboard-decision-scope]");
  const workflow = panel.querySelector("[data-v2-dashboard-decision-workflow]");
  const completed7d = panel.querySelector("[data-v2-dashboard-execution-completed]");
  const inProgress = panel.querySelector("[data-v2-dashboard-execution-progress]");
  const snoozed = panel.querySelector("[data-v2-dashboard-execution-snoozed]");
  const outcomeReady = panel.querySelector("[data-v2-dashboard-outcome-ready]");
  const outcomeImproved = panel.querySelector("[data-v2-dashboard-outcome-improved]");
  const outcomeWaiting = panel.querySelector("[data-v2-dashboard-outcome-waiting]");
  const overlapReviews = panel.querySelector("[data-v2-dashboard-overlap-reviews]");
  const why = panel.querySelector("[data-v2-dashboard-decision-why]");
  const openOpportunity = panel.querySelector("[data-v2-dashboard-open-opportunity]");
  const research = panel.querySelector("[data-v2-dashboard-research-query]");
  let requestId = 0;
  let destroyed = false;

  const clear = (message, stateLabel = "NEEDS EVIDENCE") => {
    if (destroyed) return;
    text(state, stateLabel);
    text(action, "—");
    text(score, "—");
    text(page, "—");
    text(query, "—");
    text(source, "—");
    sourceScope.textContent = "";
    sourceScope.hidden = true;
    state.dataset.state = "";
    text(workflow, "—");
    workflow.dataset.status = "";
    text(completed7d, "—");
    text(inProgress, "—");
    text(snoozed, "—");
    text(outcomeReady, "—");
    text(outcomeImproved, "—");
    text(outcomeWaiting, "—");
    text(overlapReviews, "—");
    text(why, message);
    research.disabled = true;
    research.dataset.v2DashboardResearchQuery = "";
    research.dataset.v2DashboardResearchRoute = "";
    text(research, "Research Recommended Query");
  };

  const render = (data) => {
    const stats=data?.workflow_stats;
    text(completed7d, stats?.last_7_days?.completed ?? 0);
    text(inProgress, stats?.current?.in_progress ?? 0);
    text(snoozed, stats?.current?.snoozed ?? 0);
    const outcomes=Array.isArray(data?.workflow_outcomes)?data.workflow_outcomes:[];
    const ready=outcomes.filter((item)=>item?.status==="ready").length;
    const improved=outcomes.filter((item)=>item?.status==="ready"&&item?.observed?.code==="improved").length;
    text(outcomeReady, ready);
    text(outcomeImproved, improved);
    text(outcomeWaiting, outcomes.length-ready);
    text(overlapReviews, data?.gsc_overlap_summary?.candidate_count ?? 0);
    const next = data?.next_best_action;
    if (!next?.page) {
      const hidden=Number(data?.workflow_summary?.suppressed??0);
      clear(
        data?.ready
          ? hidden>0
            ? "当前没有激活的 Next Best Action；"+hidden+" 项已被 Done / Snoozed 工作流状态隐藏。"
            : "当前本地证据没有形成明确的 Next Best Action。"
          : "先在 Site Explorer 加载 Organic Keywords / Top Pages；如果已连接 GSC，也可同步真实搜索表现。"
      );
      return;
    }
    text(state, "READY");
    state.dataset.state = "ready";
    text(action, next.action_label || next.action || "Review");
    action.dataset.action = next.action || "monitor";
    text(score, next.priority_score);
    text(page, next.page);
    page.title = next.page;
    text(query, next.query || "No single query selected");
    query.title = next.query || "";
    const aiWorkspace = ["dataforseo_ai_history", "ai_prompt_tracker_d1", "gsc_generative_ai_d1"].includes(next.query_source);
    text(source, next.query_source === "gsc_query_page"
      ? "GSC Query+Page"
      : next.query_source === "dataforseo_cache"
        ? "DataForSEO cache"
        : next.query_source === "dataforseo_ai_history"
          ? "AI History · D1"
          : next.query_source === "ai_prompt_tracker_d1"
            ? "Prompt Tracker · D1"
            : next.query_source === "gsc_generative_ai_d1"
              ? "GSC Generative · D1"
              : "Page evidence");
    const gsc = data?.scoring_evidence?.gsc;
    let scopeLabel = "";
    if (next.query_source === "gsc_query_page") {
      if (gsc?.scope === "country_exact_keyword_page" && gsc.country) {
        scopeLabel = gsc.country + " · 搜索语言未知";
      } else if (gsc?.scope === "property_global" ||
                 (data?.recommendation_scope !== "market" && data?.analysis_scope?.gsc?.scope === "property_global")) {
        scopeLabel = "全站 GSC · 搜索语言未知";
      }
    }
    sourceScope.hidden = !scopeLabel;
    sourceScope.textContent = scopeLabel;
    const workflowStatus=next.workflow?.status||"new";
    text(workflow, workflowStatus==="in_progress"?"In Progress":workflowStatus==="done"?"Done":workflowStatus==="snoozed"?"Snoozed":"New");
    workflow.dataset.status=workflowStatus;
    text(why, next.why_now || "Top-ranked local decision evidence.");
    research.disabled = aiWorkspace ? false : !next.query;
    research.dataset.v2DashboardResearchQuery = aiWorkspace ? "" : next.query || "";
    research.dataset.v2DashboardResearchRoute = aiWorkspace ? "ai-visibility" : "";
    text(research, aiWorkspace ? "Open AI Visibility" : "Research Recommended Query");
  };

  const load = async (scope) => {
    const current = ++requestId;
    panel.hidden = scope.scope === "worldwide";
    if (panel.hidden) return;
    const body = buildDashboardDecisionRequest(scope);
    if (!body.target || !body.location_code || !body.language_code) {
      clear("当前网站或市场上下文不完整。");
      return;
    }
    clear("正在读取 KV/D1 Opportunity evidence；本次费用 $0。", "CHECKING");
    state.dataset.state = "loading";
    try {
      const response = await fetchImpl(DECISION_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (destroyed || current !== requestId) return;
      if (!response.ok || !payload.ok) throw new Error(payload?.error?.message || "Decision Intelligence 暂时不可用。");
      render(payload.data);
    } catch (error) {
      if (destroyed || current !== requestId) return;
      clear((error?.message || "Decision Intelligence 暂时不可用。") + " Dashboard 其他数据不受影响。", "UNAVAILABLE");
    }
  };

  const handleClick = (event) => {
    const researchButton = event.target.closest?.("[data-v2-dashboard-research-query]");
    if (researchButton) {
      const route = String(researchButton.dataset.v2DashboardResearchRoute || "").trim();
      if (route) {
        if (locationLike) locationLike.hash = route;
        return;
      }
      const value = String(researchButton.dataset.v2DashboardResearchQuery || "").trim();
      if (!value) return;
      const input = root.querySelector("#keyword");
      if (input) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (locationLike) locationLike.hash = "keywords";
      return;
    }
    const opportunityButton = event.target.closest?.("[data-v2-dashboard-open-opportunity]");
    if (opportunityButton) {
      if (locationLike) locationLike.hash = "website";
      root.querySelector('[data-v2-organic-tab="opportunities"]')?.click?.();
    }
  };

  panel.addEventListener("click", handleClick);
  const unsubscribe = context.subscribe((scope) => destroyed ? Promise.resolve() : load(scope));
  return () => {
    if (destroyed) return;
    destroyed = true;
    requestId += 1;
    panel.removeEventListener("click", handleClick);
    unsubscribe();
  };
}

export function mountDashboard({ root, context, fetchImpl = globalThis.fetch } = {}) {
  const dashboard = root?.querySelector?.("[data-v2-dashboard]");
  if (!dashboard || !context || typeof fetchImpl !== "function") return () => {};
  const status = dashboard.querySelector("[data-v2-dashboard-status]");
  const title = dashboard.querySelector("#v2DashboardSite");
  const retry = dashboard.querySelector("[data-v2-dashboard-retry]");
  let payload; let scope; let trendRange = 90; let destroyed = false;
  const loader = createDashboardLoader({
    fetchImpl,
    onLoading(nextScope) {
      if (destroyed) return;
      if (scope?.scope !== nextScope.scope) {
        payload = undefined;
        dashboard.querySelector("[data-v2-dashboard-body]").replaceChildren();
        text(dashboard.querySelector("[data-v2-dashboard-updated]"), "正在读取快照…");
        dashboard.querySelector("[data-v2-dashboard-warning]").hidden = true;
      }
      scope = nextScope;
      if (retry) retry.hidden = true;
      text(title, nextScope.domain || "网站总览");
      text(status, payload ? "正在加载新的站点范围，保留当前数据…" : "正在读取缓存总览…");
    },
    onSuccess(nextPayload, nextScope) {
      if (destroyed) return;
      payload = nextPayload;
      scope = nextScope;
      if (retry) retry.hidden = true;
      renderDashboard(root, payload, scope, trendRange);
      const noGlobalSnapshot = scope.scope === "worldwide" && !moduleFrom(payload, ["organic"])?.data;
      text(status, noGlobalSnapshot ? "暂无全球自然搜索快照。点击「更新总览数据」可先查看缓存和费用。" : "已读取缓存总览，本次读取费用 $0。");
    },
    onError(error) {
      if (destroyed) return;
      if (retry) retry.hidden = error?.status !== 503;
      const suffix = payload
        ? (error?.status === 503 ? " 已保留上次显示的数据，本次费用 $0。" : " 已保留上次显示的数据。")
        : (error?.status === 503 ? " 本次费用 $0，请重试。" : " 请重试。");
      text(status, `${error.message || "无法读取总览数据。"}${suffix}`);
    },
  });
  const refreshReview = mountDashboardRefresh({
    root: dashboard,
    fetchImpl,
    getScope: () => scope,
    onDashboardReload: () => !destroyed && scope ? loader.load(scope) : Promise.resolve({ stale: true }),
  });
  const refresh = dashboard.querySelector("[data-v2-dashboard-refresh]");
  const handleRefresh = (event) => refreshReview.open(event.currentTarget || refresh);
  const handleRetry = () => {
    if (!scope) return Promise.resolve();
    return loader.load(scope).catch(() => {});
  };
  const handleRange = (event) => {
    const button = event.target.closest("[data-v2-dashboard-range]");
    if (!button || !payload) return;
    trendRange = Number(button.dataset.v2DashboardRange);
    renderDashboard(root, payload, scope, trendRange);
  };
  refresh?.addEventListener("click", handleRefresh);
  retry?.addEventListener("click", handleRetry);
  dashboard.addEventListener("click", handleRange);
  const unsubscribe = context.subscribe((nextScope) => destroyed ? Promise.resolve() : loader.load(nextScope).catch(() => {}));
  return () => {
    if (destroyed) return;
    destroyed = true;
    refresh?.removeEventListener("click", handleRefresh);
    retry?.removeEventListener("click", handleRetry);
    dashboard.removeEventListener("click", handleRange);
    refreshReview.destroy();
    unsubscribe();
  };
}
