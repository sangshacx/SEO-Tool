const REASONS = {
  cache_missing: "无缓存",
  cache_time_unusable: "缓存时间不可用或超出 7 天",
  observation_stale: "SERP 观察时间已超过 7 天",
  sample_too_small: "不足 5 个不同的前十自然搜索 URL",
  observation_time_unknown: "SERP 观察时间缺失或无效",
  observations_too_far_apart: "两次 SERP 观察相差超过 3 天",
  intent_unknown: "缺少搜索意图",
  intent_differs: "搜索意图不同",
  high_overlap_same_intent: "URL 重叠较高，记录的搜索意图相同",
  low_overlap: "URL 重叠较低",
  overlap_inconclusive: "URL 重叠不足以归类",
  sample_unavailable: "至少一个关键词没有可用样本",
};

const DECISIONS = {
  same_page_candidate: "共用页面候选",
  separate_page_review: "独立页面复核",
  manual_review: "人工复核",
  evidence_missing: "证据不足",
};

export function mountPageMapping({ panel, getState, saveTarget, fetchImpl = fetch }) {
  let generation = 0;
  const el = (tag, value) => {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    return node;
  };

  function render() {
    const id = ++generation;
    let analysisVersion = 0;
    const { scope, items } = getState();
    panel.replaceChildren(
      el("h3", "Keyword Mapping · SERP 证据与目标页面"),
      el("p", "选择 1–20 个关键词，仅使用当前市场的缓存。目标 URL 由你分配。"),
    );
    if (!scope || !items.length) {
      panel.append(el("p", "先添加当前市场关键词。"));
      return;
    }
    const list = el("div"), result = el("div"), run = el("button", "分析已选关键词 · $0");
    result.setAttribute("aria-live", "polite");
    run.type = "button";
    const invalidateResult = (message) => {
      analysisVersion++;
      result.textContent = message;
    };
    const picks = items.map((item, index) => {
      const row = el("div"), label = el("label"), check = el("input"), url = el("input");
      const save = el("button", "保存目标URL"), message = el("span");
      check.type = "checkbox";
      check.checked = index < 20;
      check.addEventListener("change", () => invalidateResult("选择已改变，请重新分析。"));
      label.append(check, document.createTextNode(" " + item.keyword));
      url.type = "url";
      url.value = item.target_url ?? "";
      url.placeholder = "https://" + scope.domain + "/actual-page/";
      url.setAttribute("aria-label", item.keyword + " 目标URL");
      save.type = "button";
      save.addEventListener("click", () => {
        if (id !== generation) return;
        try {
          saveTarget(item.keyword, url.value, scope.key);
          message.textContent = " 已保存（未验证）";
          invalidateResult("目标已修改，请重新分析。");
        } catch (error) {
          message.textContent = " " + error.message;
        }
      });
      row.append(label, url, save, message);
      list.append(row);
      return { item, check };
    });
    list.style.maxHeight = "400px";
    list.style.overflowY = "auto";
    panel.append(list, run, result);

    run.addEventListener("click", async () => {
      const chosen = picks.filter(({ check }) => check.checked);
      if (!chosen.length || chosen.length > 20) {
        result.textContent = "请选择1–20个关键词。";
        return;
      }
      const version = ++analysisVersion;
      const current = () => id === generation && version === analysisVersion && getState().scope?.key === scope.key;
      run.disabled = true;
      result.textContent = "正在读取缓存…";
      try {
        const response = await fetchImpl("/api/v2/content/page-mapping", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            domain: scope.domain, location_code: scope.location_code, language_code: scope.language_code,
            keywords: chosen.map(({ item }) => ({ keyword: item.keyword, intent: item.intent, target_url: item.target_url ?? null })),
          }),
        });
        const payload = await response.json();
        if (!current()) return;
        if (!response.ok || !payload.ok) throw new Error(payload.error?.message ?? "读取失败");
        const data = payload.data;
        result.replaceChildren(el("p", [
          "有可比较 URL 的关键词 " + data.coverage.available + " / " + data.coverage.keywords,
          "观察时间已知 " + (data.coverage.observation_time_known ?? "未知"),
          "DataForSEO $0",
        ].join(" · ")));
        for (const item of data.items) {
          result.append(el("p", [
            item.keyword, REASONS[item.reason], "样本 URL " + item.result_count,
            "SERP 观察 " + (item.observed_at ?? "未知"), "缓存写入 " + (item.date ?? "未知"),
            "人工目标：" + (item.target_url ?? "未分配"),
            "样本中本站 URL：" + (item.observed_own_urls.join("；") || "未观察到"),
          ].filter(Boolean).join(" · ")));
        }
        const details = el("details");
        details.open = true;
        details.append(el("summary", "查看关键词对比（" + data.pairs.length + " 对）"));
        for (const pair of data.pairs) {
          details.append(el("p", [
            pair.first + " ↔ " + pair.second, DECISIONS[pair.decision], REASONS[pair.reason],
            pair.overlap_pct == null ? "无可比数据" : pair.shared_count + " 个相同 URL / " + pair.overlap_pct + "%",
            pair.assignment_conflict ? "目标分配与证据不一致，请复核" : null,
          ].filter(Boolean).join(" · ")));
        }
        result.append(details, el("p", data.note));
      } catch (error) {
        if (current()) result.textContent = error.message;
      } finally {
        run.disabled = false;
      }
    });
  }
  return { render, clear() { generation++; panel.replaceChildren(); } };
}
