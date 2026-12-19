# SEO-Tool V3 路线图

## Site Explorer 全球范围正式上线（2026-12-20，Asia/Hong_Kong）

已发布 [PR #29](https://github.com/sangshacx/SEO-Tool/pull/29)。真实全球关键词的行级核对仍需可用缓存，未经单独批准不得付费取样。后续应区分正式站和预览站的环境标签，正式入口目前仍显示 `ALPHA · PREVIEW`。继续排查非活动工作区的 D1 读取。

## Site Explorer 全球预览验收（2026-12-20，Asia/Hong_Kong）

PR #29 需项目所有者批准后才能合并和发布。全球真实数据仍待同范围缓存可用时按行核验。无缓存时禁止自动开启付费刷新。下一步继续评估 D1 读取，尤其是进入非 AI 工作区时 AI 可见度的缓存请求。

## GSC 发布后用量验证（2026-12-16，Asia/Hong_Kong）

- 0032 已应用，PR #27 已上线。在正常使用中按相同站点、报表范围与时间窗口核对 D1 Query Insights，分别记录首次读取、缓存命中以及剩余明细扫描。避免为取样批量重算或同步。

## 全球总览发布后验收（2026-12-15，Asia/Hong_Kong）

- 全球范围已上线。正式站点的登录后页面和首份真实全球快照仍待核验。更新首份快照前须得到明确的付费确认。PR #27 的 GSC 汇总读取优化依维护者要求暂缓。

- PR #27 已获发布批准，生产迁移 0032 因 D1 日额度耗尽暂停。只读复查确认未落地，待额度重置后按原顺序继续。 [迁移运行](https://github.com/sangshacx/SEO-Tool/actions/runs/49483501879) · [只读复查](https://github.com/sangshacx/SEO-Tool/actions/runs/49483691813)

- PR #27 的迁移与读取量已在临时 Cloudflare D1 验收。生产迁移、合并与部署仍待批准。发布后优先对比同一窗口的 D1 用量。 [本地 D1 验收](https://github.com/sangshacx/SEO-Tool/actions/runs/49481824351)

- GSC 比较汇总复用已通过离线回归和隔离部署。待对已核对的预览绑定验证迁移 0032 和实际 D1 读取变化，生产迁移及发布待批准。 [PR #27](https://github.com/sangshacx/SEO-Tool/pull/27) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49480702471) · [隔离预览](https://80cc3da2.seo-tool-dme.pages.dev/v2)

- 优先降低生产 GSC 比较期覆盖与按页面汇总的 D1 扫描开销，并以相同数据验证报告一致性及 `rows_read`。

- 生产 DataForSEO 实时请求按用户批准启用并完成免费连接验证，仍逐次确认付费。待 D1 读取额度重置后复核站点选择器。

- 生产 URL Inspection 兼容修复已发布。首页真实缓存命中与实际 CSV 文件已验收。排名报表的生产缓存和多页样本仍待数据。 [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49450569647) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

- PR #25 已生产发布，单次复测定位为 URL Inspection 传输失败。草稿 PR #26 修正 Cloudflare 重定向选项，等待发布审批及一次真实验证，之后才能验收真实 CSV。 [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49448047849) · [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49449273892)

- 技术诊断正向 CSV 生产验收遇到 Google 请求失败且未生成缓存。PR #25 已通过隔离预览 CI，待审核，后续凭明确错误定位生产问题。 [PR #25](https://github.com/sangshacx/SEO-Tool/pull/25) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49446396658) · [预览](https://ea00bf22.seo-tool-dme.pages.dev/v2)

- 经用户批准，PR #24 已合并为 `main@167fae2`。提交仅修改 `scripts/test-technical-cache-download.py`。V3 浏览器 CI 验证桌面和移动尺寸的混合结果、全缺缓存下载，以及编辑 URL 或切换站点后清除旧结果并禁用导出。生产真实证据 CSV 仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

- 生产 28 天 GSC 国家×设备覆盖已验收。后续随日期滚动按需补齐新日期，并在有足够样本时验收具体 CTR 或重合建议。

- 草稿 PR #24 加入实际 Organic Intelligence 工作区的浏览器验收。桌面和移动尺寸均验证，报告生成后编辑待查 URL 或切换站点会立即清空旧结果及状态，并禁用 CSV 导出。两种操作均不发起新的技术诊断请求。该提交仅更新测试脚本，离线 V3 浏览器 CI 已通过。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

- 草稿 PR #24 将全缺缓存场景加入现有 Chromium 下载回归。桌面 1440 × 900 和移动 390 × 844 均下载并解析混合结果及全缺缓存 CSV。全缺缓存文件的三行各自保留 URL 与 `NO_FRESH_CACHE`，诊断证据字段留空，网络隔离下 Google 请求为 0。V3 浏览器诊断 CI 与 6 项本地定向测试通过。生产真实命中和下载文件仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49433742859)

- 生产批量技术诊断已完成三个 URL 的只读缺缓存抽查。离线 Chromium 已确认全缺缓存 CSV 内容。待有近 24 小时的生产 URL Inspection 缓存，再核验真实证据行及其下载文件。

- PR #23 已发布，意大利语市场的标准档与快速档缺缓存提示已通过生产验收。生产真实缓存命中和多页样本仍待有数据后验收。 [PR #23](https://github.com/sangshacx/SEO-Tool/pull/23) · [生产核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49323619343) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

- 美国英语快速档的 Top Pages 和 Position Changes 已取得真实单页缓存并对账。意大利语、标准深度及真实多页缓存仍待有样本后验收。

- 预览当前模块的两项关键词覆盖统计共用一次 JSON 遍历。待有需要时开展线上 D1 数据对账。

- 预览历史对账已限制每市场最近 30 条。详细线上验收仍按需启用，生产缓存证据待核对。

- 预览 D1/KV 深度对账按需启用。生产真实缓存命中与技术诊断 CSV 文件仍待验收。

- 已完成单域名的 RDAP、DNS A 和 Wayback 对账。技术诊断真实缓存命中及生产 CSV 文件仍待验收。

- 域名情报通过生产单域名接口抽查。生产技术诊断缺缓存场景已验证，仍待复核正向缓存和实际 CSV 文件。

- PR #18–#22 已发布至 main@d6fd4cc。待核验真实缓存命中的技术诊断 CSV、Top Pages 与 Position Changes，以及域名情报与真实来源的对账。

- 已核对正式发布候选的 14 个文件及托管内容计划。批准后按照 #18 后 #20 的依赖顺序合并，#19、#21、#22 为独立修改。

- D1 额度重置后的托管候选站点列表已恢复，生产发布待批准。真实 Top Pages 和 Position Changes 缓存行对账仍待数据。

- 隔离预览已明确标示 D1 每日额度耗尽。香港时间下次 08:00 重置后，复测站点列表并检查 D1 读取用量。

- 继续区分站点读取错误中的具体 Cloudflare 限制或拒绝原因，待登录后的站点选择器可用再验收候选版。

- 合并候选的站点列表仍返回 HTTP 500，待查预览运行日志并复测。Top Pages 与 Position Changes 的真实缓存对账待完成。

- 域名情报导出和来源已完成离线及托管页面验收，草稿 PR #21 待审。真实 RDAP、DNS 和 Wayback 数据对账仍待验。

- 内容简报模板状态和 Markdown 市场范围已验收，草稿 PR #20 依赖 PR #18 的内容计划导出修复。

- 技术诊断逐行原因已通过隔离预览和浏览器回归，草稿 PR #19 待审。真实缓存命中和生产文件验收保留。

- 内容计划导出空状态已在隔离预览验收，草稿 PR #18 待审。技术诊断 CSV 已通过两种尺寸的隔离 Chromium 下载测试。待生产缓存命中后核对真实证据和下载文件。

- Keyword Gap 和引用域的缓存未命中及费用提示已验收。找到真实缓存后继续完整结果操作和导出对账。

- 生产联合维度已达 3/28 天。待额度重置后分批补齐并验收对应市场证据。

- 联合维度证据验收已确认覆盖缺口。以后按需分批补足，并在覆盖后再次核对同国家同设备的 CTR 与查询重合诊断。

- GSC 历史同步后的报告自动刷新已发布。继续验收国家和设备维度及分市场证据。

- GSC 历史同步结束后的自动刷新已通过隔离预览验收，待批准发布。然后继续核对国家与设备维度及分市场证据。

- 已完成 GSC 前一比较期真实数据验收。后续让历史回填结束后自动刷新当前 GSC 报告。

- GSC 当前 28 天已补齐。后续核对前一比较窗口、国家与设备数据和 OAuth 实际回跳。

- 在已登录的 [90 次额度预览](https://068ac4a3.seo-tool-dme.pages.dev/v2#website)核对真实站点的 90/120 上限，实测七日回填同步 2 个日期并跳过 5 个，预览覆盖由 7/28 增至 9/28，机会中心同步显示 9/28。美国英语建议使用 14 行缓存输入，费用 $0。真实 Google OAuth 回跳仍待发布后验收，生产同步仍受原日额度约束。
- 站点 GSC 日额度重置后补齐生产 28 天滚动窗口，并用缓存验证全站机会建议。[草稿 PR #15](https://github.com/sangshacx/SEO-Tool/pull/15)已通过 [GitHub Actions](https://github.com/sangshacx/SEO-Tool/actions/runs/48785953147)。核对托管预览登录后页面，获批后发布并验证真实 OAuth 返回路径。

## 生产 GSC 后续

- 排查常规七日回填 `internal_failure`，验证分批续跑和已成功分区的去重。历史同步中心已验证可替代首批回填。
- 将 OAuth 完成页路由到 V3 设置。补齐 28 天基础数据后验证完整窗口，再按需获取单独的市场证据。

更新日期：2026-12-11（Asia/Hong_Kong）

## P0：发布可信度与数据安全

- V3 已发布至 `main@c866ff1`，生产 D1 0024–0031 已验证。首个生产站点已登记，两市场均缺少可用缓存。先核对生产 GSC 属性绑定及可复用快照，获得生产回填授权后，再验收美国英语与意大利语的真实机会建议和证据。

- 在具备隔离绑定的 Cloudflare 预览验证 `DATAFORSEO_ENABLED=false` 的 503 和缓存读取。随后逐一核对旧版代理、关键词研究和竞品快照的请求级付费确认。
- 两市场的真实关键词缓存已与 CSV 对账，Opportunity Center 已完成桌面和模拟手机宽度下的托管预览验收。Site Explorer 页签引起的整页溢出修复已通过隔离回归，待在对应新托管预览复核。
- 完成桌面与移动端关键路径：导航、分页、筛选、排序、图表、导出、空态和错误态。
- 对 D1/KV/live/GSC/fixture 建立统一来源、时间、市场、语言、置信度/限制展示契约。
- 31 个迁移已在全新内存 SQLite 顺序通过。继续核查 Cloudflare 预览与生产的实际绑定隔离。
- 已对账开放 PR #1–#6、#9、#10。按 [采纳清单](docs/open-pr-adoption-audit.md) 选取独立组件，先验证与当前数据、权限和费用契约的兼容性。

## P1：核心分析可用性

- Organic Keywords、Organic Competitors、Top Pages、Provider History 的累计排名已统一缺失口径。Top Pages 和 Position Changes 已覆盖深样本排序、分页和 CSV 导出，跨市场真实缓存样本对账仍待完成。
- Keywords/Mapping/Topical Map：已接入 Content Plan 本地 XLSX 关键词导入。继续核查多国家多语言、意图与聚类证据、映射冲突和批量导出。
- Keyword Gap 和 Referring Domains 已补齐筛选导出及范围说明。继续核对真实缓存、外链历史与外联工作流。
- Competitors/Opportunities：继续统一筛选与优先级解释。美国英语 1 条、意大利语 2 条、全站 GSC 5 条可执行建议已用真实数据复算。继续抽查详情和业务相关性。
- GSC：查询、页面、潜在重合及单页查询可导出已加载样本。已接入站点地图只读列表。后续用授权账号验收真实列表、多属性访问、增量同步和国家/设备数据口径。

## P2：深度分析

- Technical SEO：已增加 10 URL 缓存诊断报告。后续定义独立的实时 HTTP、页面标记与结构化数据采样范围。
- Content Strategy：已接入四种简报模板及多版本 Markdown。下一步完善真实 SERP/GSC/现有页面交叉验证、内容重复及人工复核。
- GEO/AI Visibility：已接入手工观察及独立样本分母。后续对齐手工观察、供应商报告与 GSC 第一方点击证据的时间和模型口径。
- Domain Intelligence：评审独有分支，按测试和迁移依赖拆分整合。

## P3：集成与运营

- 已接入本机 stdio MCP 内容工具。远程 MCP 和版本化 API 继续评审 V3 身份、租户隔离与协议授权。GSC 和付费工具仍需独立验收。
- 建立可下载分析报告，包含数据来源、采集时间、市场语言、限制和费用摘要。
- 增加预览环境长期回归、费用上限告警、缓存命中率和数据新鲜度监控。

## 完成标准

每项功能只有在当前提交的自动测试、真实浏览器流程、来源/范围/限制展示和交接文档均有证据时才可标记完成。生产发布另需项目所有者明确批准。
