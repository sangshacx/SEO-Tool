# SEO-Tool V3 交接记录

## Site Explorer 全球范围正式上线（2026-12-20，Asia/Hong_Kong）

- 经项目所有者批准，[PR #29](https://github.com/sangshacx/SEO-Tool/pull/29) 从 `de00115` 合并至 `main`，正式提交 `c41b7afab4850ef15b50dbd74809c03bc255e4e3`。20 个变更文件与已验收版本逐一比对相同，未执行生产数据库迁移、修改凭据或发起付费请求。
- [正式发布验证](https://github.com/sangshacx/SEO-Tool/actions/runs/50513164618)在正式提交完成语法、空白和断网测试，790 项通过，0 失败，0 跳过。Cloudflare 确认正式部署指向本次提交，生产与预览的 D1、KV 绑定相互独立。匿名访问页面、站点、GSC 和三个自然搜索接口均跳转到 Access。
- 登录[正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)后核实初始范围为全球所有语种，默认深度 Standard 500，单次付费未选中。切换 Quick 100 只读检查当前站点 Organic Keywords 返回无兼容缓存，未授权实时分析。正式站未检查 Top Pages、Position Changes 的真实全球数据。右上角静态环境标识仍显示 `ALPHA · PREVIEW`，以后续界面修正为准。

## Site Explorer 全球预览验收（2026-12-20，Asia/Hong_Kong）

- [PR #29](https://github.com/sangshacx/SEO-Tool/pull/29) 基于 `8261934`，提交 `de00115bc93a7ffa0ab7b97919941d0c0f47bbd0`。未变更生产环境、凭据或迁移。独立分支默认全球，保留单市场模式。竞品和历史仍使用单市场，GSC 和机会分析延续自身证据范围。
- [GitHub Actions](https://github.com/sangshacx/SEO-Tool/actions/runs/50510229338) 精确提交 790/790 通过。本地集成目录 792 项含两项额外审计测试。语法和空白检查通过。离线 Chromium 1440×900、1024×768、390×844 验证行级地区和语言、来源、快照、筛选、排序、CSV、过期响应、错范围和费用确认。技术诊断 CSV 混合缓存及全部缺失共四组回归通过。
- [预览](https://98854b80.seo-tool-dme.pages.dev/v2#website) 生产与预览的 D1 和 KV 绑定不同，匿名访问页面与站点 API 均需 Cloudflare Access。已在登录后确认默认全球。以 Quick 100 且付费未勾选分别读取 Organic Keywords、Top Pages、Position Changes，均无兼容全球缓存。切换到单一市场恢复美国英语，再切回全球。没有付费查询，未对真实全球样本做行级对账。

## PR #27 正式发布（2026-12-16，Asia/Hong_Kong）

昨日因额度未应用的 0032 经今日重试成功。确认仅此一项待迁移，完成后迁移台账含 0032 且 `gsc_report_revisions` 存在。合并后的正式提交 `8261934cd5475886e2dfe0d6951b780ee3accc20` 通过 783 项断网测试，Cloudflare 确认应用版本和匿名访问保护。未执行 GSC 同步或 DataForSEO 请求。当前生产优化范围为汇总复用，明细仍读取 D1。正式报表的实际读取量仍待按正常使用观察。 [迁移核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49690134025) · [发布验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49690880432)

## PR #28 正式发布（2026-12-15，Asia/Hong_Kong）

生产入口使用 `72bce5121e1506cbc486e57ca22231442613e984`，Cloudflare 已确认正式部署成功和访问保护。合并提交的 782 项断网测试通过。19 个变更文件逐项与预览候选对账一致。未执行数据库迁移、Google 同步或 DataForSEO 付费请求。生产登录后交互和真实全球快照未在本次验证中检查。[生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49557955161) · [正式总览](https://seo-tool-dme.pages.dev/v2#overview)

## 生产 GSC 迁移被 D1 日额度阻断

2026-12-15 香港时间，经用户批准执行 PR #27 发布。生产仍为 `5f2eec2`，D1 绑定与预览隔离，迁移预检确认仅缺 0032。Wrangler 执行时报告 D1 额度耗尽。随后使用单条只读核查确认 `migration_recorded=0`、`revision_table_exists=0`。PR #27 未合并，未部署新版本。生产 D1 免费日额度在香港时间 12 月 16 日 08:00 重置；重试前先复核迁移记录、正式提交和 PR 确切提交，迁移通过后再合并、部署并核对实际读取量。 [迁移运行](https://github.com/sangshacx/SEO-Tool/actions/runs/49483501879) · [只读复查](https://github.com/sangshacx/SEO-Tool/actions/runs/49483691813)

## GSC 汇总复用的本地 D1 实测

在临时 Cloudflare Workers 本地 D1/KV 应用全部迁移，确认 `0032_gsc_report_revisions.sql` 已应用且无待迁移。同一 40,000 行合成样本、同一对 Query+Page 与重合诊断报表，使用实际 D1 响应的 `meta.rows_read` 对照。原版共读取 280,110 行，首次加载读取 240,111 行，缓存命中读取 200,111 行。汇总部分由 80,000 降至 40,000，再降至 0 行。三次报表数据一致，同一天分区替换后下一次读取使用新结果。计量限于本地 Workers 运行时及合成样本。托管与生产数据库未应用迁移，未同步 Google 或调用付费服务。 [本地 D1 验收](https://github.com/sangshacx/SEO-Tool/actions/runs/49481824351) · [PR #27](https://github.com/sangshacx/SEO-Tool/pull/27)

## 优化 GSC 比较汇总的 D1 读取

草稿 PR #27 复用 GSC 当前期与比较期的覆盖天数、点击、曝光及加权平均排名汇总。机会中心同一次请求共用 Query+Page 的汇总读取，未筛选具体 URL 的相同站点、属性、维度和时间窗口跨请求复用 KV；具体页面仍读取 D1。迁移 0032 只新增小型版本表，不回填历史数据，基础分区替换与新版本同批提交，因此同步或清空同日分区后，旧结果不会再被新读取命中。4 万行本地样本的两份报表汇总扫描次数由 2 次变为首次 1 次、随后 0 次，结果一致。行明细和排序继续读取 D1。确切提交通过 780 项离线测试，已部署隔离预览；迁移只在本地测试数据库验证，托管环境未应用。部署新同步代码前需先应用 0032。未同步 Google 或发起 DataForSEO 请求。 [PR #27](https://github.com/sangshacx/SEO-Tool/pull/27) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49480702471) · [隔离预览](https://80cc3da2.seo-tool-dme.pages.dev/v2)

## 生产 D1 读取额度归因

2026-12-15 香港时间只读核对 Cloudflare D1。账户当日 UTC 用量面板显示读取 8.14M / 5M、写入 38.81k / 100k。数据库最近 24 小时面板分别显示 `seo-pro-production` 约 8M 读取和 39k 写入，`seo-pro-preview` 读取与写入均为 0。两个面板统计窗口不同。生产 Query Insights 按读取排序，`gsc_search_analytics_daily` 上两条 Query+Page 比较期覆盖/汇总累计读取约 2.55M（63 次）和 1.62M（40 次），按页面分组的区间比较约 1.70M（29 次），前三项合计约 5.87M。代码中 GSC Performance 和 Opportunity Center 共用明细聚合读取。Query Insights 未区分这些执行是由哪个页面或后台操作触发。下一步优先测试重复聚合的读取复用，再按相同窗口和数据核对行读取量。此次仅查看指标，未改数据库、配置或套餐。

## 生产 DataForSEO 实时查询启用

经用户批准，在 Cloudflare Pages 的生产环境开启 `DATAFORSEO_ENABLED`，用同一应用提交 `5f2eec2` 完成重新部署。Cloudflare 确认新的正式部署，预览与其他生产配置一致，匿名路由继续受 Access 保护，779 项离线测试通过。生产免费健康检查返回 HTTP 200、DataForSEO 20000，凭据可用。美国英语 Standard · 500 使用手动输入域名、未勾选付费确认，稳定显示缺缓存和逐次确认提示。未执行付费查询。生产工作台的新会话中网站下拉未加载，网站管理报告 D1 当日读取额度已用完。单次直读站点接口返回一条已存记录，现场未修改站点配置或 D1。 [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49472082569) · [工具入口](https://seo-tool-dme.pages.dev/v2#website)

## URL Inspection 生产修复与真实 CSV 验收

2026-12-15（香港时间）经用户批准，PR #26 合并并发布为 `main@5f2eec2`。Cloudflare 确认正式部署、隔离绑定和访问保护，779 项离线测试全通过。仅对 Great Ocean Waterproof 首页执行一次 Google URL Inspection，收到 `PASS`、`Submitted and indexed`、`SUCCESSFUL`，检查时间 `2026-12-15T02:57:23.943Z`。生产批量报告随后只读命中 1 条。浏览器下载真实 CSV，实际打开校验 UTF-8 BOM、1 条 `observed` 记录及 12 个字段，包括来源、URL、检查时间、抓取和索引状态与 Google canonical。未触发 DataForSEO 或 GSC 表现数据同步。验收范围为首页这一个真实样本。 [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49450569647) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

## URL Inspection 生产复测与 Cloudflare 兼容修正

2026-12-15（香港时间）经用户批准发布 PR #25，Cloudflare 确认生产 `d2aebfe`，778 项离线测试通过。只对 Great Ocean Waterproof 首页复测一次，返回 `GOOGLE_INSPECTION_TRANSPORT_ERROR`，随后仅缓存复查仍为缺缓存，无真实 CSV 可供验收。此前 Cloudflare 隔离探针已复现 `redirect: "error"` 阻止 OAuth/GSC 发送请求；Google 技术诊断客户端仍使用该选项。草稿 PR #26 改为 `manual` 并显式拒绝 3xx 与 opaque redirects。该原因尚待修正上线后的真实请求确认。779 项隔离离线测试及桌面和移动 CSV 测试通过。PR #26 只部署隔离预览，未追加 Google 在线检查或 DataForSEO 请求。 [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49448047849) · [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49449273892)

## 生产 URL Inspection 失败与错误分类

2026-12-15（香港时间）按用户批准对 Great Ocean Waterproof 首页仅执行一次生产 Google URL Inspection。页面返回 `GOOGLE_REQUEST_FAILED`，随后仅缓存复查确认未生成记录，生产真实 CSV 验收仍未完成。现行错误把连接失败与多种 HTTP 响应合并，无法从该结果确认实际原因。草稿 PR #25 区分输入拒绝、授权拒绝、Google 服务错误、连接异常和超时，并保留现有权限和额度分类，不返回上游原文。隔离预览通过 778 项离线测试、桌面和移动尺寸离线 CSV 下载及 D1/KV 隔离校验。未追加线上 Google 请求、未触发 DataForSEO、未发布生产。 [PR #25](https://github.com/sangshacx/SEO-Tool/pull/25) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49446396658) · [预览](https://ea00bf22.seo-tool-dme.pages.dev/v2)

## 技术诊断 CSV 自动回归已合并

经用户批准，PR #24 已合并为 `main@167fae2`。提交仅修改 `scripts/test-technical-cache-download.py`。V3 浏览器 CI 验证桌面和移动尺寸的混合结果、全缺缓存下载，以及编辑 URL 或切换站点后清除旧结果并禁用导出。生产真实证据 CSV 仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

## 2026-12-15 GSC 国家和设备联合维度验收

2026-12-15（香港时间）经用户同意继续，生产 Great Ocean Waterproof 使用 GSC 历史同步中心恢复 28 天窗口的国家×设备联合维度。2026-11-15 至 2026-12-12 从 78/112 分区、3/28 完整日期，分五批补 34 个缺失分区至 112/112、28/28。产品显示达 2500 行上限、缺失、待重试均为 0。工具站点日预算 0/90 → 34/90，全工具 34/120，本站剩 56，香港时间 12 月 16 日 08:00 重置。机会中心只读重算验证 ITA/MOBILE 和 USA/DESKTOP 均显示 28/28 天，潜在查询重合显示 0，仍标注搜索语言未知和 Google top-row 覆盖限制。未触发 DataForSEO。 [生产 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

## 技术诊断 CSV 切换范围回归

草稿 PR #24 加入实际 Organic Intelligence 工作区的浏览器验收。桌面和移动尺寸均验证，报告生成后编辑待查 URL 或切换站点会立即清空旧结果及状态，并禁用 CSV 导出。两种操作均不发起新的技术诊断请求。该提交仅更新测试脚本，离线 V3 浏览器 CI 已通过。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

## 技术诊断全缺缓存 CSV 回归

草稿 PR #24 将全缺缓存场景加入现有 Chromium 下载回归。桌面 1440 × 900 和移动 390 × 844 均下载并解析混合结果及全缺缓存 CSV。全缺缓存文件的三行各自保留 URL 与 `NO_FRESH_CACHE`，诊断证据字段留空，网络隔离下 Google 请求为 0。V3 浏览器诊断 CI 与 6 项本地定向测试通过。生产真实命中和下载文件仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49433742859)

## 生产批量技术诊断缓存抽查

在生产 Site Explorer 使用「批量技术诊断 · 仅缓存」检查 Great Ocean Waterproof 的首页及 2 个既有机会示例 URL。报告显示有缓存证据 0 条、无新鲜缓存 3 条、读取不可用 0 条。导出按钮可用，点击后浏览器未返回下载文件，生产文件及真实缓存命中仍待核对。对与生产提交 `319592d` 相同的报表模块执行 6 项离线测试，并使用 Chromium 在 1440 × 900 与 390 × 844 验证混合结果及全缺缓存两种 CSV 实际文件。全缺缓存 CSV 有 3 行 `NO_FRESH_CACHE`，证据字段为空。测试未调用 Google，生产抽查未运行 GSC 同步或付费查询。

## 排名报表缺缓存提示上线

经用户批准，PR #23 合并为 `main@319592d`，Cloudflare Pages 确认其为正式站点当前部署。该提交通过 776 项全仓离线测试，生产与预览的 D1/KV 绑定隔离，匿名访问继续受 Cloudflare Access 保护。登录正式 Site Explorer 后，意大利语市场的 Top Pages 和 Position Changes 在 Standard · 500 均提示先查 Quick · 100。Quick · 100 在该市场也未命中，两页面均显示缺缓存且不重复推荐 Quick。验收仅操作已选市场与本地深度选项，未触发付费请求、GSC 同步或数据库迁移。 [PR #23](https://github.com/sangshacx/SEO-Tool/pull/23) · [生产核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49323619343) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

## 排名报表缺缓存提示

Top Pages 与 Position Changes 在 Standard · 500 或 Deep · 1000 缺缓存时先提示手动切换 Quick · 100。勾选付费确认仍是独立操作。Quick 缺缓存时不重复推荐同一档。PR #23 的确切提交 `0eb3d57` 通过 776 项离线测试。Chromium 以 1440 px 和 390 px 的离线响应验证了两报表、三档深度和每次手动加载的 `allow_live_request: false`。Cloudflare 核对了隔离 D1/KV 和未登录访问限制。托管预览登录后以美国英语市场验证。两报表在 Standard · 500 均显示先切换 Quick · 100 查缓存，随后在 Quick · 100 均命中并显示费用 $0。Top Pages 加载 8 条，快照为 `2026-12-09T08:38:00.978Z`。Position Changes 快照为 `2026-12-09T08:38:12.715Z`。未调用付费 DataForSEO、未运行 GSC 同步、未部署生产。 [草稿 PR #23](https://github.com/sangshacx/SEO-Tool/pull/23) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49307263097) · [预览](https://ab6a1e2c.seo-tool-dme.pages.dev/v2)

## 预览现有排名缓存与 CSV 对账

使用正式提交 d6fd4cc 的报表处理代码，在 GitHub Actions 只读访问隔离预览 KV，不连接实际 D1，不调用供应商。标准 500 条档下，美国英语与意大利语的 Top Pages 和 Position Changes 均未命中。快速 100 条档下，美国英语成功命中：Top Pages 8 条、Position Changes 22 条。对照真实行验证了排序、单页 CSV、筛选后 CSV、市场与缓存时间。筛选分别命中 1 和 3 条。两组均无需翻页，未获得真实第 2 页。意大利语快速档仍未命中。14 项定向离线测试通过。生产缓存状态未从这次预览工作推断。 [标准档 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49303391907) · [快速档 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49303732133)

## 预览当前模块对账单次扫描

预览当前模块审计将关键词样本的排名与搜索量覆盖统计合并到一次 JSON 遍历。零值、空数组、坏 JSON 和模块不可用仍有不同含义。SQLite 查询计划仅有一次 JSON 虚表扫描，7 项定向测试通过。两市场各 500 条本地测试数据、120 次交替测量的中位执行耗时约 1.45→1.02 ms，空样本约 10.9→12.8 μs。新查询在大样本的 SQLite 指令数增加，但减少了 JSON 遍历和本机测得耗时。不作为 D1 计费或生产性能结论。未改动生产、执行迁移或运行线上详细对账。

## 预览历史对账读取优化

审计脚本的预览历史证据改为按站点、国家和语言使用现有索引，各取最近 30 条快照，再解析 JSON。日志分别报告实际样本条数、样本中有机模块可用数及样本内最近可用时间。缺失或坏 JSON 不产生有效证据。SQLite 两市场 2 万条测试快照，旧查询约 168 万虚拟机指令，新查询约 9 千，最新日期一致。此数字仅为本地 SQLite 对照，不代表 D1 计费。6 项定向测试通过，未运行详细线上对账，未修改生产，也没有迁移。

## 2026-12-14 避免自动预检重复读取 D1

Cloudflare 预检的自动触发限于相关配置、后端或审计脚本修改。自动运行仅核对 Cloudflare 项目配置与隔离绑定。涉及预览 D1/KV 数据样本的详细对账改为审计分支手动运行并显式开启 inspect_preview_data，默认关闭。文档提交不会触发此预检。离线验证了 YAML、路径筛选和四种触发组合，未调用 Cloudflare、GSC 或 DataForSEO。未改动生产分支、套餐或额度。

## 2026-12-14 域名情报上游对账

通过 GitHub Actions 独立访问三家公开来源，与此前生产域名情报对照 great-ocean-waterproof.com。Verisign RDAP 的注册与到期时间、Google Public DNS 的 A 查询状态和记录数、Wayback 的可用性与快照时间均匹配。此轮是单域名抽查，DNS 对账范围为 A。对正式 d6fd4cc 的域名情报及技术缓存定向测试 13/13 通过。本轮未运行付费请求或 GSC 同步。生产技术诊断 CSV 实际文件和缓存命中仍待核对。 [对账与测试](https://github.com/sangshacx/SEO-Tool/actions/runs/49278759852)

## 2026-12-14 生产域名情报与技术缓存补验

生产补验。域名情报接口实际查询 great-ocean-waterproof.com，于香港时间 19:35 返回 Verisign RDAP 注册及到期事件、Google Public DNS 各类型响应和 2026-07-20 的 Wayback 快照。直接访问上游接口受当前网络限制，未完成独立对账。生产技术诊断只读检查两个站内 URL，均无新鲜缓存，逐行显示 24 小时解释，索引和抓取字段留空，导出按钮可用。内置浏览器下载等待超时，未取得文件。没有运行实时 Google 检查、GSC 同步或 DataForSEO。 [域名情报](https://seo-tool-dme.pages.dev/domain-intelligence.html) · [Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

## 2026-12-14 已批准生产发布

经用户批准，PR #18、#20、#19、#21、#22 依次合并为 main@d6fd4cc。该提交的 14 个变更文件与候选 f8cbd589 逐文件一致，无迁移。Cloudflare 确认正式站点已上线该提交，生产与预览 D1/KV 绑定分离，匿名访问生产工作台、站点接口及域名情报页受保护。全量离线测试 775/775。登录生产验收已选中 Great Ocean Waterproof，意大利语内容计划显示市场 2380/it、简报模板及空计划禁用 CSV 按钮。机会中心只读重算显示缺证据，费用 $0。生产技术诊断入口操作浏览器超时，未核对本次的真实技术 CSV 文件，域名情报未发起真实查询。未执行 GSC 同步、付费 DataForSEO 或生产数据库迁移。 [生产核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49274154725) · [正式环境](https://seo-tool-dme.pages.dev/v2#keywords)

## 2026-12-14 生产候选最终文件与内容计划核对

候选 f8cbd589 在登录后的托管预览复测通过：Great Ocean Waterproof 的美国英语内容计划可打开，简报模板可见，空计划导出禁用。侧栏点击在本次自动化未完成导航，经直接进入关键词页面完成页面与页签验收。GitHub 逐文件核对 PR #18–#22 的最终内容与候选一致，14 个文件，无迁移；生产 main 保持 d7e20d1。#20 仍以 #18 为基础。候选 CI 775 项通过，发布待明确授权。 [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#keywords) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595)

## 2026-12-14 D1 额度重置后恢复验收

2026-12-14 用户完成 Cloudflare Access 登录后，同一隔离候选 f8cbd589 的网站管理正常读取并选中 Great Ocean Waterproof，站点选择器可用，未显示 D1 额度或同步失败告警。针对 D1 额度重置的恢复验收已完成。候选 CI 775 项离线测试通过。草稿 PR #18、#19、#20、#21、#22 尚未合并，#20 依赖 #18，其余可独立评审。生产合并和部署待明确批准。没有写入生产数据库、触发 GSC 同步或调用 DataForSEO。 [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595) · [PR #22](https://github.com/sangshacx/SEO-Tool/pull/22)

## 2026-12-12 已确认 D1 每日读取额度耗尽

预览只读诊断定位到 D1 免费层每日行读取额度已耗尽，独立于 GSC 同步额度。PR #22 识别 Cloudflare 的明确错误并返回 503 与稳定错误码，工作台提示 UTC 00:00（香港时间 08:00）重置后再试。耗尽情况下，合并候选 f8cbd58 的登录预览已显示提示，站点选择器禁用。775 项离线测试通过，包括同一响应下无重试或写入的回归。耗尽后的恢复验收仍需在额度重置后检查。未改变套餐或额度，未发起 GSC 同步或 DataForSEO 请求，未发布生产。 [PR #22](https://github.com/sangshacx/SEO-Tool/pull/22) · [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595)

## 2026-12-12 站点读取运行日志

候选预览精确部署的 Cloudflare Functions 实时日志捕获 4 次站点列表 GET：3 次工作台请求由站点接口捕获为 SITE_PROFILE_OPERATION_FAILED（HTTP 500），1 次直接请求为 HTTP 200。隔离诊断预览将工作台返回的错误归入 PREVIEW_SITE_LIMIT（底层错误包含限制、额度超出或拒绝类关键词），尚未识别具体限制。站点读取路径不会调用 GSC 或 DataForSEO，也未写生产数据库。诊断分支 d74e670 通过 773 项离线测试，保留独立部署。候选版暂缓发布。另有既有 Cloudflare 只读预检在预览 D1 查询时返回 400，尚未证明与此故障同源。 [运行日志](https://github.com/sangshacx/SEO-Tool/actions/runs/48984341958) · [诊断 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48984746861)

## 2026-12-12 合并候选与站点读取故障

生产意大利语与预览美国英语的 Top Pages 和 Position Changes 都无兼容缓存，14 项离线定向测试通过。真实行的排序、分页和导出对账待缓存。PR #20 依赖 #18，PR #19、#21、#22 可独立评审。五项改动的候选提交 a9e99ca 通过 773 项离线测试暨两种尺寸的技术 CSV 浏览器下载回归，无数据库迁移。#22 增加首次站点列表连接异常重试和错误提示。只读诊断页返回 HTTP 200 与一个站点，候选工作台的请求仍返回 HTTP 500，站点选择器禁用。CI 授权浏览器探针缺少 Access 服务凭据。仍待核对预览运行日志以及登录后站点读取。未执行付费查询、GSC 同步或生产发布。 [草稿 PR #22](https://github.com/sangshacx/SEO-Tool/pull/22) · [候选预览](https://f477bf1e.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48968391359)

## 2026-12-12 域名情报证据与 CSV

域名情报展示每条结果的 UTC 查询时间，说明 Google Public DNS 与 Cloudflare DNS 的回退路径。CSV 保留负的到期剩余天数为数字，新增 Wayback 来源和快照状态，缺失或无效时间留空。桌面 1440×900 与移动 390×844 的离线 Chromium 用模拟响应验证页面、实际下载并读回 CSV。登录隔离预览核对页面、DNS 说明与空结果时导出禁用。精确提交 768 项离线测试通过，CI 核实预览绑定隔离。未对真实域名发起 RDAP、DNS 或 Wayback 查询，未执行 GSC 同步或 DataForSEO 请求，未部署生产。 [草稿 PR #21](https://github.com/sangshacx/SEO-Tool/pull/21) · [隔离预览](https://996f50ce.seo-tool-dme.pages.dev/domain-intelligence.html) · [验收 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48943598478)

## 2026-12-12 内容简报模板与市场范围

内容计划按当前简报模板显示逐行生成状态、操作和简报数。单独导出的 Markdown 补充网站、国家代码和市场语言，并验证当前市场。以隔离 fixture 在 1440×900 和 390×844 实际切换模板，下载并读回 Markdown。登录托管隔离预览确认模板入口和空计划导出状态，含关键词的交互以离线浏览器测试完成。精确提交 769 项离线测试通过，CI 确认 D1/KV 隔离和匿名访问保护。PR #20 基于 PR #18 的分支。未调用 DataForSEO、未同步 GSC、未部署生产。 [草稿 PR #20](https://github.com/sangshacx/SEO-Tool/pull/20) · [隔离预览](https://787dabad.seo-tool-dme.pages.dev/v2#keywords) · [验收 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48942012124)

## 2026-12-12 技术诊断逐行原因

批量技术诊断现在在每个 URL 的结果行解释缓存缺失和读取失败原因。登录隔离预览后，用两个真实站内 URL 确认均显示 24 小时内无可用检查缓存，未知索引和抓取字段留空。GSC 属性未匹配提示及 CSV 下载通过 1440×900 和 390×844 的隔离 Chromium 回归。PR 精确提交 766 项离线测试全通过。未执行 GSC 同步、Google 实时检查或 DataForSEO 请求。生产 CSV 实际文件与正向缓存仍待核对。 [草稿 PR #19](https://github.com/sangshacx/SEO-Tool/pull/19) · [隔离预览](https://48b24e80.seo-tool-dme.pages.dev/v2#website) · [浏览器 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48939297026) · [预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48939347852)

## 2026-12-12 技术诊断 CSV 浏览器回归

生产页面实查的两个 URL 均无新鲜缓存，索引与抓取字段留空。点击导出后，内置浏览器未返回可核对的生产文件。新增隔离 Chromium 下载回归，在 1440×900 和 390×844 分别从真实组件下载测试 CSV，核对 UTF-8 BOM、文件名、已缓存证据来源及时间、缺失或不可用时的空字段。三种结果由本地 fixture 提供。767 项离线测试通过，未执行 GSC 同步或 DataForSEO 请求。生产的正向缓存命中和实际文件仍待核对。

## 2026-12-12 内容计划导出验收

内容计划（Content Plan）没有关键词时，导出按钮现为禁用。有关键词时恢复可用，切换到空市场时再次禁用。登录隔离预览后，在默认视口和 390×844 移动视口确认美国英语空计划的按钮状态。市场隔离和非空恢复由离线回归覆盖。767 项离线测试全部通过，CI 确认预览 D1/KV 隔离及匿名访问保护。技术诊断 CSV 的浏览器下载仍待验收。本轮未执行 GSC 同步或 DataForSEO 请求。 [草稿 PR #18](https://github.com/sangshacx/SEO-Tool/pull/18) · [预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48933934985) · [隔离预览](https://9626bc80.seo-tool-dme.pages.dev/v2#keywords)

## 2026-12-12 不消耗 GSC 同步额度的模块验收

本轮跳过生产 GSC 同步。生产意大利语和隔离预览美国英语的默认 Keyword Gap 查询，以及两环境本站 Rank 降序、25 条/页的引用域第一页查询，均显示缺缓存且费用 $0。13 项离线回归通过；真实记录筛选、分页和 CSV 对账仍待缓存。生产技术 SEO 批量读取 2 个本站 URL 均显示无新鲜缓存，索引和抓取字段留空，导出按钮可用，下载结果因浏览器连接中断待核验。技术证据与缓存报告 7 项测试通过。没有触发付费供应商请求或 Google 实时查询。

## 2026-12-12 国家和设备联合维度首批补齐

生产 2026-11-12 至 2026-12-09 的联合维度同步仅补 12-07、12-08 两个 query/page/country/device 分区。完整日期 1/28 → 3/28，87/112 个基础加联合分区，无截断或待重试，缺 25 个联合分区。站点 UTC 当日 90/90，香港时间 12 月 13 日 08:00 重置。全站 GSC 覆盖仍为 28/28。机会中心重算确认 USA/DESKTOP 显示 3/28 天并继续抑制证据不足的分组建议。本次 DataForSEO 费用 $0。

## 2026-12-12 生产国家设备证据验收

生产全站 GSC 显示到 2026-12-09 的当前窗口 28/28 天。意大利移动端（ITA/MOBILE）、美国桌面端（USA/DESKTOP）诊断均显示联合维度 1/28 天，并保留搜索语言未知、排名样本限制与完整覆盖门槛。生产 Italy / Italian 的当前市场 DataForSEO 缺 Organic Keywords 和 Top Pages 缓存，亦无合格国家级 GSC 证据。切回全站 GSC 以 $0 重算成功，未将全站信号用作市场加分。本轮只读缓存，GSC 国家设备及机会中心定向回归 36/36。

## 2026-12-12 GSC 报告自动刷新正式发布

[PR #17](https://github.com/sangshacx/SEO-Tool/pull/17) 经批准合并发布为 `main@d7e20d1`。历史同步写入后，当前 GSC 报告自动重新读取 D1。正式提交与 766 项测试通过的候选文件完全一致。[生产核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48928284750)确认正式版本已上线、D1/KV 隔离和 Cloudflare Access 保护有效。自动刷新交互已在预览通过，生产本轮未运行额外回填或付费请求。

## 2026-12-12 历史同步后报告自动刷新

[草稿 PR #17](https://github.com/sangshacx/SEO-Tool/pull/17) 修复历史同步完成后当前 GSC 查询或页面报告仍显示旧数据的问题。预览回归 766/766，未触发 DataForSEO 付费请求。

[隔离预览](https://da27f95d.seo-tool-dme.pages.dev/v2#website) 使用已连接站点完成 7 个基础分区。未切换 Queries 页签，报告自动从 9/28 更新为 12/28、最新日期从 12-08 更新为 12-09。历史计划的 11/28 表示三种基础维度均完成的日期。默认桌面视口 1265×720 无浏览器错误，390 像素预设下可读且页面无横向溢出。[CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48927032331)确认预览与生产隔离。生产发布待批准。

## 2026-12-12 GSC 56 天与前一期对比验收

生产 GSC 已完成 2026-10-15 至 2026-12-09 的 56 天历史回填。四批各 21 个基础分区，累计 168/168、56/56 天，缺失、待重试和行数截断均为 0。当天单站用量 84/90，剩余 6。本次仅用标准 GSC 基础维度，DataForSEO 费用 $0。

在生产 GSC Performance 的 Pages 和 Queries 分别确认近期 28/28 天、前一比较期 28/28 天，页面显示完整比较窗口可用。历史同步完成时进度已更新，当前打开的明细视图需切换页签才重新读 D1。历史计划、GSC 数据接口和界面回归 10/10。

## 2026-12-12 GSC 生产发布与 28 天验收

[PR #16](https://github.com/sangshacx/SEO-Tool/pull/16) 先进入 [PR #15](https://github.com/sangshacx/SEO-Tool/pull/15)，合并至 `main@3992c25`。文件与 765 项测试通过的预览版本一致。[生产只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48839340376)确认正式提交已生效、D1/KV 环境隔离及 Cloudflare Access 保护。生产 GSC 查询预算显示单站 90、全工具 120。

生产窗口 2026-11-11 至 2026-12-08 补齐至 28/28 天、84/84 个基础分区，无缺失、待重试或行数截断。两批分别完成 21 和 3 个分区。生产同日消耗 84/90，剩余 6。机会中心全站 GSC 缓存复算为 25 个候选，前 5 个展示，首项 Review overlap 来自 GSC Query+Page，复算和本次 GSC 同步均未触发付费 DataForSEO。

比较期覆盖与真实 Google OAuth 回跳仍待后续验收，现有生产授权保持可用。回滚代码可参考前一正式提交 `a1c866f`。

## 2026-12-12 GSC 单站同步额度候选

[草稿 PR #16](https://github.com/sangshacx/SEO-Tool/pull/16) 基于 PR #15，将单站每日同步尝试上限由 60 调至 90，保留全工具 120 的上限和串行分批。全仓测试 765/765，[隔离预览验证](https://github.com/sangshacx/SEO-Tool/actions/runs/48832036110)通过。浏览器登录后看到了 GSC Performance 与历史同步中心。在已登录的 [90 次额度预览](https://068ac4a3.seo-tool-dme.pages.dev/v2#website)核对真实站点的 90/120 上限，实测七日回填同步 2 个日期并跳过 5 个，预览覆盖由 7/28 增至 9/28，机会中心同步显示 9/28。美国英语建议使用 14 行缓存输入，费用 $0。真实 Google OAuth 回跳仍待发布后验收，生产同步仍受原日额度约束。 生产发布待批准。

## 2026-12-11 生产历史同步与 GSC 修复

生产 GSC 的 2026-11-11 至 2026-12-08 窗口已从 8/28 补至 20/28 天，60/84 个基础分区，未显示截断。站点当天额度达 60/60，下一次重置为香港时间 2026-12-12 08:00；固定窗口还缺 8 天。全站 GSC 的 $0 缓存复算评估 200 个页面，产生 25 个有效候选（展示 5 个），首项 Improve CTR 的证据为全站 GSC 页面汇总，搜索语言、市场及业务相关性仍有局限。

继续操作时，先用历史同步中心检查滚动 28 天实际缺口，再在站点额度内分批补齐并重算建议。代码候选 `8e391dd` 见[草稿 PR #15](https://github.com/sangshacx/SEO-Tool/pull/15)。七日按钮采用串行单日请求，OAuth 成功和可识别的失败状态返回 V3 设置页。全仓离线 765/765，浏览器用模拟传输验证三个视口。没有触发付费 DataForSEO。同一修复提交 `8e391dd` 已通过 [GitHub Actions](https://github.com/sangshacx/SEO-Tool/actions/runs/48785953147) 并部署至[隔离预览](https://a683e59a.seo-tool-dme.pages.dev/v2#settings)。CI 核对预览和生产的 D1、KV 绑定分别隔离，匿名页面和站点 API 均受 Cloudflare Access 保护。托管预览需有效的 Access 登录会话，真实 Google 授权回调仍待验收。 正式发布待批准。

## 2026-12-11 生产 GSC 首批数据验收

在 `main@a1c866f` 确认只读 OAuth 已连接，选择并保存生产站点的根域名属性。最新 finalized 日同步成功。常规 7 日回填显示 `internal_failure`；改经历史同步中心完成三个受限批次，总覆盖最近 8 个 finalized 日期（2026-12-01 至 2026-12-08），24/84 个基础分区，剩余 20 天待补。国家与设备联合维度未启用。

生产 Opportunity Center 的「全站 GSC · 所有市场」复算已生成建议，抽查首项 Improve CTR 的「查看依据」可展开，引用全站 GSC 页面汇总，标注搜索语言未知及市场、业务相关性未验证。当前市场数据与全站结果仍须分开使用。此轮未触发付费 DataForSEO。授权成功会返回旧首页，需重新进入 `/v2#settings`，该跳转与常规七日回填故障待修复。

## 2026-12-11（Asia/Hong_Kong） V3 生产切换

- [生产迁移验证](https://github.com/sangshacx/SEO-Tool/actions/runs/48725391623) 执行了经批准的 0024–0031，迁移账本 31/31，九张预期表全部存在。迁移前的 D1 Time Travel 恢复点已记录于 14:04:17 HKT。
- 候选 `45f1b4f` 经 [PR #13](https://github.com/sangshacx/SEO-Tool/pull/13) 合并为 `main@c866ff1`，两提交没有文件差异。[生产发布后只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48726515148) 确认 Cloudflare Pages 生产部署成功，页面和站点 API 均向匿名请求返回 Cloudflare Access 登录跳转。上一成功部署 `f397e76` 可用于代码回滚。
- 生产站点和数据验收见下节。

## 2026-12-11 GSC 回调修复上线

经批准将 [PR #14](https://github.com/sangshacx/SEO-Tool/pull/14) 合入 `main@a1c866f`。与通过 761 项测试的 `f472d6c` 文件内容一致。[生产只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48733539886/attempts/3)确认新版本已在线，三项 OAuth 配置仍在，正式页面及站点 API 继续要求 Cloudflare Access，D1 迁移账本为 31/31。现在等待站点所有者发起新的只读 Google 授权，再核对属性映射、同步和机会证据。此次上线未迁移数据库或触发付费请求。

## 2026-12-11 GSC 回调根因与预览修复

与生产兼容日期和标志相同的 [隔离预览](https://9403013b.seo-tool-dme.pages.dev/api/gsc-transport) 明确复现：Cloudflare 在发送请求前拒绝 `redirect: "error"`，改用 `manual` 后 Google 返回预期的 400。补丁 `f472d6c` 将 OAuth 和 GSC 客户端改用手动处理，并拒绝 3xx 及 opaque redirects，防止转发凭据。[精确补丁 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48778249132) 全仓 761/761。[登录后运行补丁的探针](https://064db344.seo-tool-dme.pages.dev/api/gsc-transport) 使用模拟凭据从 Google 令牌端点和 GSC 接口分别收到预期 400、401。待批准合并及部署，随后验证真实 OAuth、站点属性映射与 $0 同步。

## 2026-12-11 生产 GSC 授权回调诊断

Google 测试应用提示后，生产回调返回 `GSC_OAUTH_CALLBACK_FAILED`。[脱敏日志](https://github.com/sangshacx/SEO-Tool/actions/runs/48764820351/attempts/2)捕获到 `token_exchange_transport`，表示服务端交换令牌时的通信或超时类异常。分类未细分运行时错误、网络故障或超时，本次未确认底层原因。模拟回调分别验证了通信异常、密钥格式异常、Google 返回 invalid_client 和 D1 写入异常的响应。没有保存回调网址、授权码、凭据或原始日志。真实数据同步和建议验收仍待完成。

## 2026-12-11 生产 GSC OAuth 配置生效

经批准将现有 `main@c866ff1` 重新部署。Cloudflare 确认正式实例含全部三项 OAuth 绑定，正式页面、站点 API 和 GSC 状态 API 对匿名请求继续重定向到 Cloudflare Access。登录后生产设置页显示 `READY`，连接按钮可用。Google 账号授权、站点属性映射、数据同步和实际建议仍待验收。本次未改生产代码、迁移数据库或发起 DataForSEO 请求。[部署和验证记录](https://github.com/sangshacx/SEO-Tool/actions/runs/48763807479)

## 2026-12-11 生产 GSC 配置核对

[Cloudflare 只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48733539886)只检查指定绑定名称。生产项目和当前正式部署均缺少 `GOOGLE_OAUTH_CLIENT_ID`、`GOOGLE_OAUTH_CLIENT_SECRET`、`GSC_TOKEN_ENCRYPTION_KEY`。预览项目配置含这三项。两环境均未配置可选的 `GOOGLE_OAUTH_REDIRECT_URI`，应用默认使用请求来源的 `/api/v2/gsc/connect/callback`。生产 GSC 仍须配置生产凭据、完成 Google 授权与站点属性映射，才能同步并验收真实建议。此核查无生产写入或付费请求。

## 2026-12-11 生产站点登记与两市场检查

经项目所有者批准，已通过生产网站管理登记 `great-ocean-waterproof.com`（Great Ocean Waterproof），默认市场为美国英语。登录后在 578×821 视口验收美国英语和意大利语。Opportunity Center 两次只读取缓存并显示 $0，Organic Keywords 和 Top Pages 均显示缺少缓存，GSC 显示无 D1 数据。因缺少证据，生产建议及其逐条依据尚无法验收。下一步先核对生产 GSC 属性绑定及可复用快照，任何生产回填须单独批准。

## V3 生产发布只读核验（发布前记录）

- [候选提交](https://github.com/sangshacx/SEO-Tool/commit/45f1b4fd70c4f3cb1d6e3a7087524bc998af39ed) 保留 main 独有的 154 个文件，其余内容与合并版 V3 一致。[候选预览](https://2bff6149.seo-tool-dme.pages.dev/v2.html) 已由 Cloudflare 元数据核实。[只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48705524815)确认生产 D1 Time Travel 恢复点可读取。实际迁移前须生成当时的新恢复点。迁移、核验、切换和回滚顺序见 `docs/opportunities-release-gate.md`。

- [合并版预览](https://d33727ba.seo-tool-dme.pages.dev/v2.html) 对应 `seo-pro-v3@1355cbd`。登录后在 578×821 响应式视口核对页签及重算。美国英语 13 条缓存、8 条进入评估，意大利语 9 条缓存、9 条进入评估。全站 GSC 覆盖 7/28 天，DataForSEO 缓存没有进入全站评分。三次重算均显示 $0。[合并提交的浏览器诊断](https://github.com/sangshacx/SEO-Tool/actions/runs/48702879082)通过。
- 生产当前成功部署对应 `main@f397e76`。[只读生产预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48703861043)确认生产 D1 已记录 0001–0023，尚缺 0024–0031，国家级 GSC 日表也不存在。八个待应用文件只创建表和索引。本机以内存 SQLite 重放 23 项基线及八项升级，完整性通过、无外键违规、原表保留。预览迁移配置只绑定预览 D1。
- 生产审批先暂停。发布候选须保留 main 独有提交，并形成待应用迁移及切换顺序。上线前验证生产 D1 恢复点，Pages 代码可退回当前成功部署 `f397e76`，D1 根据明确的恢复点单独处理。尚未做生产数据库恢复演练、应用迁移或发布生产。

## Site Explorer 窄屏整页横向滚动

- [隔离 Chromium 复现](https://github.com/sangshacx/SEO-Tool/actions/runs/48696163481) 在 390 像素视口测得 815 像素文档宽度，越界来自未换行的 Site Explorer 页签按钮。
- 页签换行后，[回归](https://github.com/sangshacx/SEO-Tool/actions/runs/48696444610) 在 Site Explorer 及展开证据后的 Opportunity Center 分别测得 390/390 和 768/768。390、768 和 1440 像素的证据详情检查均通过，展开无新增请求。全仓断网测试 760/760。
- [只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48696444588/attempts/2) 确认修复提交 `9676775` 已部署到[独立预览](https://30ed642b.seo-tool-dme.pages.dev/v2.html)。改动已纳入 [草稿 PR #12](https://github.com/sangshacx/SEO-Tool/pull/12)，该部署的登录后布局仍待复核。

## Opportunity Center 窄屏可读性

- 首项建议卡完整显示页面网址和推荐查询。[隔离 Chromium 回归](https://github.com/sangshacx/SEO-Tool/actions/runs/48690967167) 使用长网址和长意大利语查询，390×844、768×1024、1440×900 均通过完整文本、证据展开、展开时零新增请求和无 JavaScript 异常检查，并保存各尺寸截图。全仓断网测试 760/760；独立浏览器诊断在 390 和 1440 像素未发现初始化异常或静态资源加载失败。
- [Cloudflare 只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48690967193/attempts/2) 确认修复提交 `8cf4aa3` 已发布到[独立托管预览](https://61b95b0e.seo-tool-dme.pages.dev/v2.html)。两市场只读复算与全站 GSC 一致性检查通过。
- 登录后用约 619 像素窗格及 150% 页面缩放模拟约 410 CSS 像素宽度，校验意大利语真实缓存。长网址和关键词完整换行，首项证据可收起和再次展开，来源、缓存时间和排名完整。页面显示上次缓存重算 $0，验收后恢复 100%。页面整体仍可横向滚动，已核验的建议卡无需横向滚动。未检查托管控制台或实体手机。
- GitHub 比对确认 `seo-pro-v3@1e41b5c` 相对于共同祖先 `07f08324` 没有文件差异。审计分支差异共 13 个文件，包括机会建议卡样式、隔离浏览器测试、只读缓存核验和交接文档，无迁移或业务 API 改动。

## 2026-12-11：Opportunity Center 登录后真实缓存验收

- 在 [V3 托管预览](https://a679c274.seo-tool-dme.pages.dev/v2.html) 的已登录会话，通过总览入口打开 Opportunity Center。美国英语的关键词缓存有 13 行，8 行进入评分，Top Pages 缓存有 8 行，6 行进入评分。首项为 Optimize，优先级 14.78，中等置信度。所选关键词排名 19，搜索量 210，KD 0，业务相关性未验证。
- 美国英语缺少达到 28 个成功且未触及行数上限的国家级 GSC 数据。全站模式显示 GSC 覆盖 7/28 天，最新日期 2026-12-06，并明确标出 DataForSEO 缓存未用于全站建议。两次重算均显示 $0。
- [真实数据只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48684260917) 复用隔离预览 KV、D1 和现有建议计算函数。意大利语 9 行关键词都进入评分，未命中 Top Pages 缓存，生成 2 条可执行建议，首项 Optimize 为 14.78、低置信度。两市场的国家级 GSC 均未达到资格门槛。
- 两种市场选择下的全站 GSC 行动队列逐项一致，共 5 条。首项 Improve CTR 为 18、中等置信度，源自全站 GSC 页面证据，无推荐查询。四组检查均为 0 次供应商请求、$0，断网测试 760/760。
- 在同一 [V3 托管预览](https://a679c274.seo-tool-dme.pages.dev/v2#website) 的已登录桌面会话补验意大利语。操作路径为国家 Italy、语言 Italian → Site Explorer → Opportunities → 当前市场 → 首项查看依据。页面显示 9 条缓存全部用于评分、Top Pages 缓存缺失、2 条 Optimize 建议，两条优先级均为 14.78，置信度分别为低与中等。首项证据展开后显示 DataForSEO Organic Keywords、市场 2380 / it、缓存时间 2026-12-09T08:32:14.493Z、当前排名 4、月均搜索量 90，以及证据有限需复核。页面显示只读缓存重算 $0。桌面窗口为 1280×816，使用内嵌浏览器窗格，未运行移动端或控制台检查。

## 2026-12-10：真实 Organic Keywords 缓存与 CSV

- [专用凭据实测](https://github.com/sangshacx/SEO-Tool/actions/runs/48567513645/attempts/2) 在隔离预览 KV 成功读取美国英语 13 条、意大利语 9 条。两组行均有排名与搜索量，美国英语 3 条 CPC 未知，意大利语 9 条有 CPC。来源缓存深度均为 500，实际加载样本较小。
- 只读预检内使用产品现有过滤和 CSV 生成代码逐行比对当前页与全部已加载行，并核对 D1 自然搜索模块时间和缓存时间。只输出计数及一致性结果，不上传源数据或 CSV。
- 当前断网测试 760/760。托管页面凭据会话和 Opportunity Center 的真实建议尚需独立验收。

## 2026-12-10：预览 KV 凭据复验

- 维护者保存旧令牌设置后，[原预检重跑](https://github.com/sangshacx/SEO-Tool/actions/runs/48564799663) 仍显示两组市场 KV 401，Pages 和预览 D1 可读。GitHub 保存的预检凭据是否对应旧令牌尚未证实。
- 预检优先采用 GitHub Actions Secret `CLOUDFLARE_PREVIEW_KV_READ_TOKEN` 读取已确认隔离的预览 KV，缺省仍兼容旧凭据。Pages / D1 继续使用原有配置。日志仅增加凭据来源标签、HTTP 状态和数字错误码。
- 当前断网测试 758/758。没有记录任何令牌值、缓存内容或资源标识。

## 2026-12-10：V3 合并后真实数据预检

- PR #11 合并提交为 `1e41b5c`。只读预检同时列出 V3 集成分支和既有审计预览。未在生产应用迁移。
- 真实数据核查新增 D1 当前模块表的覆盖统计。该表是总览的优先读取来源，分别记录 organic 和 top_keywords 的覆盖、模块时间及有排名或搜索量的行数。原历史快照统计继续独立核对。
- [真实只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48564185764) 确认 `seo-pro-v3@1e41b5c` 已部署至 [合并版 V3 预览](https://a679c274.seo-tool-dme.pages.dev/v2.html)。美国英语与意大利语当前 D1 都有 organic 累计排名指标，模块时间分别为 12 月 9 日 16:28:30 和 16:32:14（香港时间），两组均无 `top_keywords` 模块。美国英语历史概览最后写入时间仍为 12 月 10 日 17:54:50，与模块时间口径不同。
- 当前断网测试 756/756。KV 两市场均返回 401，真实 Organic Keywords 逐词与 CSV 尚未对账。内嵌浏览器访问新预览超时。

## 2026-12-10：批量技术诊断缓存报告

- 在现有页面诊断内加入缓存批量报告，限制当前已管理网站的最多 10 个去重 HTTPS URL。仍使用现有后端站点、子域和属性校验，逐条读取既有 24 小时 Google URL Inspection 缓存。
- 报告展示 robots、索引状态、Google 抓取状态和 canonical，CSV 保留来源、采集时间、末次抓取、属性和原因码，分别标记有缓存、无新鲜缓存及读取不可用。Google 抓取状态不等同于实时 HTTP 状态。
- 不启动站点爬取，不发起实时 Google 或 DataForSEO 查询。断网全仓 755/755，浏览器验收覆盖同域约束、去重、混合结果及实下载。真实托管缓存覆盖仍待单独验证。

## 2026-12-10：Referring Domains 分页与 CSV

- 引用域沿用供应商排序。域名和质量筛选仅作用于当前已加载页，翻页保留筛选。视图与 CSV 明示供应商总量、已加载记录和匹配/导出行数。导出携带目标、包含子域的范围、采集时间和排序。
- 翻页先读缓存并消耗任何遗留的勾选状态。缺页保留当前结果，手动确认后只重试目标页。变更域名、排序或页大小会清除旧结果和确认。旧缓存中无法区分缺失的总量留空。
- 本轮断网全仓 752/752。隔离浏览器覆盖缓存缺页、单次确认后精确重试、保留筛选和下载。真实供应商样本对账仍待权限与数据。

## 2026-12-10：Keyword Gap 导出范围

- Keyword Gap 下载可选当前页或全部已加载匹配项。两种格式沿用相同的筛选和排序，保留域名、市场、语言、来源、采集时间、供应商总量（可知时）、加载/匹配/导出行数及范围。
- 旧缓存中供应商总量与行数相同且无独立证据时留空。新接口追加明确的供应商总量和请求上限，保留原结果字段。CSV 安全转义文本，真实 0 保留、未知指标留空。
- 当前断网回归 750/750。隔离浏览器覆盖两种实际下载、第二页、筛选无匹配及新增 API 请求为零。真实缓存跨市场逐词对账仍待完成。

## 2026-12-10：GSC 只读站点地图

- 采纳 PR #3 的 Sitemap List 概念，复用现有 Preview Access、GSC OAuth 及站点映射。只在手动点击后读取；属性由服务器读取当前映射。页面内分页不重复请求 Google。
- Google 提交记录包括待处理、错误与警告、提交和最后下载时间、按类型提交的 URL 数。缺失保留未知，不使用已弃用的 indexed 字段。没有文件抓取、提交、删除或新增数据持久化。
- 隔离测试覆盖认证、映射、空列表、分页及切站丢弃迟到响应。真实 Google OAuth 和获准属性的返回样本仍待实连验收。

## 2026-12-10：总览快照与刷新回读

- 维护者在托管预览切换 United States / English 后看到概览时间 12 月 10 日 17:54。该截图显示总览刷新请求已完成，不能单凭截图认定上游指标于 17:54 更新。意大利语 16:32 截图与原预检记录相符。 [再次查验](https://github.com/sangshacx/SEO-Tool/actions/runs/48521840505) 确认美国英语已有 2 条快照，最新写入 12 月 10 日 17:54:50（香港时间），与截图一致。意大利语仍为原快照，KV 检查仍返回 401。
- 概览 API 提供独立的快照写入时间，模块来源时间仍各自保留。刷新弹窗区分请求完成、缓存回读失败及当前市场已切换；主页面以实际 GET 状态为准。
- 回归覆盖快照与模块日期不同、缓存失败可重试、刷新过程中切换市场。只读预检继续核对两市场 D1 快照，KV 逐词/CSV 对账仍以实际权限和数据为准。

## 2026-12-10：总览 GSC 建议范围

- 维护者在托管预览 `550e421a` 确认意大利语 Overview 加载。页面显示的 16:32 与 D1 只读记录相符。截图中的全站 GSC 重合建议与顶部 DataForSEO 市场选择同时展示，原卡片缺少 GSC 范围。
- 现在卡片公开显示全站 GSC 或实际使用的国家级证据，以及搜索语言未知。切换市场立即清除旧建议并禁用旧的研究入口；缓存、评分、API 参数和授权保持原样。
- 该修复通过断网回归。美国英语的真实浏览器页面、KV 逐词和 CSV 对账仍待验证。

## 2026-12-10：托管预览跨市场对账

- 只读预检增加 Pages 部署清单分页，分别核对审计分支和旧开发分支的成功部署及提交，同时统计两市场最近 D1 快照是否具有累计排名值和可用关键词样本数量。
- 日志只记录公开部署主机、提交、时间、市场、覆盖标记和样本量，不输出关键词、数据库资源标识或凭据。固定参数化 SELECT 只在验证过的隔离预览 D1 上执行，KV 请求只读。
- 当前断网回归 745/745。用户登录后的托管页面、真实移动端数据和逐词 CSV 对账需按实际 Access 路径复验。

- [托管只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48516534915) 在部署清单中确认独立分支的 `0292efa` 已发布至 [Cloudflare 预览](https://550e421a.seo-tool-dme.pages.dev/v2.html)。预检读取了最近的部署分页，尚未在当次清单中找到仅改审计工具的 `f0566ab`。旧分支仍可查到 `d07618c`。
- 两市场各有 1 条 D1 自然搜索快照，时间分别为 2026-12-09 16:28:30 和 16:32:14（香港时间），都保存了累计排名关键词指标，`top_keywords` 样本行数未提供。KV API 返回 401，不能据此判断缓存缺失。内嵌浏览器连接超时，真实页面和 CSV 未完成验收。

## 2026-12-10：GSC Performance CSV 导出

- Queries、Pages、Potential Cannibalization 及单页 Page Queries 支持下载当前已加载的最多 100 行。CSV 保留站点、GSC/D1 来源、实际日期、当前及对比期覆盖天数、限制说明和导出范围。GSC 使用全国家数据，搜索语言不可用；未提供的指标留空。
- 保存当前视图的报表快照，切站、切视图、清空或改选日期时禁用过期导出。单页钻取切换时丢弃迟到响应。下载在浏览器内生成，不要求额外数据请求。
- 沿用当前 GSC OAuth、属性映射、技术诊断中的 URL Inspection。PR #3 早于这些代码，其站点地图只读列表仍待独立接入与真实 OAuth 验证。当前断网全仓测试 743/743。隔离浏览器证据含报表和单页 CSV 下载验证。

## 2026-12-10：本机 MCP 入口

- 对照 PR #6 的工具发现和调用契约，先实现本机 stdio，复用 V3 Content Brief 与 Content Clusters 的输入验证和输出。README 含客户端配置示例。
- 工具只处理调用方输入，仅发布 `generate_content_brief` 和 `cluster_keywords`。通过进程测试验证协议协商、工具发现、双工具调用、拒绝范围外参数、单条 64 KiB 上限以及错误后继续收包。
- 当前断网全仓测试 741/741。本机 MCP 使用断网子进程且从仓库外的目录启动。远程 MCP/REST、客户端账户实连、OAuth 授权和 GSC/DataForSEO 拟接入范围仍待各自验证。没有 Cloudflare 配置或数据库变化。

## 2026-12-10：AI 可见度手工 GEO 观察

- 采纳 PR #5 的手工观察 CSV 结构和分母口径，接入现有 AI 可见度面板。文件在页面内存处理，换站或刷新清除。以文件内的平台（可包含模型）、国家代码、语言分别汇总，选定站点用于引用匹配。
- 提及率仅使用含回答的样本，引用率仅使用标为完整并且 URL 可解析的引用样本。完整记录的空引用是已知无引用。部分引用可计入已见引用样本。缺分母显示未知。因样本由用户选择，结果仅适用于导入的观察记录。
- 可下载空白模板及当前范围的 JSON。JSON 保留原始回答、提问、观察时间、引用和来源。手工样本不上传或写入 D1/KV。
- 当前断网全仓测试 738/738，覆盖多市场、去重、部分/缺失引用、真实 URL 边界、无效日期及多行 CSV。隔离浏览器验收包含导入、市场切换、下载证据与零新增 API 请求。

## 2026-12-10：Content Plan 简报模板

- 采纳 PR #4 的 B2B、内容站、Affiliate、工具页简报结构，复用 V3 Content Brief API 和当前工作区。同一个关键词保留多个模板版本及旧通用简报。再次查看已生成的模板无需请求。
- 新模板支持简体中文和英文结构，其他语言明确标注目标语言与英文草稿。导出的 Markdown 带模板、语言、核验状态及 H1/H2/H3。没有输入意图时明确标注为模板默认。
- 新模板提供核验清单，B2B 核对规格和认证，评测核对样本、价格及佣金披露，工具页核对输入边界和可复现结果。模板输出始终标记为待核验。
- 断网全仓测试 736/736。浏览器验收覆盖切换模板、复用旧版本和实际 Markdown 下载。

## 2026-12-10：Content Plan 本地 XLSX 导入

- 采纳 PR #2 的现有 XLSX bundle 与许可证，文件内容与 `da82977` 的 Git blob 一致。通过浏览器 Worker 选择工作表序号，文件和解析结果不上传后端。
- 导入只读 Keyword 或 关键词 列，保留已有规划并去重。表格显式标注其他 Market Scope、Location Code 或 Language Code 时跳过对应行。无市场标记的行进入用户当前选定的站点和市场。
- 对应现有 Content Clusters 接口最多 100 个关键词。加入新词会清除已过时的主题分组，保留关键词与既有 Brief。导入状态区分重复、市场不匹配、无效行。导出 CSV 显示 XLSX 来源并将公式样式的文本保持为文本。
- 浏览器验收用本地生成的两张工作表核查第 2 张导入、去重、市场隔离、导出与零 API 请求。XLSX 导入未改动服务器、D1 和 KV。
- 断网全仓测试 733/733。

## 2026-12-10：开放 PR 采纳对账

- [开放 PR 对账](docs/open-pr-adoption-audit.md) 记录 #1–#6、#9 和 #10 的 Base/Head、历史 CI、同路径覆盖和采纳范围。#10 的 43 个提交全部可从当前分支到达。#1–#6 来自另一条旧 V2 分支链。
- #6 确实含 MCP、OAuth scope 和版本化 REST。其完整分支包含旧身份和 D1 架构，需按工具边界独立评审。先评估 #2 的本地 XLSX 工作流、#4 的简报模板及 #5 的人工 GEO 样本。
- V3 31 项迁移在内存 SQLite 通过。旧 GSC 迁移在当前 schema 上复现同名表冲突并回滚。断网 Node 回归 729/729。托管预览的登录后缓存数据与真实 GSC 仍待验收。

## 2026-12-10：跨市场复核与 Opportunity Center 建议依据

- Cloudflare 只读预检再次确认美国英语与意大利语各有一条预览 D1 自然搜索快照。KV 样本读取在两个市场均返回 401，尚不能逐词对账。无 DataForSEO 实时请求。
- Opportunity Center 统一使用独立供应商总量口径，旧缓存的样本回退值保持未知。首选建议、行动队列和页面机会均可展开对应来源，查看 DataForSEO 市场与缓存时间，以及实际使用的 GSC 页面或 Query+Page 地域、日期和语言限制。
- 建议和分数规则保持原有口径。当前市场不引用全站 GSC 的窗口，搜索量与 GSC 点击曝光分开标注。浏览器验证展开依据不发请求，切换站点会清理旧证据。

## 2026-12-10：Top Pages 和 Position Changes 样本与导出

- 两张表在全部已加载样本上筛选和排序，再按每页 50 条分页。缺失数值排在已知值之后，排序相同时使用 URL 或关键词作为次序。翻页、筛选、排序和 CSV 仅处理已加载结果。
- CSV 支持当前页或全部已加载匹配项，记录目标、市场、语言、来源、快照时间、排序、样本与导出范围。Position Changes 保留供应商前后更新时间和此前绝对排名。
- 新 Ranked Keywords 和 Relevant Pages 响应分别记录供应商总数和样本大小。旧缓存的总数大于原始样本数时可核实，无法区分的总量保持未知。保持原缓存键和回退字段兼容。
- 断网全仓测试 727/727，大样本排序、缺失值、旧缓存总量口径和 CSV 已有回归覆盖。

## 2026-12-10：自然搜索报表排名区间

- Organic Keywords、Organic Competitors、Top Pages 和 Provider History 使用相同的累计排名规则。供应商完整提供所需区间时计算累计值，保留明确返回的 0。未知区间的累计值返回 `null`。
- 新缓存记录排名计算口径，旧缓存沿用已加载的词、页面、日期与非排名指标。旧累计排名缺少核实依据时显示未知，保留旧版可区分的直接 Top 1 正数。未修改缓存键、旧记录或费用逻辑。
- Opportunity Center 读取 Top Pages 时使用相同口径。历史曲线在缺失观测处断线，关键词 CSV 缺失位置保持空白。
- Windows 断网全仓测试 723/723。托管预览登录后的缓存和跨市场样本核对仍待完成。

## 2026-12-10：竞品快照与 Dashboard 排名统计

- Dashboard 与竞品快照共用 Ranked Keywords 归一化。Top 3 和 Top 10 只有在所需的供应商区间均存在时才累加，保留明确的 0。
- 旧竞品缓存无区间证据时保留已观测的 Top 1、汇总与关键词样本，累计排名显示未知，不修改 KV 旧记录，也不会自动发起实时请求。采用原缓存键，Dashboard 样本上限 10 条和独立快照样本上限 50 条随缓存保留。
- 竞品页面标注 DataForSEO 来源、获取或缓存时间、实际返回样本数和请求上限。测试覆盖缺失区间、真实 0、旧缓存兼容和 Dashboard 样本复用。Organic Keywords、Organic Competitors、Top Pages 与 Organic History 的独立排行区间处理仍待核对。
- Windows 断网全仓测试 722/722。

## 2026-12-10：旧版代理的费用确认

- 旧版代理只在请求携带布尔值 `allow_live_request: true` 后转发原始任务数组。旧数组请求返回零费用 409 并给出任务数，旧版 UI 确认一次后只重试同批任务。侧栏显示最近一次供应商返回的费用和任务数，批量分析移除固定单价。
- DataForSEO 官方文档明确 User Data 和 ChatGPT、Claude、Gemini、Perplexity 的 Models List 为免费查询。凭据、健康检查与 Prompt Models 继续受环境级停用开关约束。
- Node 测试覆盖旧数组、非布尔值、无效任务数组和确认后的供应商请求体。浏览器验收使用隔离 mock 检查取消、一次重试及费用展示。

## 2026-12-10：关键词研究与竞品快照的单次付费确认

- Keyword Overview、Keyword Ideas、SERP Reality 和竞品快照继续优先读取缓存。缓存未命中且环境允许实时查询时，API 仅接受布尔值 `allow_live_request: true`。浏览器在收到 409 后显示任务数和原查询范围，取消后不重试，确认后按原市场和参数重试一次。
- 将本分支的历史 Keyword Ideas 验证工作流改为断网路线测试，移除向托管预览发送实际请求的步骤。未触发历史工作流或修改其线上分支。
- 旧版代理、凭据检查、V2 健康检查与 Prompt Models 的调用和计费语义仍需独立评审。托管预览状态页未能从当前浏览器会话读取，已验证的配置和隔离运行时结果见下方。
- Windows 断网全仓测试 719/719。

## 2026-12-10：Pages Functions 运行时验证

- 在全量验收加入 Wrangler 本地 Pages Functions 作业，使用临时 KV、D1 和 `DATAFORSEO_ENABLED=false`。用实际 HTTP 路由核查旧版代理、凭据检查、已确认的 Keyword Gap 缓存未命中，以及本地 KV 命中。最后核对 D1 记账只有一条零费用缓存记录。
- Cloudflare 只读就绪检查根据触发分支查找托管预览并核对提交。报告项目预览配置和成功部署所记录的开关状态，仅显示分类值。
- 初次托管预览检查确认 `7e201b9` 已部署，项目预览与该部署都标注 DataForSEO 停用。预览 D1/KV 隔离、迁移账本无漏项。匿名页面与 API 返回 403，未确认 Cloudflare Access 命中和已登录 API 响应。
- Windows 断网全仓测试 716/716。GitHub Actions 单独执行 Wrangler 作业和已托管预览的只读检查。

## 2026-12-10：DataForSEO 实时费用阻断

- 开发分支实现环境级开关。缺省保持现有兼容性。显式停用或填入无法识别的值后，API 实时出口返回 `503 DATAFORSEO_DISABLED`，费用与任务数为零。可用缓存和只读报告继续提供结果。
- 隔离测试覆盖旧版代理、旧版与 V2 凭据检查、已确认的 Keyword Gap 请求、Dashboard 刷新及两者缓存命中。Dashboard 在获取租约前后核对实时需求，并在供应商记账前检查开关。
- Windows 断网全仓测试 `node --import ./tests/no-network-preload.mjs --test tests/*.test.mjs` 通过 715/715。
- 未发起真实供应商请求。下一步在具备隔离绑定的 Cloudflare 预览验证实际变量配置，并逐一核对旧版与 V2 的请求级付费确认。

## 2026-12-10：V3 浏览器分支与生产预检评审

- `fix/v3-browser-modules` 的四个浏览器镜像和工作流在评审前与当前版本完全一致。将字节一致性检查接入全量回归，专用 Chromium 工作流改为使用实际的窄屏菜单和域名情报链接。
- `fix/v3-release-verification` 三个独有提交涉及旧基线工作流和 Organic UI。当前分支已建立更新的范围、缓存优先与回归验证，旧分支不直接合并。
- `ops/production-preflight` 有三份配置或 Access 只读核查和两份具备生产写入能力的历史工作流。旧配置核查依赖历史资源 ID，并把 `DATAFORSEO_ENABLED=false` 作为安全条件，而评审时的代码未读取该变量。修复见上方记录。未运行这些旧工作流。
- 本地 390、768、1440 像素真实浏览器导航到域名情报。范围包含移动窄屏菜单、页面入口、脚本加载和页面错误。断网全量 Node 712/712。

## 2026-12-10：Domain Intelligence 分支与 DNS 证据

- 对比 `feature/domain-intelligence` 的 12 个独有提交，API、页面、独立测试、工作流、README 和旧版导航的文件内容已等价。当前 V2 导航也可进入域名情报，无需整体合并。
- DNS 服务错误或截断时尝试备用解析器。页面和 CSV 区分解析完成无 A/AAAA、NXDOMAIN、部分结果、查询失败；NXDOMAIN 仅代表解析器响应，不等同于未注册。参见 [Google DoH JSON 格式](https://developers.google.com/speed/public-dns/docs/doh/json)。
- 本地三个视口核对了模拟 DNS 展示与真实 CSV 下载。全量断网回归 711/711。公开 RDAP/DNS 连通性与隔离回归分别记录。

## 2026-12-10：Prompt Tracker 站点与表单隔离

- 读取列表和历史时检查站点、市场和请求顺序；换站时清空旧列表、历史和回答。表单修改后，旧保存回执不会关联 Tracker，旧回答不会渲染。模型列表也校验平台和请求顺序。
- 付费确认在 Prompt Test 提交时消耗。编辑期间的已提交请求可能仍在供应商处完成，界面提示核对费用记录。
- 本地 390、768、1440 像素浏览器验证旧列表、旧回答和未重新确认的二次提交。断网 Node 回归 709/709，未运行真实提示词测试。

## 2026-12-10：DataForSEO AI Visibility 请求范围

- 已复现切换站点后旧竞品响应覆盖当前结果，以及失败的付费请求可遗留确认。概览、竞品、页面、历史和引用读取加入范围校验；一次性确认在提交时消耗。
- 本地 Chrome 三个视口使用隔离竞品请求验证切换范围和模拟失败后不能直接重试付费。第一方 GSC 与自定义 Prompt Tracker 维持各自的数据范围。

## 2026-12-10：AI Visibility 第一方 GSC 站点隔离

- 站点切换后立即清空旧曝光与关联字段。并发读取只采用当前站点的最新请求，站点名称和全局范围显示在来源说明中。
- 同站点切换国家、语言或第三方 AI 平台时保留全站 GSC 数据。浏览器使用两个模拟站点以逆序完成请求验证，覆盖 390、768、1440 像素；707 后续扩展的全量 Node 断网回归当前为 709/709。

## 2026-12-10：GEO 的 GSC 趋势覆盖

- 已复现两个 4/7 天窗口也可触发曝光下降或消失的误判。现要求两个比较窗口各有完整的有效记录才显示涨跌或生成恢复复核。日记录和覆盖计数保留，实际观测零值与缺失区分。
- 界面也验证覆盖，即使读取旧版响应也不显示稀疏窗口的差值。此修改仅涉及站点级、所选 Search Appearance 的第一方数据。
- 390、768、1440 像素 Chrome 通过隔离覆盖测试。全量断网 Node 709/709，未执行同步或付费请求。

## 2026-12-10：Keyword Mapping 观察时间证据

- 改用供应商 SERP 观察时间判断 7 天新鲜度与 3 天相对间隔。观察时间缺失、无时区或超前时只显示重叠并提示人工复核。样本不足或观察已经过期时不产生共页或分开建议。
- 页面分别显示观察时间、缓存写入时间、前十样本数和复核原因。用户改选关键词或保存人工目标后清除旧分析，并忽略该分析的迟到响应。
- 本地 Chrome 390、768、1440 像素宽度的隔离验证通过；断网 Node 回归 707/707。本次不调用实时关键词或 SERP 提供商。

## 2026-12-10：Topical Map 候选与页面验证

- 词汇分组不再把缺失意图补成信息型。API 新增候选计数和独立的 `verified_page_count: null`。旧版 `*_page_count` 字段作为兼容别名保留，含义仍为关键词候选数。
- 旧浏览器计划从原始关键词条目读取记录的意图，避免继承旧版聚类的默认标签。CSV 将关系明确标为主题候选，附市场、规则版本、生成时间和未核验状态。
- 本地 Chrome 390、768、1440 像素视口实际下载并核对旧版计划的 CSV。全量断网 Node 706/706。未执行付费请求，未生成实际页面或确认内链。

## 2026-12-10：Keyword Gap 费用守卫与样本覆盖

- 路由只接受布尔值 `true` 授权付费。其他缓存未命中返回 409，费用和提供商请求数均为 0。网页勾选在提交时消耗，范围更新时清除结果及确认。
- 明确区分 DataForSEO 所选市场中的观测范围、提供商匹配数和最多 50 条的已加载样本。未知排名或 KD 排在有效值后，排名 0 不会进入 Easy Win。评分公式未改。
- 依据 [DataForSEO Domain Intersection](https://docs.dataforseo.com/v3/dataforseo_labs/google/domain_intersection/live/)。本地断网回归 704/704，远程浏览器用例覆盖 409、勾选后单次提交和切换目标。

## 2026-12-10：Opportunity Center 范围切换

- 本地浏览器已复现切换推荐范围后继续显示上次缓存来源。现在目标、市场、语言、推荐范围或 GSC 筛选变化时立即清理旧评估输出。
- 请求代次保护切回原范围的场景，过期错误不会覆盖当前状态，已经失效的工作流操作不能提交。保留既有数据来源和评分公式。
- 390、768、1440 像素的 Chrome 隔离样本通过，Node 断网回归 702/702。

## 2026-12-09：Opportunity Center 来源与评估输入

- 复现空缓存被报为就绪，以及样本被当前范围排除后仍标为可用评估证据的问题。来源卡分别显示缓存状态、样本数、进入评估的行数、提供商报告总数、深度和缓存时间。
- 评估输入行数是进入规则引擎前的输入数量，不能代表生成的建议数。全站 GSC 范围明确标注 DataForSEO 不参与。评分公式与权重未改。
- 本地 390、768、1440 像素 Chrome 通过来源及范围切换用例，断网 Node 回归 702/702。测试使用隔离数据。

## 2026-12-09：Organic Keywords CSV 导出

- 当前页和全部已加载匹配项共用当前本地筛选结果。导出在浏览器内生成，未发起外部请求；范围更改和无匹配时禁用。
- CSV 保存目标、国家和语言代码、来源、快照时间、关键词指标及 SERP 各自时间、请求深度、缓存深度、加载数、匹配数、导出数和提供商总数。未知值留空，保留有效零值，对可能触发电子表格公式的文本做转义。
- 390、768、1440 像素本地 Chrome 下载并检查了两种 CSV、筛选后下载、空结果及切换目标。断网 Node 回归 700/700。

## 2026-12-09：自然搜索子报表查询范围

- 本地浏览器复现 Top Pages 在意大利语切到美国英语后误显示 50 条旧结果。Top Pages、Position Changes、Organic Competitors 现共用范围校验，切换范围会丢弃迟到响应、清理旧表格及时间窗口。
- 结果注明请求目标、市场、语言和来源。用户勾选的实时查询授权在发出该次请求时清除；没有缓存的未授权请求继续由既有费用守卫阻断。
- 本地 Chrome 的 390、768、1440 像素分辨率均通过范围切换和重新加载验证。全量断网 Node 回归 698/698。真实数据对账仍受前述预览 KV 读取限制。

## 2026-12-09：自然关键词缓存键与预览样本核查

- 修复 Organic Keywords 和 Position Changes 将完整 URL 转小写而造成的缓存碰撞。保留原有域名键。对旧页面键只复用存储目标完全一致的记录，错配以缓存未命中处理。
- 两组新增回归覆盖路径与查询参数大小写、旧缓存兼容和跨市场错配。断网 Node 全量测试 698/698。
- 独立分支的 Cloudflare 预检从验证通过的预览 KV 只读检查美国英语与意大利语样本。日志仅记录缓存状态、指标覆盖数量和时间，不输出关键词或数据库标识。该检查用于确认样本可用性，原始上游数据仍需独立对账。
- [首次 KV 样本检查](https://github.com/sangshacx/SEO-Tool/actions/runs/48324894110)对两个市场均返回 HTTP 401，缓存是否存在尚未知。检查补充了对已验证预览 D1 的固定参数化 SELECT，仅统计历史快照数量和最近采集时间。
- [预览 D1 实时覆盖检查](https://github.com/sangshacx/SEO-Tool/actions/runs/48325405796)确认美国英语与意大利语各有 1 条包含可用自然搜索模块的历史快照。最近捕获时间分别为 2026-12-09 16:28 和 16:32（香港时间）。复测 KV 仍为 HTTP 401，无法逐关键词核对。
- [DataForSEO Ranked Keywords 字段说明](https://docs.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live/)确认自然排名使用分组位置，搜索量为月均估计值，CPC 及估算流量价值为美元。关键词指标更新时间与 SERP 更新时间分别保存。

## 2026-12-09：Organic Keywords 查询范围与用户侧预览验证

- 项目所有者确认使用获准账号访问 `audit/opportunities-v05` 预览并看到 SEO Overview。另一次匿名请求返回 302 并跳往 Cloudflare Access 登录域名。此证据只覆盖该分支入口；通配策略和获准缓存路由的独立端到端核查仍待完成。
- Organic Keywords 在旧实现中会显示切换市场前的响应。现在切换目标、站点、市场、语言或深度会清空旧关键词和概览，并丢弃迟到响应。请求保存其市场范围，结果显示市场、语言和来源，实时勾选在提交时消耗。
- 390、768、1440 像素本地 Chrome 用隔离样本复现并验证修复。51 条结果分页为 50+1，筛选回到第一页，翻页和筛选未发额外请求。断网 Node 回归 696/696。CSV 与真实跨市场对账待补。

## 2026-12-09：Backlink Gap 分页筛选与导出

- 同一个域名、竞品和每页数量查询翻页时保留关键字筛选、优先级和排序。新查询成功后恢复默认值。空结果保留分页控件并禁用导出。
- 本地 Chrome 390、768、1440 像素宽度用隔离测试数据复验了筛选、翻页及实际 CSV 下载。CSV 仅包含可见域名。全量断网 Node 回归 696/696 通过。
- GitHub 隔离浏览器用例覆盖排序、无匹配结果、实际 CSV 内容和文件名、缓存缺失、单页授权后保留条件，以及切换查询时重置条件。

## 2026-12-09：Cloudflare 预览隔离核查

- 上一轮 [Cloudflare 只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48302313436) 的日志确认生产分支为 `main`、生产与预览的 D1 和 KV 绑定各自不同、预览 D1 与迁移配置相符。
- 独立分支可运行只读预检及预览就绪检查。预设检查部署分支为 `audit/opportunities-v05`，也可通过工作流输入指定其他既有预览分支。
- 就绪检查会单独报告目标部署、匿名访问拒绝、当前 Access 策略、认证缓存路径和预览迁移账本。迁移账本查询只执行固定的 `SELECT`。
- [本轮实时配置预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48314181764)通过。生产分支为 `main`，D1/KV 绑定隔离，预览迁移目标匹配。
- [现有预览就绪检查](https://github.com/sangshacx/SEO-Tool/actions/runs/48314181465)定位到 `audit/opportunities-v05` 的 `d07618c` 部署。预览 D1 账本已应用 31 项，无缺失或额外迁移。分支别名与部署直链的 UI、站点 API 共四次匿名探测均为 403。当前响应缺少可归因于 Access 的标识，Access API 未返回匹配的全主机通配应用，CI 也未配置 Access 服务令牌。需要在 Cloudflare 控制台核对实际策略，并用现有获准账号复验缓存路由。

## 2026-12-09：Backlink Gap 浏览器回归与迁移验证

- 超时原因是断言未包含总页数。三页样本实际渲染为「第 1 / 3 页」等格式。已更新工作流断言和契约测试，并改为点击机会清单中的真实控件。
- 本地 Chrome 158 使用静态页面和隔离 API 样本，覆盖 390×844、768×1024、1440×900。三组均通过缓存首页、下一页缺失保留当前结果、确认仅授权当前页、后续页回到缓存优先、上一页缺失等流程。没有页面 JavaScript 异常或整页横向溢出。
- 使用 Node SQLite 内存数据库，开启外键检查后顺序执行 31 个迁移，`PRAGMA integrity_check` 为 `ok`，`PRAGMA foreign_key_check` 返回 0 行。此记录覆盖全新数据库。
- GitHub 连接器发布的 `70199e35dc7982daad44e1fab26a4d8aa96d7063` 与本地 `86622edf1760e91f1113897310539160ccff7d70` 的 Git 文件树完全一致。连接器将两次本地提交整合为一个远程提交，后续在能连接 GitHub 的环境中需先核对历史再同步。
- [GitHub 全量验收](https://github.com/sangshacx/SEO-Tool/actions/runs/48311413229)通过。Linux Node 22 当前代码 695/695，旧基线 6 个失败已如实写入摘要。
- [隔离浏览器证据](https://github.com/sangshacx/SEO-Tool/actions/runs/48311413390)通过，已上传[三个视口的截图](https://github.com/sangshacx/SEO-Tool/actions/runs/48311413390/artifacts/16290800127)。Cloudflare 部署和真实数据验收以各自证据为准。

## 2026-12-09：Codex 第一阶段审计与首轮修复

### 工作位置

- 独立 worktree：`C:\Users\22775\.codex\worktrees\v3-audit\SEO-Tool`
- 分支：`codex/v3-audit-handover`
- 起点：`d07618c9479e42d2ec853cd6ed719e9358cf6b5d`
- 原始仓库与 `main` 未修改。

### 已核验事实

- 当前基线相对 `seo-pro-v3` 多 43 个提交。
- PR #9 与 #10 是同一旧基线上的兄弟分支，不能把 #9 当作 #10 的前置依赖或整分支合并。
- GitHub 当前代码 full-regression：692/692 通过；full-acceptance 红灯来自旧基线 6 个既有失败。
- browser evidence 在 Backlink Gap 首页标签等待处超时，缺少失败诊断。
- 预览 URL 在实际桌面 Chrome 可加载 Overview/Backlinks；只执行缓存分析，费用为 0 美元。
- 当前代码包含 68 个 V2 API 文件、31 个迁移、19 个 Actions 工作流；未发现独立 MCP server。

### 本轮代码修改

- 修复 5 个 Windows 跨平台测试问题。
- 增加 2 个 CI 工作流契约测试。
- 将旧 baseline comparison 改为非阻断且写入摘要，保留当前回归的阻断语义。
- 改善 Backlink Gap 浏览器证据的模块等待、提交方式与失败诊断。
- 建立五份永久项目文件和实施计划。

### 验证命令

```powershell
node --test tests/dashboard-refresh-preview.test.mjs tests/site-dashboard-api.test.mjs tests/site-profiles-api.test.mjs tests/site-profiles-migration.test.mjs tests/v2-market-catalog.test.mjs
node --test tests/opportunities-ci-contract.test.mjs
node --import ./tests/no-network-preload.mjs --test tests/*.test.mjs
git diff --check
```

本次工作树最终验证结果：

- 受影响测试：32/32 通过。
- CI 契约测试：2/2 通过。
- 全量断网 Node 回归：694/694 通过，0 失败，耗时约 4.85 秒。
- JavaScript 语法扫描：356 个 `.js`/`.mjs` 文件，0 失败。
- `git diff --check`：通过。
- Python：本机无可用解释器，未运行；不得把 PR #9 旧分支的 6/6 记录当作当前分支结果。

### 未完成/阻塞

- 本机无 Python 解释器；当前工作树的 Python 测试尚未重跑。
- browser workflow 修改尚未在 GitHub runner/Cloudflare preview 复验。
- 移动端完整关键路径尚未完成实际验收。
- 真实 GSC、跨市场数据对账和 DataForSEO 实时数据未验证；实时请求需要项目所有者批准。
- 未合并分支仍需逐提交评审，尤其 Domain Intelligence 与 production preflight。

### 下一位开发者的起点

1. 阅读 `AGENTS.md` 和 `PROJECT_STATUS.md`，确认工作树干净及当前提交。
2. 查看本节最终验证结果；若缺失，不得引用旧的 692/692 代替当前分支测试。
3. 推送独立分支后运行 GitHub Actions，优先确认 full acceptance 与 browser evidence。
4. 依据 `ROADMAP.md` 的 P0 顺序完成移动端、迁移链与来源契约，不要先增加新功能数量。
