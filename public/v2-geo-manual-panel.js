import { GEO_COLUMNS, MAX_GEO_FILE, parseManualGeoCsv, summarizeManualGeo } from "./v2-geo-observations.js";

export function createManualGeoPanel() {
  const panel = document.createElement("details");
  panel.className = "v2-ai-panel v2-ai-manual-geo";
  panel.innerHTML = `
    <summary>手工 GEO 观察 · 本地 CSV</summary>
    <p>使用自行记录的 AI 回答和引用，按平台、市场、语言查看。文件仅在当前页面内存处理。结果只描述这些样本。</p>
    <form class="v2-ai-manual-geo-form">
      <label>品牌名称（用于匹配回答）<input name="brand" maxlength="100" required></label>
      <label>观察 CSV<input name="observations" type="file" accept=".csv,text/csv" required></label>
      <div class="v2-ai-actions">
        <button type="submit">分析文件</button>
        <button type="button" class="secondary-action" data-geo-template>下载空白 CSV 模板</button>
      </div>
    </form>
    <p>最多 2 MB、1,500 条。市场用两位国家代码；日期用 YYYY-MM-DD 或带时区的 ISO 时间。引用 URL 用 | 分隔。完整记录（含确认无引用）填 captured，部分记录填 partial。建议在 engine 中记录平台和模型版本。</p>
    <p class="v2-ai-status" data-geo-status role="status"></p>
    <div data-geo-results hidden>
      <label>样本范围<select data-geo-group></select></label>
      <p data-geo-metrics></p>
      <p>提及按输入的品牌名称匹配；引用按当前网站域名及子域匹配。部分引用只计入已见引用，分母为零时显示「—」。</p>
      <button type="button" data-geo-export>导出当前范围 JSON</button>
      <details>
        <summary data-geo-preview>样本证据</summary>
        <div class="v2-ai-tablewrap">
          <table>
            <thead><tr><th>观察时间</th><th>提问</th><th>来源</th><th>品牌提及</th><th>本站引用</th><th>引用记录</th></tr></thead>
            <tbody data-geo-rows></tbody>
          </table>
        </div>
      </details>
    </div>`;
  return panel;
}

function download(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ratio(numerator, denominator) {
  if (!denominator) return "—（0 条可用）";
  const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
  return numerator + "/" + denominator + "（" + percent.format(numerator / denominator) + "）";
}

const coverageLabel = { captured: "完整记录", partial: "部分记录", unknown: "未知" };
const errors = {
  SAMPLE_HEADER: "缺少必填列。请参照空白模板。",
  DUPLICATE_HEADER: "表头包含重复列。",
  INVALID_CSV: "CSV 引号格式无效。",
  ROW_LIMIT: "最多导入 1,500 条样本。",
};

export function mountManualGeo(panel, context) {
  const form = panel.querySelector("form");
  const status = panel.querySelector("[data-geo-status]");
  const results = panel.querySelector("[data-geo-results]");
  const select = panel.querySelector("[data-geo-group]");
  const metrics = panel.querySelector("[data-geo-metrics]");
  const body = panel.querySelector("[data-geo-rows]");
  const preview = panel.querySelector("[data-geo-preview]");
  const submit = form.querySelector('[type="submit"]');
  let domain = "";
  let generation = 0;
  let groups = [];
  let meta = null;

  function clearResults() {
    groups = [];
    meta = null;
    results.hidden = true;
    select.replaceChildren();
    metrics.textContent = "";
    body.replaceChildren();
  }

  function renderGroup() {
    const group = groups[Number(select.value)];
    if (!group) return;
    const dates = group.rows.map(row => row.observedAt.slice(0, 10)).sort();
    metrics.textContent = [
      dates[0] + " 至 " + dates.at(-1) + " · " + group.rows.length + " 条样本",
      "品牌提及率 " + ratio(group.mentions, group.answerSamples),
      "本站引用率 " + ratio(group.citationHits, group.citationSamples),
      "本站已见引用 " + group.observedCitationHits + " 条样本",
    ].join(" · ");
    const evidence = group.rows.slice(0, 25);
    preview.textContent = "样本证据（显示 " + evidence.length + "/" + group.rows.length + " 条）";
    body.replaceChildren(...evidence.map(row => {
      const tr = document.createElement("tr");
      for (const value of [
        row.observedAt, row.prompt, row.source || "未注明",
        row.answer ? (row.mentioned ? "有" : "未匹配") : "无回答",
        row.cited ? "有" : row.citationCoverage === "captured" ? "未匹配" : "未知",
        coverageLabel[row.citationCoverage],
      ]) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      return tr;
    }));
  }

  async function importSamples(event) {
    event.preventDefault();
    const id = ++generation;
    clearResults();
    const file = form.elements.observations.files[0];
    const brand = form.elements.brand.value.trim();
    if (!domain || !brand || !file || !/\.csv$/iu.test(file.name) || file.size > MAX_GEO_FILE) {
      status.textContent = "请选择站点，填写品牌名称，并选择 2 MB 以内的 CSV 文件。";
      return;
    }
    submit.disabled = true;
    status.textContent = "正在读取本地文件…";
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id !== generation) return;
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
        : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
      const imported = parseManualGeoCsv(new TextDecoder(encoding, { fatal: true }).decode(bytes));
      const { rows, duplicates, skipped, ignoredUrls } = imported;
      status.textContent = "有效 " + rows.length + " 条 · 重复 " + duplicates + " 条 · 跳过 " + skipped +
        " 条 · 忽略或超限 URL " + ignoredUrls + " 条";
      if (!rows.length) return;
      meta = { source: "manual_csv", domain, brand, valid_samples: rows.length, duplicates, skipped, ignoredUrls };
      groups = summarizeManualGeo(rows, domain, brand);
      groups.forEach((group, index) => select.add(new Option([group.engine, group.market, group.language].join(" · "), index)));
      results.hidden = false;
      renderGroup();
    } catch (error) {
      if (id === generation) status.textContent = errors[error.message] || "读取失败，请使用 UTF-8 或带 BOM 的 UTF-16 CSV。";
    } finally {
      if (id === generation) submit.disabled = !domain;
    }
  }

  const stop = context.subscribe(scope => {
    const next = String(scope?.domain ?? "").trim().toLowerCase().replace(/\.$/, "");
    if (next === domain) return;
    domain = next;
    generation++;
    clearResults();
    form.reset();
    submit.disabled = !domain;
    status.textContent = domain ? "当前比对网站 " + domain : "请先选择网站。";
  });
  submit.disabled = !domain;
  if (!domain) status.textContent = "请先选择网站。";

  const template = () => download(GEO_COLUMNS.join(",") + "\n", "text/csv;charset=utf-8", "geo-observations-template.csv");
  const exportGroup = () => {
    const group = groups[Number(select.value)];
    if (!meta || !group) return;
    const report = { ...meta, limitations: "User-supplied sample only. Mention matches use the entered brand name. Citation rates use fully captured samples.", scope: group };
    download(JSON.stringify(report, null, 2), "application/json", "geo-manual-observations.json");
  };
  const listeners = [
    [form, "submit", importSamples],
    [select, "change", renderGroup],
    [panel.querySelector("[data-geo-template]"), "click", template],
    [panel.querySelector("[data-geo-export]"), "click", exportGroup],
  ];
  listeners.forEach(([node, type, callback]) => node.addEventListener(type, callback));

  return () => {
    generation++;
    clearResults();
    form.reset();
    stop?.();
    listeners.forEach(([node, type, callback]) => node.removeEventListener(type, callback));
  };
}
