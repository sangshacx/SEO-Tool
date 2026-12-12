import { gscReportCsv } from "./v2-gsc-report-export.js";

const REPORT_ROW_LIMIT = 100;
const STATUS_ENDPOINT = "/api/v2/gsc/status";
const INTELLIGENCE_ENDPOINT = "/api/v2/gsc/intelligence";
const SYNC_ENDPOINT = "/api/v2/gsc/sync";
const HISTORY_ENDPOINT="/api/v2/gsc/history-plan";

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function number(value, digits = 0) {
  const parsed = finite(value);
  return parsed === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(parsed);
}

function percent(value) {
  const parsed = finite(value);
  return parsed === null ? "—" : (parsed * 100).toFixed(2) + "%";
}

function changePercent(value) {
  const parsed = finite(value);
  if (parsed === null) return "—";
  return (parsed > 0 ? "+" : "") + parsed.toFixed(2) + "%";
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

export function gscCoverageLabel(coverage = {}) {
  const current = Number(coverage.current_days ?? 0);
  const requested = Number(coverage.requested_days ?? 0);
  const previous = Number(coverage.previous_days ?? 0);
  if (!requested) return "No stored coverage";
  return current + " / " + requested + " current days · " + previous + " / " + requested + " comparison days";
}

export function gscPerformancePanelMarkup() {
  return `
    <div class="v2-organic-panel" data-v2-organic-panel="gsc" hidden>
      <div class="v2-gsc-performance-head">
        <div>
          <b>GSC Performance</b>
          <span>真实 Google Search Console Clicks / Impressions / CTR / Average Position。页面打开只读 D1；只有点击 Sync 才访问 Google。</span>
        </div>
        <div class="v2-gsc-performance-actions">
          <label><input type="checkbox" data-v2-gsc-market-sync> Include country + device joint data (extra GSC quota/storage)</label>
          <button type="button" data-v2-gsc-performance-sync>Sync latest finalized day · $0</button>
          <button type="button" data-v2-gsc-performance-backfill>Backfill 7 missing days · $0</button>
          <button type="button" class="secondary" data-v2-gsc-performance-settings>GSC Settings</button>
        </div>
      </div>

      <details class="v2-organic-opportunity-note">
        <summary>历史同步中心 · 28 / 56 / 90 天</summary>
        <p>先读取本地同步记录，手动执行7/14/21个分区；每个分区可能另有 OAuth 刷新。每日预算由服务器强制执行；关闭页面不再启动下一分区。</p>
        <label>历史周期 <select data-v2-gsc-history-days><option value="28">28天</option><option value="56">56天</option><option value="90" selected>90天</option></select></label>
        <label>每分区行数 <select data-v2-gsc-history-limit><option value="1000">1000</option><option value="2500" selected>2500</option><option value="5000">5000</option></select></label>
        <label><input type="checkbox" data-v2-gsc-history-joint> 国家＋设备联合维度（可选）</label>
        <label>每批查询上限 <select data-v2-gsc-history-size><option value="7">7</option><option value="14">14</option><option value="21">21</option></select></label>
        <p data-v2-gsc-history-budget aria-live="polite"></p>
        <button type="button" data-v2-gsc-history-plan>检查进度 · $0</button>
        <button type="button" data-v2-gsc-history-next disabled>同步下一批 · $0 Google API</button>
        <p data-v2-gsc-history-status aria-live="polite"></p><progress data-v2-gsc-history-progress value="0" max="1"></progress>
        <p data-v2-gsc-history-summary></p>
        <div data-v2-gsc-history-batch></div>
      </details>
      <div class="v2-gsc-performance-controls">
        <div class="v2-gsc-performance-tabs">
          <button type="button" class="active" data-v2-gsc-performance-view="queries">Queries</button>
          <button type="button" data-v2-gsc-performance-view="pages">Pages</button>
          <button type="button" data-v2-gsc-performance-view="cannibalization">Potential Cannibalization</button>
        </div>
        <label>Window
          <select data-v2-gsc-performance-days>
            <option value="7">7 days</option>
            <option value="28" selected>28 days</option>
            <option value="90">90 days</option>
          </select>
        </label>
      </div>

      <div class="v2-gsc-performance-status" data-v2-gsc-performance-status role="status">
        打开此 Tab 后从 D1 读取，不会自动请求 Google。
      </div>

      <div class="v2-gsc-performance-metrics">
        <article><span data-v2-gsc-performance-label="clicks">Clicks</span><b data-v2-gsc-performance-metric="clicks">—</b></article>
        <article><span data-v2-gsc-performance-label="impressions">Impressions</span><b data-v2-gsc-performance-metric="impressions">—</b></article>
        <article><span data-v2-gsc-performance-label="ctr">CTR</span><b data-v2-gsc-performance-metric="ctr">—</b></article>
        <article><span data-v2-gsc-performance-label="position">Avg Position</span><b data-v2-gsc-performance-metric="position">—</b></article>
        <article class="coverage"><span data-v2-gsc-performance-label="coverage">Stored Coverage</span><b data-v2-gsc-performance-metric="coverage">—</b><small data-v2-gsc-performance-comparison>—</small></article>
      </div>

      <div class="v2-gsc-performance-note" data-v2-gsc-performance-note>
        Search Console 的 query/page 数据可能受 Google 内部 top-row 限制影响；SEO Pro V2 还会明确标记自身同步行数上限。
      </div>

      <div class="v2-organic-table-shell">
        <table class="v2-organic-table v2-gsc-performance-table">
          <thead data-v2-gsc-performance-head-row></thead>
          <tbody data-v2-gsc-performance-body>
            <tr><td colspan="8" class="v2-organic-empty">尚未读取 GSC 数据。</td></tr>
          </tbody>
        </table>
      </div>
      <div class="v2-organic-summary" data-v2-gsc-performance-meta>D1 only · automatic reads $0</div>
      <button type="button" data-v2-gsc-performance-export disabled>导出已加载行 CSV</button>

      <div class="v2-gsc-page-query-panel" data-v2-gsc-page-query-panel hidden>
        <div class="v2-gsc-page-query-head">
          <div><b>Page Queries</b><span data-v2-gsc-page-query-url>—</span></div>
          <div class="v2-gsc-performance-actions">
            <button type="button" data-v2-gsc-page-query-export disabled>导出页面查询 CSV</button>
            <button type="button" data-v2-gsc-page-query-close>Close</button>
          </div>
        </div>
        <div class="v2-organic-table-shell">
          <table class="v2-organic-table v2-gsc-page-query-table">
            <thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th><th>Clicks Change</th><th>Action</th><th>Next</th></tr></thead>
            <tbody data-v2-gsc-page-query-body></tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

async function jsonFetch(fetchImpl, url, options = {}) {
  const response = await fetchImpl(url, {
    ...options,
    headers: { accept: "application/json", ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.ok) {
    const error = new Error(payload?.error?.message || "GSC request failed");
    error.code = payload?.error?.code;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function runGscPerformanceSync(fetchImpl, request, isCurrent) {
  const post = (data) => jsonFetch(fetchImpl, SYNC_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  if (request.backfill_days === 1) return post(request);

  const payload = await post({ ...request, bounded_backfill: true });
  const data = payload.data;
  if (data.status !== "success") return payload;
  for (const targetDate of data.remaining_dates) {
    if (!isCurrent()) break;
    let next;
    try {
      next = (await post({
        ...request,
        backfill_days: 1,
        target_date: targetDate,
        expected_property: data.property,
      })).data;
    } catch (error) {
      data.status = "partial";
      data.errors = [{ target_date: targetDate, code: error.code, message: error.message }];
      break;
    }
    data.synced_dates.push(...(next.synced_dates ?? []));
    data.skipped_dates.push(...(next.skipped_dates ?? []));
    data.truncated_partitions.push(...(next.truncated_partitions ?? []));
    if (next.status !== "success") {
      data.status = "partial";
      data.errors = next.errors;
      break;
    }
  }
  return payload;
}

function actionBadge(documentLike, action = {}) {
  const badge = documentLike.createElement("span");
  badge.className = "v2-organic-action";
  badge.dataset.action = action.code || "monitor";
  badge.textContent = action.label || "Monitor";
  badge.title = action.reason || "";
  return badge;
}

export function mountGscPerformanceTab({
  section,
  target,
  context,
  fetchImpl = globalThis.fetch,
  locationLike = globalThis.location,
  signal,
  activateTab,
} = {}) {
  if (!section || typeof fetchImpl !== "function") return () => {};
  const tab = section.querySelector('[data-v2-organic-tab="gsc"]');
  const sync = section.querySelector("[data-v2-gsc-performance-sync]");
  const backfill = section.querySelector("[data-v2-gsc-performance-backfill]");
  const settings = section.querySelector("[data-v2-gsc-performance-settings]");
  const days = section.querySelector("[data-v2-gsc-performance-days]");
  const status = section.querySelector("[data-v2-gsc-performance-status]");
  const body = section.querySelector("[data-v2-gsc-performance-body]");
  const head = section.querySelector("[data-v2-gsc-performance-head-row]");
  const meta = section.querySelector("[data-v2-gsc-performance-meta]");
  const note = section.querySelector("[data-v2-gsc-performance-note]");
  const viewButtons = [...section.querySelectorAll("[data-v2-gsc-performance-view]")];
  const pageQueryPanel = section.querySelector("[data-v2-gsc-page-query-panel]");
  const pageQueryUrl = section.querySelector("[data-v2-gsc-page-query-url]");
  const pageQueryBody = section.querySelector("[data-v2-gsc-page-query-body]");
  const pageQueryClose = section.querySelector("[data-v2-gsc-page-query-close]");
  const exportReport = section.querySelector("[data-v2-gsc-performance-export]");
  const exportPageQueries = section.querySelector("[data-v2-gsc-page-query-export]");
  const historyDays=section.querySelector("[data-v2-gsc-history-days]"),historyLimit=section.querySelector("[data-v2-gsc-history-limit]"),historyJoint=section.querySelector("[data-v2-gsc-history-joint]"),historyCheck=section.querySelector("[data-v2-gsc-history-plan]"),historyNext=section.querySelector("[data-v2-gsc-history-next]"),historyStatus=section.querySelector("[data-v2-gsc-history-status]"),historyProgress=section.querySelector("[data-v2-gsc-history-progress]"),historySummary=section.querySelector("[data-v2-gsc-history-summary]"),historyBatch=section.querySelector("[data-v2-gsc-history-batch]");
  const historySize=section.querySelector("[data-v2-gsc-history-size]"),historyBudget=section.querySelector("[data-v2-gsc-history-budget]");
  let historyPlan=null,historyGeneration=0,historyBusy=false;
  const invalidateHistory=()=>{historyGeneration++;historyPlan=null;if(historyNext)historyNext.disabled=true;if(historyStatus)historyStatus.textContent="请检查当前网站同步进度。";if(historySummary)historySummary.textContent="";if(historyBudget)historyBudget.textContent="";historyBatch?.replaceChildren();if(historyProgress){historyProgress.max=1;historyProgress.value=0;}};
  let activeView = "queries";
  let loadedKey = null;
  let connection = null;
  let reportGeneration = 0;
  let pageGeneration = 0;
  let reportData = null;
  let pageReport = null;

  const ownDomain = () => String(context?.get?.()?.domain ?? "").trim().toLowerCase();
  const targetDomain = () => hostname(target?.value);
  const isOwnSite = () => ownDomain() && targetDomain() === hostname(ownDomain());

  const panelStatus = (message, state = "info") => {
    status.textContent = message;
    status.dataset.state = state;
  };

  const closePageQueries = () => {
    pageGeneration++;
    pageReport = null;
    exportPageQueries.disabled = true;
    pageQueryPanel.hidden = true;
    pageQueryBody.replaceChildren();
  };

  const downloadReport = (data, pageUrl) => {
    if (!data?.rows?.length || !isOwnSite() || data.site_domain !== ownDomain()) return;
    const csv = gscReportCsv(data, { pageUrl, limit: REPORT_ROW_LIMIT });
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = ["gsc", data.site_domain, data.view, data.latest_date].filter(Boolean).join("-") + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderHead = () => {
    head.innerHTML = activeView === "pages"
      ? "<tr><th>Page</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th><th>Clicks Change</th><th>Action</th><th>Queries</th></tr>"
      : activeView === "cannibalization"
        ? "<tr><th>Query</th><th>Total Imp.</th><th>Primary Page</th><th>Pos</th><th>Share</th><th>Competing Page</th><th>Pos</th><th>Share</th><th>Signal</th><th>Next</th></tr>"
        : "<tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th><th>Clicks Change</th><th>Action</th><th>Next</th></tr>";
    viewButtons.forEach((button) => button.classList.toggle("active", button.dataset.v2GscPerformanceView === activeView));
  };

  const renderMetrics = (data) => {
    const summary = data?.summary ?? {};
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    const overlapView = activeView === "cannibalization";
    const labels = overlapView
      ? {
          clicks: "Candidates",
          impressions: "High Overlap",
          ctr: "Moderate",
          position: "Candidate Impressions",
          coverage: "Stored Coverage",
        }
      : {
          clicks: "Clicks",
          impressions: "Impressions",
          ctr: "CTR",
          position: "Avg Position",
          coverage: "Stored Coverage",
        };
    Object.entries(labels).forEach(([key, value]) => {
      const node = section.querySelector('[data-v2-gsc-performance-label="' + key + '"]');
      if (node) node.textContent = value;
    });

    const values = overlapView
      ? {
          clicks: number(rows.length),
          impressions: number(rows.filter((item) => item.severity === "high_overlap").length),
          ctr: number(rows.filter((item) => item.severity === "moderate_overlap").length),
          position: number(rows.reduce((sum, item) => sum + (finite(item.total_impressions) ?? 0), 0)),
          coverage: Number(summary.current_days ?? 0) + " / " + Number(summary.requested_days ?? 0),
        }
      : {
          clicks: number(summary.clicks),
          impressions: number(summary.impressions),
          ctr: percent(summary.ctr),
          position: number(summary.position, 2),
          coverage: Number(summary.current_days ?? 0) + " / " + Number(summary.requested_days ?? 0),
        };
    Object.entries(values).forEach(([key, value]) => {
      const node = section.querySelector('[data-v2-gsc-performance-metric="' + key + '"]');
      if (node) node.textContent = data ? value : "—";
    });
    const comparison = section.querySelector("[data-v2-gsc-performance-comparison]");
    comparison.textContent = overlapView
      ? "Current-window overlap review · " + gscCoverageLabel(data?.coverage)
      : summary.comparison_complete
        ? "Full comparison available"
        : gscCoverageLabel(data?.coverage);
  };

  const renderRows = (data) => {
    renderHead();
    body.replaceChildren();
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = activeView === "cannibalization" ? 10 : 8;
      td.className = "v2-organic-empty";
      td.textContent = data?.latest_date
        ? "当前窗口没有可展示的 GSC 行。"
        : "尚未同步 GSC 数据。先在 Settings 连接并映射 Property，然后点击上方 Sync。";
      tr.append(td);
      body.append(tr);
      return;
    }

    rows.forEach((item) => {
      const tr = document.createElement("tr");

      if (activeView === "cannibalization") {
        const queryCell=document.createElement("td");
        queryCell.textContent=item.query||"—";
        queryCell.className="v2-gsc-query";

        const total=document.createElement("td");
        total.textContent=number(item.total_impressions);

        const pageCell=(page)=>{
          const td=document.createElement("td");
          const link=document.createElement("a");
          link.href=page?.page_url||"#";
          link.target="_blank";
          link.rel="noopener noreferrer";
          link.className="v2-organic-url v2-gsc-page-url";
          link.textContent=page?.page_url||"—";
          td.append(link);
          return td;
        };
        const positionCell=(page)=>{
          const td=document.createElement("td");
          td.textContent=number(page?.position,2);
          return td;
        };
        const shareCell=(page)=>{
          const td=document.createElement("td");
          td.textContent=percent(page?.impression_share);
          return td;
        };

        const signal=document.createElement("td");
        const badge=actionBadge(document,item.action);
        badge.dataset.severity=item.severity||"review";
        signal.append(badge);

        const next=document.createElement("td");
        const research=document.createElement("button");
        research.type="button";
        research.className="v2-gsc-page-queries";
        research.dataset.v2GscResearchKeyword=item.query||"";
        research.textContent="Research";
        next.append(research);

        tr.append(
          queryCell,
          total,
          pageCell(item.primary_page),
          positionCell(item.primary_page),
          shareCell(item.primary_page),
          pageCell(item.competing_page),
          positionCell(item.competing_page),
          shareCell(item.competing_page),
          signal,
          next,
        );
        body.append(tr);
        return;
      }

      const primary = document.createElement("td");
      if (activeView === "pages") {
        const link = document.createElement("a");
        link.href = item.primary_key;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "v2-organic-url v2-gsc-page-url";
        link.textContent = item.primary_key;
        primary.append(link);
      } else {
        primary.textContent = item.primary_key || "—";
        primary.className = "v2-gsc-query";
      }

      const clicks = document.createElement("td"); clicks.textContent = number(item.clicks);
      const impressions = document.createElement("td"); impressions.textContent = number(item.impressions);
      const ctr = document.createElement("td"); ctr.textContent = percent(item.ctr);
      const position = document.createElement("td"); position.textContent = number(item.position, 2);
      const change = document.createElement("td"); change.textContent = changePercent(item.change?.clicks_percent);
      change.dataset.direction = finite(item.change?.clicks_percent) === null ? "neutral" : item.change.clicks_percent > 0 ? "up" : item.change.clicks_percent < 0 ? "down" : "neutral";
      const action = document.createElement("td"); action.append(actionBadge(document, item.action));

      if (activeView === "pages") {
        const queries = document.createElement("td");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "v2-gsc-page-queries";
        button.dataset.v2GscPageQueries = item.primary_key;
        button.textContent = "View Queries";
        queries.append(button);
        tr.append(primary, clicks, impressions, ctr, position, change, action, queries);
      } else {
        const next = document.createElement("td");
        const research = document.createElement("button");
        research.type = "button";
        research.className = "v2-gsc-page-queries";
        research.dataset.v2GscResearchKeyword = item.primary_key || "";
        research.textContent = "Research";
        next.append(research);
        tr.append(primary, clicks, impressions, ctr, position, change, action, next);
      }
      body.append(tr);
    });
  };

  const renderData = (data) => {
    renderMetrics(data);
    renderRows(data);
    note.textContent = data?.disclaimer || "Stored finalized Google Search Console data.";
    meta.textContent = [
      "D1 only · $0",
      activeView === "cannibalization" ? "Potential overlap · review signal only" : null,
      data?.latest_date ? "Latest stored date " + data.latest_date : "No sync yet",
      gscCoverageLabel(data?.coverage),
      data?.rows?.length ? data.rows.length + " loaded rows · up to " + REPORT_ROW_LIMIT + " per view" : null,
      data?.summary?.comparison_complete ? "comparison complete" : "comparison partial",
    ].join(" · ");
  };

  const clearReport = () => {
    reportGeneration++;
    loadedKey = null;
    reportData = null;
    exportReport.disabled = true;
    closePageQueries();
    renderData(null);
  };

  const load = async ({ force = false } = {}) => {
    const domain = ownDomain();
    if (!isOwnSite()) {
      clearReport();
      panelStatus("GSC 不用于竞争对手域名。切回当前 Site Profile 域名后再查看。", "warning");
      return;
    }
    const view = activeView;
    const windowDays = days.value;
    const key = [domain, view, windowDays].join(":");
    if (!force && loadedKey === key) return;
    clearReport();
    const id = reportGeneration;
    const currentReport = () => !signal?.aborted && id === reportGeneration &&
      isOwnSite() && domain === ownDomain() && view === activeView && windowDays === days.value;
    panelStatus("正在从 D1 读取 GSC Performance，本次不会访问 Google…", "info");
    try {
      const current = connection ?? (await jsonFetch(fetchImpl, STATUS_ENDPOINT)).data;
      if (!currentReport()) return;
      connection = current;
      const query = new URLSearchParams({
        site_domain: domain,
        view,
        days: windowDays,
        limit: String(REPORT_ROW_LIMIT),
      });
      const payload = await jsonFetch(fetchImpl, INTELLIGENCE_ENDPOINT + "?" + query.toString());
      if (!currentReport()) return;
      if (payload.data?.site_domain !== domain || payload.data?.view !== view) {
        throw new Error("返回的 GSC 报表范围与当前请求不一致。");
      }
      loadedKey = key;
      reportData = payload.data;
      renderData(reportData);
      exportReport.disabled = !reportData.rows?.length;
      if (reportData.latest_date) {
        panelStatus(
          reportData.summary?.comparison_complete
            ? "GSC Performance 已从 D1 读取，完整比较窗口可用，本次费用 $0。"
            : "GSC Performance 已从 D1 读取；当前比较窗口尚未同步完整，本次费用 $0。",
          reportData.summary?.comparison_complete ? "success" : "warning",
        );
      } else if (!current?.connected) {
        panelStatus("Google Search Console 尚未连接。请到 GSC Settings 完成只读 OAuth。", "warning");
      } else if (!current?.mappings?.some(item => item.site_domain === domain)) {
        panelStatus("当前网站尚未映射 Search Console Property。请到 GSC Settings 完成映射。", "warning");
      } else {
        panelStatus("当前窗口尚无已同步的 Search Console 数据。", "info");
      }
    } catch (error) {
      if (currentReport()) panelStatus(error.message || "GSC Performance 读取失败", "error");
    }
  };

  const loadPageQueries = async (pageUrl) => {
    if (!isOwnSite() || activeView !== "pages" || !reportData) return;
    closePageQueries();
    const id = pageGeneration;
    const domain = ownDomain();
    const currentPage = () => !signal?.aborted && id === pageGeneration && isOwnSite() && domain === ownDomain();
    pageQueryPanel.hidden = false;
    pageQueryUrl.textContent = pageUrl;
    pageQueryBody.innerHTML = '<tr><td colspan="8" class="v2-organic-empty">正在读取页面 Queries…</td></tr>';
    try {
      const query = new URLSearchParams({
        site_domain: domain,
        view: "query_page",
        days: days.value,
        limit: String(REPORT_ROW_LIMIT),
        page_url: pageUrl,
      });
      const payload = await jsonFetch(fetchImpl, INTELLIGENCE_ENDPOINT + "?" + query.toString());
      if (!currentPage()) return;
      if (payload.data?.site_domain !== domain || payload.data?.view !== "query_page") {
        throw new Error("返回的 GSC 页面查询范围与当前请求不一致。");
      }
      pageQueryBody.replaceChildren();
      const rows = payload.data.rows ?? [];
      if (!rows.length) {
        pageQueryBody.innerHTML = '<tr><td colspan="8" class="v2-organic-empty">当前已存数据没有这个页面的 Query+Page 行。</td></tr>';
        return;
      }
      pageReport = { data: payload.data, pageUrl };
      exportPageQueries.disabled = false;
      rows.forEach((item) => {
        const tr = document.createElement("tr");
        const values = [
          item.primary_key || "—",
          number(item.clicks),
          number(item.impressions),
          percent(item.ctr),
          number(item.position, 2),
          changePercent(item.change?.clicks_percent),
        ];
        values.forEach((value, index) => {
          const td = document.createElement("td");
          td.textContent = value;
          if (index === 0) td.className = "v2-gsc-query";
          tr.append(td);
        });
        const action = document.createElement("td");
        action.append(actionBadge(document, item.action));
        const next = document.createElement("td");
        const research = document.createElement("button");
        research.type = "button";
        research.className = "v2-gsc-page-queries";
        research.dataset.v2GscResearchKeyword = item.primary_key || "";
        research.textContent = "Research";
        next.append(research);
        tr.append(action, next);
        pageQueryBody.append(tr);
      });
    } catch (error) {
      if (!currentPage()) return;
      const row = pageQueryBody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 8;
      cell.className = "v2-organic-empty";
      cell.textContent = error.message || "Page Queries 读取失败";
      pageQueryBody.replaceChildren(row);
    }
  };

  const loadHistory=async()=>{
    invalidateHistory();const id=historyGeneration,domain=ownDomain();
    if(!domain||!isOwnSite()){if(historyStatus)historyStatus.textContent="请选择当前管理网站。";return;}
    if(historyStatus)historyStatus.textContent="读取 D1 同步记录…";
    try{
      const q=new URLSearchParams({site_domain:domain,days:historyDays.value,row_limit:historyLimit.value,joint:historyJoint.checked?"1":"0",batch_size:historySize?.value??"7"});
      const p=await jsonFetch(fetchImpl,HISTORY_ENDPOINT+"?"+q);if(id!==historyGeneration)return;
      historyPlan=p.data;const d=p.data,c=d.counts??{},b=d.budget;
      if(historyBudget)historyBudget.textContent=b?"今日 UTC · Property "+b.property_used+"/"+b.property_limit+" · 全工具 "+b.global_used+"/"+b.global_limit+" · 可用 "+b.remaining+" · 重置 "+b.reset_at+(b.busy?" · 其他同步进行中":""):"预算不可用";
      if(historyProgress){historyProgress.max=d.total||1;historyProgress.value=c.synced||0;}
      if(historySummary)historySummary.textContent=d.start+" – "+d.end+" · 未达到行数上限 "+c.synced+"/"+d.total+" 分区 · 完整记录日期 "+d.fully_synced_days+"/"+d.days+" · 达上限 "+c.capped+" · 缺失 "+c.missing+" · 待重试 "+c.retry+" · 需提高上限 "+c.needs_higher_cap;
      if(historyStatus)historyStatus.textContent=d.remaining_eligible?"下一批 "+d.next_batch.length+" 个分区，待处理 "+d.remaining_eligible+" 个。":"当前设置无可继续同步的分区；已达上限不等于完整数据。";
      for(const x of d.next_batch??[]){const p=document.createElement("p");p.textContent=x.target_date+" · "+x.dimension_set+" · "+x.row_limit_per_set+" rows";historyBatch?.append(p);}
      if(historyNext)historyNext.disabled=historyBusy||!b||b.busy||!d.next_batch?.length;
    }catch(e){if(id===historyGeneration&&historyStatus)historyStatus.textContent=e.message||"计划读取失败";}
  };
  const runHistory=async()=>{
    if(historyBusy||historyPlan?.budget?.busy||!historyPlan?.next_batch?.length||!isOwnSite())return;
    const plan=historyPlan,id=historyGeneration,domain=ownDomain();historyBusy=true;
    historyNext.disabled=true;historyCheck.disabled=true;sync.disabled=true;backfill.disabled=true;
    let completed=0,failure=null;
    try{
      for(const x of plan.next_batch){
        if(id!==historyGeneration||domain!==ownDomain()||!isOwnSite())break;
        if(historyStatus)historyStatus.textContent="同步 "+(completed+1)+"/"+plan.next_batch.length+" · "+x.target_date+" · "+x.dimension_set;
        const p=await jsonFetch(fetchImpl,SYNC_ENDPOINT,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({site_domain:domain,expected_property:plan.property,target_date:x.target_date,dimension_sets:[x.dimension_set],row_limit_per_set:x.row_limit_per_set,backfill_days:1,history_partition:true})});
        if(p.data?.status!=="success"||p.data?.errors?.length)throw Error("分区同步失败，已暂停。");
        completed++;
      }
    }catch(e){failure=e.message||"同步失败";}
    finally{
      historyBusy=false;historyCheck.disabled=false;sync.disabled=false;backfill.disabled=false;
      if(id===historyGeneration){await loadHistory();if(historyStatus)historyStatus.textContent="本批完成 "+completed+" 个分区。"+(failure?" 已停止："+failure:" 继续前请检查剩余进度。");}
      if (completed > 0 && !signal?.aborted && domain === ownDomain() && isOwnSite()) {
        await load({ force: true });
      }
    }
  };
  for(const n of [historyDays,historyLimit,historyJoint,historySize])n?.addEventListener("change",invalidateHistory,{signal});
  historyCheck?.addEventListener("click",loadHistory,{signal});
  historyNext?.addEventListener("click",runHistory,{signal});
  const runSync = async (backfillDays = 1) => {
    const domain = ownDomain();
    if (!domain || !isOwnSite()) {
      panelStatus("只能同步当前 Site Profile 自己的 GSC 数据。", "warning");
      return;
    }
    sync.disabled = true;
    backfill.disabled = true;
    if(historyNext)historyNext.disabled=true;if(historyCheck)historyCheck.disabled=true;
    const currentSite = () => !signal?.aborted && isOwnSite() && domain === ownDomain();
    const multiDay = backfillDays > 1;
    panelStatus(
      multiDay
        ? "正在回填最近 7 个 finalized 日期中尚未成功同步的日期；每组最多 1,000 行，Google API 费用 $0…"
        : "正在同步 Google Search Console 最新 finalized 单日数据；Google API 费用 $0…",
      "info",
    );
    try {
      const payload = await runGscPerformanceSync(fetchImpl, {
        site_domain: domain,
        dimension_sets: ["query", "page", "query_page", ...(section.querySelector("[data-v2-gsc-market-sync]")?.checked?["query_page_country_device"]:[])],
        row_limit_per_set: multiDay ? 1000 : 2500,
        backfill_days: backfillDays,
      }, currentSite);
      if (!currentSite()) return;
      loadedKey = null;
      connection = null;
      await load({ force: true });
      if (!currentSite()) return;
      const truncated = payload.data?.truncated_partitions ?? [];
      const syncedDates = payload.data?.synced_dates ?? [];
      const skippedDates = payload.data?.skipped_dates ?? [];
      if (payload.data?.status !== "success") {
        const failure = payload.data?.errors?.[0];
        const details = [failure?.target_date, failure?.message].filter(Boolean).join(" · ");
        panelStatus(
          "GSC 同步已停止。有分区写入 " + syncedDates.length + " 个日期，跳过 " + skippedDates.length +
          " 个已完成日期；" + truncated.length + " 个分区达到行数上限。请检查历史同步中心后重试。" +
          (details ? " " + details : ""),
          "warning",
        );
      }
      else if (truncated.length) {
        panelStatus(
          "GSC 已同步 " + syncedDates.length + " 个日期，跳过 " + skippedDates.length +
          " 个已完成日期；" + truncated.length + " 个 date/dimension 分区达到行数上限并标记为 partial。",
          "warning",
        );
      } else if (!syncedDates.length && skippedDates.length) {
        panelStatus("所选日期都已成功同步，本次未访问 Google、未写入 D1。", "success");
      } else {
        panelStatus(
          multiDay
            ? "GSC 回填完成：同步 " + syncedDates.length + " 个日期，跳过 " + skippedDates.length + " 个已完成日期。"
            : "GSC 最新 finalized 单日数据同步完成，已写入 D1。",
          "success",
        );
      }
    } catch (error) {
      if (currentSite()) panelStatus(error.message || "GSC 同步失败", "error");
    } finally {
      sync.disabled = false;
      backfill.disabled = false;
      if(historyCheck)historyCheck.disabled=false;invalidateHistory();
    }
  };

  tab?.addEventListener("click", () => {
    activateTab?.(section, "gsc");
    load();
  }, { signal });
  viewButtons.forEach((button) => button.addEventListener("click", () => {
    activeView = button.dataset.v2GscPerformanceView;
    load({ force: true });
  }, { signal }));
  days.addEventListener("change", () => {
    load({ force: true });
  }, { signal });
  sync.addEventListener("click", () => runSync(1), { signal });
  backfill.addEventListener("click", () => runSync(7), { signal });
  settings.addEventListener("click", () => {
    if (locationLike) locationLike.hash = "settings";
  }, { signal });
  const researchKeyword = (keyword) => {
    const value = String(keyword || "").trim();
    if (!value) return;
    const input = section.closest(".v2-app-shell")?.querySelector("#keyword") || document.querySelector("#keyword");
    if (input) {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (locationLike) locationLike.hash = "keywords";
  };

  body.addEventListener("click", (event) => {
    const research = event.target.closest("[data-v2-gsc-research-keyword]");
    if (research) {
      researchKeyword(research.dataset.v2GscResearchKeyword);
      return;
    }
    const button = event.target.closest("[data-v2-gsc-page-queries]");
    if (button) loadPageQueries(button.dataset.v2GscPageQueries);
  }, { signal });
  pageQueryBody.addEventListener("click", (event) => {
    const research = event.target.closest("[data-v2-gsc-research-keyword]");
    if (research) researchKeyword(research.dataset.v2GscResearchKeyword);
  }, { signal });
  pageQueryClose.addEventListener("click", closePageQueries, { signal });
  exportReport.addEventListener("click", () => downloadReport(reportData), { signal });
  exportPageQueries.addEventListener("click", () => downloadReport(pageReport?.data, pageReport?.pageUrl), { signal });

  const reset = () => {
    invalidateHistory();
    clearReport();
    connection = null;
    panelStatus("点击 GSC Performance 从 D1 读取当前网站报表。");
  };
  target?.addEventListener("input", reset, { signal });
  let lastDomain = ownDomain();
  const unsubscribe = context?.subscribe?.(() => {
    const domain = ownDomain();
    if (domain === lastDomain) return;
    lastDomain = domain;
    reset();
  }) ?? (() => {});
  renderHead();
  return () => unsubscribe();
}
