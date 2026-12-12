import { encodeCsvRows } from "./v2-organic-keywords-export.js";

const endpoint = "/api/v2/organic/technical-evidence";
const maxUrls = 10;
const reportStates = { observed: "有缓存证据", cache_miss: "无新鲜缓存", unavailable: "读取不可用" };
const reportReasons = {
  NO_FRESH_CACHE: "过去 24 小时内没有可用的检查缓存。",
  GSC_PROPERTY_MISMATCH: "该 URL 未匹配当前站点的 Search Console 属性。",
  MANAGED_SITE_REQUIRED: "该 URL 不在当前站点允许检查的域名范围内。",
  BINDINGS_MISSING: "当前环境无法访问站点数据库或检查缓存。",
};

export function parseTechnicalReportUrls(input, target) {
  const urls = new Set();
  const rejectedLines = [];
  String(input ?? "").split(/\r?\n/u).forEach((line, index) => {
    const value = line.trim();
    if (!value) return;
    try {
      const url = new URL(value);
      url.hash = "";
      if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.href.length > 2048 ||
          !target || (url.hostname !== target && !url.hostname.endsWith("." + target))) {
        throw Error("Invalid audit URL");
      }
      urls.add(url.href);
    } catch {
      rejectedLines.push(index + 1);
    }
  });
  if (urls.size > maxUrls) throw Error("每次最多 10 个不重复的 URL。");
  return { urls: [...urls], rejectedLines };
}

export async function readTechnicalCacheReport({ target, urls, fetchImpl = fetch, signal }) {
  if (urls.length > maxUrls) throw Error("每次最多 10 个不重复的 URL。");
  const results = [];
  for (const url of urls) {
    signal?.throwIfAborted();
    const row = { url, state: "unavailable", reason: "TECHNICAL_READ_UNAVAILABLE" };
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ target, page: url, kind: "inspection", allow_google_request: false }),
      });
      const { ok, data, meta, error } = await response.json();
      if (response.ok && ok && meta?.source === "cache_miss" && data?.available === false) {
        Object.assign(row, { state: "cache_miss", reason: "NO_FRESH_CACHE" });
      } else if (response.ok && ok && meta?.source === "cache" && meta.provider_requests === 0 &&
                 data?.source === "google_url_inspection" && data?.scope === "google_index_snapshot" &&
                 data.requested_page === url && data.available !== false) {
        Object.assign(row, { state: "observed", reason: null, checkedAt: meta.checked_at, evidence: data });
      } else if (typeof error?.code === "string" && /^[A-Z_0-9]{1,80}$/.test(error.code)) {
        row.reason = error.code;
      } else if (response.ok && ok) {
        row.reason = "UNEXPECTED_CACHE_RESPONSE";
      }
    } catch {
      // Preserve per-URL network failures rather than discarding other rows.
    }
    signal?.throwIfAborted();
    results.push(row);
  }
  return results;
}

export function technicalCacheReportCsv(target, rows) {
  const columns = [
    "Target", "URL", "Evidence State", "Reason Code", "Source", "Checked At", "Last Google Crawl",
    "Robots", "Indexing State", "Google Fetch State", "Coverage", "Verdict", "User Canonical", "Google Canonical",
    "Property", "Limitations",
  ];
  return encodeCsvRows([columns, ...rows.map(row => [
    target, row.url, row.state, row.reason, row.evidence ? "Google URL Inspection cache" : null,
    row.checkedAt, row.evidence?.last_crawl_time, row.evidence?.robots_txt_state, row.evidence?.indexing_state,
    row.evidence?.page_fetch_state, row.evidence?.coverage_state, row.evidence?.verdict, row.evidence?.user_canonical,
    row.evidence?.google_canonical, row.evidence?.property,
    "Google index record. HTTP status and current page indexability require independent verification.",
  ])]);
}

export const technicalCacheReportMarkup = `
  <details class="v2-organic-opportunity-note" data-v2-technical-cache-report>
    <summary>批量技术诊断 · 仅缓存</summary>
    <p>最多 10 个当前站点的 HTTPS URL，每行一个。读取已有 Google URL Inspection 记录，无实时抓取。Google 抓取状态与实时 HTTP 状态口径不同。</p>
    <label>待查 URL<textarea data-v2-tech-batch-urls rows="4" maxlength="22000" placeholder="https://example.com/page/"></textarea></label>
    <button type="button" data-v2-tech-batch-read>读取缓存报告 · $0</button>
    <button type="button" data-v2-tech-batch-export disabled>导出证据 CSV</button>
    <p data-v2-tech-batch-status role="status"></p>
    <div class="v2-organic-table-shell">
      <table class="v2-organic-table">
        <thead><tr><th>URL</th><th>证据状态</th><th>检查时间</th><th>Robots</th><th>索引状态</th><th>Google 抓取状态</th><th>Google canonical</th></tr></thead>
        <tbody data-v2-tech-batch-rows></tbody>
      </table>
    </div>
  </details>`;

export function mountTechnicalCacheReport({ section, getTarget, fetchImpl, signal }) {
  const panel = section.querySelector("[data-v2-technical-cache-report]");
  if (!panel) return () => {};
  const node = name => panel.querySelector("[data-v2-tech-batch-" + name + "]");
  const urlsInput = node("urls"), read = node("read"), download = node("export"), status = node("status"), body = node("rows");
  let active = null;
  let report = null;
  const clear = () => {
    active?.abort();
    active = null;
    report = null;
    read.disabled = false;
    download.disabled = true;
    body.replaceChildren();
    status.textContent = "";
  };

  urlsInput.addEventListener("input", clear, { signal });
  signal?.addEventListener("abort", clear, { once: true });
  read.addEventListener("click", async () => {
    clear();
    const target = getTarget();
    if (!target) {
      status.textContent = "请先选择已管理的网站。";
      return;
    }
    let parsed;
    try { parsed = parseTechnicalReportUrls(urlsInput.value, target); }
    catch (error) { status.textContent = error.message; return; }
    if (parsed.rejectedLines.length) {
      status.textContent = "请核对第 " + parsed.rejectedLines.join("、") + " 行。仅支持本站 HTTPS URL，且不能包含查询参数或凭据。";
      return;
    }
    if (!parsed.urls.length) {
      status.textContent = "请输入至少一个本站 URL。";
      return;
    }
    const controller = new AbortController();
    active = controller;
    read.disabled = true;
    status.textContent = "正在读取 " + parsed.urls.length + " 个 URL 的缓存…";
    try {
      const rows = await readTechnicalCacheReport({ target, urls: parsed.urls, fetchImpl, signal: controller.signal });
      if (controller.signal.aborted || target !== getTarget()) return;
      report = { target, rows };
      for (const row of rows) {
        const tr = body.insertRow();
        tr.insertCell().textContent = row.url;
        const stateCell = tr.insertCell();
        stateCell.textContent = reportStates[row.state];
        if (row.reason) {
          const detail = section.ownerDocument.createElement("div");
          detail.textContent = Object.hasOwn(reportReasons, row.reason)
            ? reportReasons[row.reason] : "未能读取检查缓存（" + row.reason + "）。";
          stateCell.append(detail);
        }
        for (const value of [
          row.checkedAt, row.evidence?.robots_txt_state,
          row.evidence?.indexing_state, row.evidence?.page_fetch_state, row.evidence?.google_canonical,
        ]) tr.insertCell().textContent = value ?? "—";
      }
      const counts = Object.entries(reportStates).map(([state, label]) =>
        label + " " + rows.filter(row => row.state === state).length + " 条");
      status.textContent = ["Google URL Inspection 缓存", ...counts].join(" · ");
      download.disabled = false;
    } catch {
      if (!controller.signal.aborted) status.textContent = "无法生成缓存报告。";
    } finally {
      if (active === controller) read.disabled = false;
    }
  }, { signal });
  download.addEventListener("click", () => {
    if (!report || report.target !== getTarget()) return;
    const csv = technicalCacheReportCsv(report.target, report.rows);
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = section.ownerDocument.createElement("a");
    link.href = url;
    link.download = "technical-evidence-" + report.target + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, { signal });
  return clear;
}
