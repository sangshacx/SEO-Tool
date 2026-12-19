# SEO-Tool V3 项目状态

## Site Explorer 全球范围正式上线（2026-12-20，Asia/Hong_Kong）

[PR #29](https://github.com/sangshacx/SEO-Tool/pull/29) 已合并并上线，正式提交 `c41b7af` 的 790 项测试全部通过。登录[正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)后确认默认全球所有语种，单一市场仍可选。当前站点全球关键词缓存缺失，未发起付费请求。此前预览阶段的待发布状态已结束。[正式发布验证](https://github.com/sangshacx/SEO-Tool/actions/runs/50513164618)。

## Site Explorer 全球预览验收（2026-12-20，Asia/Hong_Kong）

[PR #29](https://github.com/sangshacx/SEO-Tool/pull/29) 在独立分支 `codex/worldwide-site-explorer` 完成全球范围开发，未合并，生产仍为 `8261934`。[精确提交验证](https://github.com/sangshacx/SEO-Tool/actions/runs/50510229338) 790/790 通过。预览已登录并验证三张报表的缓存缺失提示和市场切换，未触发付费请求。

## GSC 汇总复用已上线（2026-12-16，Asia/Hong_Kong）

生产 D1 已应用并核验 0032，PR #27 已合并并发布为 `8261934`。783 项断网测试通过，Cloudflare 核实正式版本和访问控制。额外 D1 读取限于迁移记录和表存在性，未运行 Google 同步或 DataForSEO。实际生产报表的读取降幅仍待观测。 [迁移核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49690134025) · [发布验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49690880432)

## 全球总览已上线（2026-12-15，Asia/Hong_Kong）

经用户批准，[PR #28](https://github.com/sangshacx/SEO-Tool/pull/28) 已合并并发布为 `72bce51`。总览默认「全球 · 所有语种」，其他工作区只在进入总览后才加载总览数据。Cloudflare 已核实生产提交和访问保护，合并提交的 782 项断网测试通过。未执行迁移、GSC 同步或付费查询。[生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49557955161)

2026-12-15 香港时间，经用户批准执行 PR #27 发布。生产仍为 `5f2eec2`，D1 绑定与预览隔离，迁移预检确认仅缺 0032。Wrangler 执行时报告 D1 额度耗尽。随后使用单条只读核查确认 `migration_recorded=0`、`revision_table_exists=0`。PR #27 未合并，未部署新版本。生产 D1 免费日额度在香港时间 12 月 16 日 08:00 重置；重试前先复核迁移记录、正式提交和 PR 确切提交，迁移通过后再合并、部署并核对实际读取量。 [迁移运行](https://github.com/sangshacx/SEO-Tool/actions/runs/49483501879) · [只读复查](https://github.com/sangshacx/SEO-Tool/actions/runs/49483691813)

在临时 Cloudflare Workers 本地 D1/KV 应用全部迁移，确认 `0032_gsc_report_revisions.sql` 已应用且无待迁移。同一 40,000 行合成样本、同一对 Query+Page 与重合诊断报表，使用实际 D1 响应的 `meta.rows_read` 对照。原版共读取 280,110 行，首次加载读取 240,111 行，缓存命中读取 200,111 行。汇总部分由 80,000 降至 40,000，再降至 0 行。三次报表数据一致，同一天分区替换后下一次读取使用新结果。计量限于本地 Workers 运行时及合成样本。托管与生产数据库未应用迁移，未同步 Google 或调用付费服务。 [本地 D1 验收](https://github.com/sangshacx/SEO-Tool/actions/runs/49481824351) · [PR #27](https://github.com/sangshacx/SEO-Tool/pull/27)

草稿 PR #27 复用 GSC 当前期与比较期的覆盖天数、点击、曝光及加权平均排名汇总。机会中心同一次请求共用 Query+Page 的汇总读取，未筛选具体 URL 的相同站点、属性、维度和时间窗口跨请求复用 KV；具体页面仍读取 D1。迁移 0032 只新增小型版本表，不回填历史数据，基础分区替换与新版本同批提交，因此同步或清空同日分区后，旧结果不会再被新读取命中。4 万行本地样本的两份报表汇总扫描次数由 2 次变为首次 1 次、随后 0 次，结果一致。行明细和排序继续读取 D1。确切提交通过 780 项离线测试，已部署隔离预览；迁移只在本地测试数据库验证，托管环境未应用。部署新同步代码前需先应用 0032。未同步 Google 或发起 DataForSEO 请求。 [PR #27](https://github.com/sangshacx/SEO-Tool/pull/27) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49480702471) · [隔离预览](https://80cc3da2.seo-tool-dme.pages.dev/v2)

2026-12-15 香港时间只读核对 Cloudflare D1。账户当日 UTC 用量面板显示读取 8.14M / 5M、写入 38.81k / 100k。数据库最近 24 小时面板分别显示 `seo-pro-production` 约 8M 读取和 39k 写入，`seo-pro-preview` 读取与写入均为 0。两个面板统计窗口不同。生产 Query Insights 按读取排序，`gsc_search_analytics_daily` 上两条 Query+Page 比较期覆盖/汇总累计读取约 2.55M（63 次）和 1.62M（40 次），按页面分组的区间比较约 1.70M（29 次），前三项合计约 5.87M。代码中 GSC Performance 和 Opportunity Center 共用明细聚合读取。Query Insights 未区分这些执行是由哪个页面或后台操作触发。下一步优先测试重复聚合的读取复用，再按相同窗口和数据核对行读取量。此次仅查看指标，未改数据库、配置或套餐。

经用户批准，在 Cloudflare Pages 的生产环境开启 `DATAFORSEO_ENABLED`，用同一应用提交 `5f2eec2` 完成重新部署。Cloudflare 确认新的正式部署，预览与其他生产配置一致，匿名路由继续受 Access 保护，779 项离线测试通过。生产免费健康检查返回 HTTP 200、DataForSEO 20000，凭据可用。美国英语 Standard · 500 使用手动输入域名、未勾选付费确认，稳定显示缺缓存和逐次确认提示。未执行付费查询。生产工作台的新会话中网站下拉未加载，网站管理报告 D1 当日读取额度已用完。单次直读站点接口返回一条已存记录，现场未修改站点配置或 D1。 [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49472082569) · [工具入口](https://seo-tool-dme.pages.dev/v2#website)

2026-12-15（香港时间）经用户批准，PR #26 合并并发布为 `main@5f2eec2`。Cloudflare 确认正式部署、隔离绑定和访问保护，779 项离线测试全通过。仅对 Great Ocean Waterproof 首页执行一次 Google URL Inspection，收到 `PASS`、`Submitted and indexed`、`SUCCESSFUL`，检查时间 `2026-12-15T02:57:23.943Z`。生产批量报告随后只读命中 1 条。浏览器下载真实 CSV，实际打开校验 UTF-8 BOM、1 条 `observed` 记录及 12 个字段，包括来源、URL、检查时间、抓取和索引状态与 Google canonical。未触发 DataForSEO 或 GSC 表现数据同步。验收范围为首页这一个真实样本。 [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49450569647) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

2026-12-15（香港时间）经用户批准发布 PR #25，Cloudflare 确认生产 `d2aebfe`，778 项离线测试通过。只对 Great Ocean Waterproof 首页复测一次，返回 `GOOGLE_INSPECTION_TRANSPORT_ERROR`，随后仅缓存复查仍为缺缓存，无真实 CSV 可供验收。此前 Cloudflare 隔离探针已复现 `redirect: "error"` 阻止 OAuth/GSC 发送请求；Google 技术诊断客户端仍使用该选项。草稿 PR #26 改为 `manual` 并显式拒绝 3xx 与 opaque redirects。该原因尚待修正上线后的真实请求确认。779 项隔离离线测试及桌面和移动 CSV 测试通过。PR #26 只部署隔离预览，未追加 Google 在线检查或 DataForSEO 请求。 [生产验证](https://github.com/sangshacx/SEO-Tool/actions/runs/49448047849) · [PR #26](https://github.com/sangshacx/SEO-Tool/pull/26) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49449273892)

2026-12-15（香港时间）按用户批准对 Great Ocean Waterproof 首页仅执行一次生产 Google URL Inspection。页面返回 `GOOGLE_REQUEST_FAILED`，随后仅缓存复查确认未生成记录，生产真实 CSV 验收仍未完成。现行错误把连接失败与多种 HTTP 响应合并，无法从该结果确认实际原因。草稿 PR #25 区分输入拒绝、授权拒绝、Google 服务错误、连接异常和超时，并保留现有权限和额度分类，不返回上游原文。隔离预览通过 778 项离线测试、桌面和移动尺寸离线 CSV 下载及 D1/KV 隔离校验。未追加线上 Google 请求、未触发 DataForSEO、未发布生产。 [PR #25](https://github.com/sangshacx/SEO-Tool/pull/25) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49446396658) · [预览](https://ea00bf22.seo-tool-dme.pages.dev/v2)

经用户批准，PR #24 已合并为 `main@167fae2`。提交仅修改 `scripts/test-technical-cache-download.py`。V3 浏览器 CI 验证桌面和移动尺寸的混合结果、全缺缓存下载，以及编辑 URL 或切换站点后清除旧结果并禁用导出。生产真实证据 CSV 仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

2026-12-15（香港时间）经用户同意继续，生产 Great Ocean Waterproof 使用 GSC 历史同步中心恢复 28 天窗口的国家×设备联合维度。2026-11-15 至 2026-12-12 从 78/112 分区、3/28 完整日期，分五批补 34 个缺失分区至 112/112、28/28。产品显示达 2500 行上限、缺失、待重试均为 0。工具站点日预算 0/90 → 34/90，全工具 34/120，本站剩 56，香港时间 12 月 16 日 08:00 重置。机会中心只读重算验证 ITA/MOBILE 和 USA/DESKTOP 均显示 28/28 天，潜在查询重合显示 0，仍标注搜索语言未知和 Google top-row 覆盖限制。未触发 DataForSEO。 [生产 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

草稿 PR #24 加入实际 Organic Intelligence 工作区的浏览器验收。桌面和移动尺寸均验证，报告生成后编辑待查 URL 或切换站点会立即清空旧结果及状态，并禁用 CSV 导出。两种操作均不发起新的技术诊断请求。该提交仅更新测试脚本，离线 V3 浏览器 CI 已通过。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49435330108)

草稿 PR #24 将全缺缓存场景加入现有 Chromium 下载回归。桌面 1440 × 900 和移动 390 × 844 均下载并解析混合结果及全缺缓存 CSV。全缺缓存文件的三行各自保留 URL 与 `NO_FRESH_CACHE`，诊断证据字段留空，网络隔离下 Google 请求为 0。V3 浏览器诊断 CI 与 6 项本地定向测试通过。生产真实命中和下载文件仍待有新鲜缓存后验收。 [PR #24](https://github.com/sangshacx/SEO-Tool/pull/24) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49433742859)

在生产 Site Explorer 使用「批量技术诊断 · 仅缓存」检查 Great Ocean Waterproof 的首页及 2 个既有机会示例 URL。报告显示有缓存证据 0 条、无新鲜缓存 3 条、读取不可用 0 条。导出按钮可用，点击后浏览器未返回下载文件，生产文件及真实缓存命中仍待核对。对与生产提交 `319592d` 相同的报表模块执行 6 项离线测试，并使用 Chromium 在 1440 × 900 与 390 × 844 验证混合结果及全缺缓存两种 CSV 实际文件。全缺缓存 CSV 有 3 行 `NO_FRESH_CACHE`，证据字段为空。测试未调用 Google，生产抽查未运行 GSC 同步或付费查询。

经用户批准，PR #23 合并为 `main@319592d`，Cloudflare Pages 确认其为正式站点当前部署。该提交通过 776 项全仓离线测试，生产与预览的 D1/KV 绑定隔离，匿名访问继续受 Cloudflare Access 保护。登录正式 Site Explorer 后，意大利语市场的 Top Pages 和 Position Changes 在 Standard · 500 均提示先查 Quick · 100。Quick · 100 在该市场也未命中，两页面均显示缺缓存且不重复推荐 Quick。验收仅操作已选市场与本地深度选项，未触发付费请求、GSC 同步或数据库迁移。 [PR #23](https://github.com/sangshacx/SEO-Tool/pull/23) · [生产核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49323619343) · [正式 Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

Top Pages 与 Position Changes 在 Standard · 500 或 Deep · 1000 缺缓存时先提示手动切换 Quick · 100。勾选付费确认仍是独立操作。Quick 缺缓存时不重复推荐同一档。PR #23 的确切提交 `0eb3d57` 通过 776 项离线测试。Chromium 以 1440 px 和 390 px 的离线响应验证了两报表、三档深度和每次手动加载的 `allow_live_request: false`。Cloudflare 核对了隔离 D1/KV 和未登录访问限制。托管预览登录后以美国英语市场验证。两报表在 Standard · 500 均显示先切换 Quick · 100 查缓存，随后在 Quick · 100 均命中并显示费用 $0。Top Pages 加载 8 条，快照为 `2026-12-09T08:38:00.978Z`。Position Changes 快照为 `2026-12-09T08:38:12.715Z`。未调用付费 DataForSEO、未运行 GSC 同步、未部署生产。 [草稿 PR #23](https://github.com/sangshacx/SEO-Tool/pull/23) · [隔离预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49307263097) · [预览](https://ab6a1e2c.seo-tool-dme.pages.dev/v2)

使用正式提交 d6fd4cc 的报表处理代码，在 GitHub Actions 只读访问隔离预览 KV，不连接实际 D1，不调用供应商。标准 500 条档下，美国英语与意大利语的 Top Pages 和 Position Changes 均未命中。快速 100 条档下，美国英语成功命中：Top Pages 8 条、Position Changes 22 条。对照真实行验证了排序、单页 CSV、筛选后 CSV、市场与缓存时间。筛选分别命中 1 和 3 条。两组均无需翻页，未获得真实第 2 页。意大利语快速档仍未命中。14 项定向离线测试通过。生产缓存状态未从这次预览工作推断。 [标准档 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49303391907) · [快速档 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/49303732133)

预览当前模块审计将关键词样本的排名与搜索量覆盖统计合并到一次 JSON 遍历。零值、空数组、坏 JSON 和模块不可用仍有不同含义。SQLite 查询计划仅有一次 JSON 虚表扫描，7 项定向测试通过。两市场各 500 条本地测试数据、120 次交替测量的中位执行耗时约 1.45→1.02 ms，空样本约 10.9→12.8 μs。新查询在大样本的 SQLite 指令数增加，但减少了 JSON 遍历和本机测得耗时。不作为 D1 计费或生产性能结论。未改动生产、执行迁移或运行线上详细对账。

审计脚本的预览历史证据改为按站点、国家和语言使用现有索引，各取最近 30 条快照，再解析 JSON。日志分别报告实际样本条数、样本中有机模块可用数及样本内最近可用时间。缺失或坏 JSON 不产生有效证据。SQLite 两市场 2 万条测试快照，旧查询约 168 万虚拟机指令，新查询约 9 千，最新日期一致。此数字仅为本地 SQLite 对照，不代表 D1 计费。6 项定向测试通过，未运行详细线上对账，未修改生产，也没有迁移。

Cloudflare 预检的自动触发限于相关配置、后端或审计脚本修改。自动运行仅核对 Cloudflare 项目配置与隔离绑定。涉及预览 D1/KV 数据样本的详细对账改为审计分支手动运行并显式开启 inspect_preview_data，默认关闭。文档提交不会触发此预检。离线验证了 YAML、路径筛选和四种触发组合，未调用 Cloudflare、GSC 或 DataForSEO。未改动生产分支、套餐或额度。

通过 GitHub Actions 独立访问三家公开来源，与此前生产域名情报对照 great-ocean-waterproof.com。Verisign RDAP 的注册与到期时间、Google Public DNS 的 A 查询状态和记录数、Wayback 的可用性与快照时间均匹配。此轮是单域名抽查，DNS 对账范围为 A。对正式 d6fd4cc 的域名情报及技术缓存定向测试 13/13 通过。本轮未运行付费请求或 GSC 同步。生产技术诊断 CSV 实际文件和缓存命中仍待核对。 [对账与测试](https://github.com/sangshacx/SEO-Tool/actions/runs/49278759852)

生产补验。域名情报接口实际查询 great-ocean-waterproof.com，于香港时间 19:35 返回 Verisign RDAP 注册及到期事件、Google Public DNS 各类型响应和 2026-07-20 的 Wayback 快照。直接访问上游接口受当前网络限制，未完成独立对账。生产技术诊断只读检查两个站内 URL，均无新鲜缓存，逐行显示 24 小时解释，索引和抓取字段留空，导出按钮可用。内置浏览器下载等待超时，未取得文件。没有运行实时 Google 检查、GSC 同步或 DataForSEO。 [域名情报](https://seo-tool-dme.pages.dev/domain-intelligence.html) · [Site Explorer](https://seo-tool-dme.pages.dev/v2#website)

经用户批准，PR #18、#20、#19、#21、#22 依次合并为 main@d6fd4cc。该提交的 14 个变更文件与候选 f8cbd589 逐文件一致，无迁移。Cloudflare 确认正式站点已上线该提交，生产与预览 D1/KV 绑定分离，匿名访问生产工作台、站点接口及域名情报页受保护。全量离线测试 775/775。登录生产验收已选中 Great Ocean Waterproof，意大利语内容计划显示市场 2380/it、简报模板及空计划禁用 CSV 按钮。机会中心只读重算显示缺证据，费用 $0。生产技术诊断入口操作浏览器超时，未核对本次的真实技术 CSV 文件，域名情报未发起真实查询。未执行 GSC 同步、付费 DataForSEO 或生产数据库迁移。 [生产核验](https://github.com/sangshacx/SEO-Tool/actions/runs/49274154725) · [正式环境](https://seo-tool-dme.pages.dev/v2#keywords)

候选 f8cbd589 在登录后的托管预览复测通过：Great Ocean Waterproof 的美国英语内容计划可打开，简报模板可见，空计划导出禁用。侧栏点击在本次自动化未完成导航，经直接进入关键词页面完成页面与页签验收。GitHub 逐文件核对 PR #18–#22 的最终内容与候选一致，14 个文件，无迁移；生产 main 保持 d7e20d1。#20 仍以 #18 为基础。候选 CI 775 项通过，发布待明确授权。 [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#keywords) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595)

2026-12-14 用户完成 Cloudflare Access 登录后，同一隔离候选 f8cbd589 的网站管理正常读取并选中 Great Ocean Waterproof，站点选择器可用，未显示 D1 额度或同步失败告警。针对 D1 额度重置的恢复验收已完成。候选 CI 775 项离线测试通过。草稿 PR #18、#19、#20、#21、#22 尚未合并，#20 依赖 #18，其余可独立评审。生产合并和部署待明确批准。没有写入生产数据库、触发 GSC 同步或调用 DataForSEO。 [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595) · [PR #22](https://github.com/sangshacx/SEO-Tool/pull/22)

预览只读诊断定位到 D1 免费层每日行读取额度已耗尽，独立于 GSC 同步额度。PR #22 识别 Cloudflare 的明确错误并返回 503 与稳定错误码，工作台提示 UTC 00:00（香港时间 08:00）重置后再试。耗尽情况下，合并候选 f8cbd58 的登录预览已显示提示，站点选择器禁用。775 项离线测试通过，包括同一响应下无重试或写入的回归。耗尽后的恢复验收仍需在额度重置后检查。未改变套餐或额度，未发起 GSC 同步或 DataForSEO 请求，未发布生产。 [PR #22](https://github.com/sangshacx/SEO-Tool/pull/22) · [候选预览](https://81736945.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48985774595)

候选预览精确部署的 Cloudflare Functions 实时日志捕获 4 次站点列表 GET：3 次工作台请求由站点接口捕获为 SITE_PROFILE_OPERATION_FAILED（HTTP 500），1 次直接请求为 HTTP 200。隔离诊断预览将工作台返回的错误归入 PREVIEW_SITE_LIMIT（底层错误包含限制、额度超出或拒绝类关键词），尚未识别具体限制。站点读取路径不会调用 GSC 或 DataForSEO，也未写生产数据库。诊断分支 d74e670 通过 773 项离线测试，保留独立部署。候选版暂缓发布。另有既有 Cloudflare 只读预检在预览 D1 查询时返回 400，尚未证明与此故障同源。 [运行日志](https://github.com/sangshacx/SEO-Tool/actions/runs/48984341958) · [诊断 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48984746861)

生产意大利语与预览美国英语的 Top Pages 和 Position Changes 都无兼容缓存，14 项离线定向测试通过。真实行的排序、分页和导出对账待缓存。PR #20 依赖 #18，PR #19、#21、#22 可独立评审。五项改动的候选提交 a9e99ca 通过 773 项离线测试暨两种尺寸的技术 CSV 浏览器下载回归，无数据库迁移。#22 增加首次站点列表连接异常重试和错误提示。只读诊断页返回 HTTP 200 与一个站点，候选工作台的请求仍返回 HTTP 500，站点选择器禁用。CI 授权浏览器探针缺少 Access 服务凭据。仍待核对预览运行日志以及登录后站点读取。未执行付费查询、GSC 同步或生产发布。 [草稿 PR #22](https://github.com/sangshacx/SEO-Tool/pull/22) · [候选预览](https://f477bf1e.seo-tool-dme.pages.dev/v2#sites) · [CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48968391359)

域名情报展示每条结果的 UTC 查询时间，说明 Google Public DNS 与 Cloudflare DNS 的回退路径。CSV 保留负的到期剩余天数为数字，新增 Wayback 来源和快照状态，缺失或无效时间留空。桌面 1440×900 与移动 390×844 的离线 Chromium 用模拟响应验证页面、实际下载并读回 CSV。登录隔离预览核对页面、DNS 说明与空结果时导出禁用。精确提交 768 项离线测试通过，CI 核实预览绑定隔离。未对真实域名发起 RDAP、DNS 或 Wayback 查询，未执行 GSC 同步或 DataForSEO 请求，未部署生产。 [草稿 PR #21](https://github.com/sangshacx/SEO-Tool/pull/21) · [隔离预览](https://996f50ce.seo-tool-dme.pages.dev/domain-intelligence.html) · [验收 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48943598478)

内容计划按当前简报模板显示逐行生成状态、操作和简报数。单独导出的 Markdown 补充网站、国家代码和市场语言，并验证当前市场。以隔离 fixture 在 1440×900 和 390×844 实际切换模板，下载并读回 Markdown。登录托管隔离预览确认模板入口和空计划导出状态，含关键词的交互以离线浏览器测试完成。精确提交 769 项离线测试通过，CI 确认 D1/KV 隔离和匿名访问保护。PR #20 基于 PR #18 的分支。未调用 DataForSEO、未同步 GSC、未部署生产。 [草稿 PR #20](https://github.com/sangshacx/SEO-Tool/pull/20) · [隔离预览](https://787dabad.seo-tool-dme.pages.dev/v2#keywords) · [验收 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48942012124)

批量技术诊断现在在每个 URL 的结果行解释缓存缺失和读取失败原因。登录隔离预览后，用两个真实站内 URL 确认均显示 24 小时内无可用检查缓存，未知索引和抓取字段留空。GSC 属性未匹配提示及 CSV 下载通过 1440×900 和 390×844 的隔离 Chromium 回归。PR 精确提交 766 项离线测试全通过。未执行 GSC 同步、Google 实时检查或 DataForSEO 请求。生产 CSV 实际文件与正向缓存仍待核对。 [草稿 PR #19](https://github.com/sangshacx/SEO-Tool/pull/19) · [隔离预览](https://48b24e80.seo-tool-dme.pages.dev/v2#website) · [浏览器 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48939297026) · [预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48939347852)

生产页面实查的两个 URL 均无新鲜缓存，索引与抓取字段留空。点击导出后，内置浏览器未返回可核对的生产文件。新增隔离 Chromium 下载回归，在 1440×900 和 390×844 分别从真实组件下载测试 CSV，核对 UTF-8 BOM、文件名、已缓存证据来源及时间、缺失或不可用时的空字段。三种结果由本地 fixture 提供。767 项离线测试通过，未执行 GSC 同步或 DataForSEO 请求。生产的正向缓存命中和实际文件仍待核对。

内容计划（Content Plan）没有关键词时，导出按钮现为禁用。有关键词时恢复可用，切换到空市场时再次禁用。登录隔离预览后，在默认视口和 390×844 移动视口确认美国英语空计划的按钮状态。市场隔离和非空恢复由离线回归覆盖。767 项离线测试全部通过，CI 确认预览 D1/KV 隔离及匿名访问保护。技术诊断 CSV 的浏览器下载仍待验收。本轮未执行 GSC 同步或 DataForSEO 请求。 [草稿 PR #18](https://github.com/sangshacx/SEO-Tool/pull/18) · [预览 CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48933934985) · [隔离预览](https://9626bc80.seo-tool-dme.pages.dev/v2#keywords)

本轮跳过生产 GSC 同步。生产意大利语和隔离预览美国英语的默认 Keyword Gap 查询，以及两环境本站 Rank 降序、25 条/页的引用域第一页查询，均显示缺缓存且费用 $0。13 项离线回归通过；真实记录筛选、分页和 CSV 对账仍待缓存。生产技术 SEO 批量读取 2 个本站 URL 均显示无新鲜缓存，索引和抓取字段留空，导出按钮可用，下载结果因浏览器连接中断待核验。技术证据与缓存报告 7 项测试通过。没有触发付费供应商请求或 Google 实时查询。

生产 2026-11-12 至 2026-12-09 的联合维度同步仅补 12-07、12-08 两个 query/page/country/device 分区。完整日期 1/28 → 3/28，87/112 个基础加联合分区，无截断或待重试，缺 25 个联合分区。站点 UTC 当日 90/90，香港时间 12 月 13 日 08:00 重置。全站 GSC 覆盖仍为 28/28。机会中心重算确认 USA/DESKTOP 显示 3/28 天并继续抑制证据不足的分组建议。本次 DataForSEO 费用 $0。

生产全站 GSC 显示到 2026-12-09 的当前窗口 28/28 天。意大利移动端（ITA/MOBILE）、美国桌面端（USA/DESKTOP）诊断均显示联合维度 1/28 天，并保留搜索语言未知、排名样本限制与完整覆盖门槛。生产 Italy / Italian 的当前市场 DataForSEO 缺 Organic Keywords 和 Top Pages 缓存，亦无合格国家级 GSC 证据。切回全站 GSC 以 $0 重算成功，未将全站信号用作市场加分。本轮只读缓存，GSC 国家设备及机会中心定向回归 36/36。

[PR #17](https://github.com/sangshacx/SEO-Tool/pull/17) 经批准合并发布为 `main@d7e20d1`。历史同步写入后，当前 GSC 报告自动重新读取 D1。正式提交与 766 项测试通过的候选文件完全一致。[生产核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48928284750)确认正式版本已上线、D1/KV 隔离和 Cloudflare Access 保护有效。自动刷新交互已在预览通过，生产本轮未运行额外回填或付费请求。

[草稿 PR #17](https://github.com/sangshacx/SEO-Tool/pull/17) 修复历史同步完成后当前 GSC 查询或页面报告仍显示旧数据的问题。预览回归 766/766，未触发 DataForSEO 付费请求。

[隔离预览](https://da27f95d.seo-tool-dme.pages.dev/v2#website) 使用已连接站点完成 7 个基础分区。未切换 Queries 页签，报告自动从 9/28 更新为 12/28、最新日期从 12-08 更新为 12-09。历史计划的 11/28 表示三种基础维度均完成的日期。默认桌面视口 1265×720 无浏览器错误，390 像素预设下可读且页面无横向溢出。[CI](https://github.com/sangshacx/SEO-Tool/actions/runs/48927032331)确认预览与生产隔离。生产发布待批准。

生产 GSC 已完成 2026-10-15 至 2026-12-09 的 56 天历史回填。四批各 21 个基础分区，累计 168/168、56/56 天，缺失、待重试和行数截断均为 0。当天单站用量 84/90，剩余 6。本次仅用标准 GSC 基础维度，DataForSEO 费用 $0。

在生产 GSC Performance 的 Pages 和 Queries 分别确认近期 28/28 天、前一比较期 28/28 天，页面显示完整比较窗口可用。历史同步完成时进度已更新，当前打开的明细视图需切换页签才重新读 D1。历史计划、GSC 数据接口和界面回归 10/10。

[PR #16](https://github.com/sangshacx/SEO-Tool/pull/16) 先进入 [PR #15](https://github.com/sangshacx/SEO-Tool/pull/15)，合并至 `main@3992c25`。文件与 765 项测试通过的预览版本一致。[生产只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48839340376)确认正式提交已生效、D1/KV 环境隔离及 Cloudflare Access 保护。生产 GSC 查询预算显示单站 90、全工具 120。

生产窗口 2026-11-11 至 2026-12-08 补齐至 28/28 天、84/84 个基础分区，无缺失、待重试或行数截断。两批分别完成 21 和 3 个分区。生产同日消耗 84/90，剩余 6。机会中心全站 GSC 缓存复算为 25 个候选，前 5 个展示，首项 Review overlap 来自 GSC Query+Page，复算和本次 GSC 同步均未触发付费 DataForSEO。

比较期覆盖与真实 Google OAuth 回跳仍待后续验收，现有生产授权保持可用。回滚代码可参考前一正式提交 `a1c866f`。

在已登录的 [90 次额度预览](https://068ac4a3.seo-tool-dme.pages.dev/v2#website)核对真实站点的 90/120 上限，实测七日回填同步 2 个日期并跳过 5 个，预览覆盖由 7/28 增至 9/28，机会中心同步显示 9/28。美国英语建议使用 14 行缓存输入，费用 $0。真实 Google OAuth 回跳仍待发布后验收，生产同步仍受原日额度约束。

生产 GSC 的 2026-11-11 至 2026-12-08 窗口已从 8/28 补至 20/28 天，60/84 个基础分区，未显示截断。站点当天额度达 60/60，下一次重置为香港时间 2026-12-12 08:00；固定窗口还缺 8 天。全站 GSC 的 $0 缓存复算评估 200 个页面，产生 25 个有效候选（展示 5 个），首项 Improve CTR 的证据为全站 GSC 页面汇总，搜索语言、市场及业务相关性仍有局限。

七日回填和授权跳转已在[草稿 PR #15](https://github.com/sangshacx/SEO-Tool/pull/15)修复。全仓离线回归 765/765，同一修复提交 `8e391dd` 已通过 [GitHub Actions](https://github.com/sangshacx/SEO-Tool/actions/runs/48785953147) 并部署至[隔离预览](https://a683e59a.seo-tool-dme.pages.dev/v2#settings)。CI 核对预览和生产的 D1、KV 绑定分别隔离，匿名页面和站点 API 均受 Cloudflare Access 保护。托管预览需有效的 Access 登录会话，真实 Google 授权回调仍待验收。 生产上线待批准。

首轮生产验收确认 GSC 只读授权、域名属性映射、8/28 天覆盖和全站机会建议来源。

生产 V3 已部署为 `main@c866ff1`，由 [PR #13](https://github.com/sangshacx/SEO-Tool/pull/13) 合并。D1 迁移账本 31/31，匿名访问页面及站点 API 均被 Cloudflare Access 拦截。已登录生产入口和 Opportunity Center 可打开。首个生产站点已登记。美国英语和意大利语均缺少可用 DataForSEO 缓存及 GSC D1 数据，缓存重算均为 $0，真实建议待验收。[生产发布后只读核查](https://github.com/sangshacx/SEO-Tool/actions/runs/48726515148)。

2026-12-11 已在登录后的 V3 托管预览核对美国英语、意大利语和全站 GSC 的建议来源。意大利语首项建议通过约 410 CSS 像素宽度的托管预览检查。Site Explorer 页签换行已通过 390 和 768 像素的整页溢出回归。真实数据预检的两市场、两种推荐范围均为 $0。

更新日期：2026-12-11（Asia/Hong_Kong）

审计分支：`codex/v3-audit-handover`  
审计基线：`audit/opportunities-v05` / `d07618c9479e42d2ec853cd6ed719e9358cf6b5d`

## 当前结论

- PR #11 已合并到 `seo-pro-v3`。合并后预检区分总览历史快照与当前 D1 模块样本覆盖。

- Keyword Gap 可按当前页或全部已加载匹配项导出，CSV 保留排序、筛选、市场和样本行数。

- GSC 设置支持手动读取已映射属性的站点地图列表。页面显示提交、读取、错误和警告，采用本地分页。

- 总览明确标出快照写入时间，刷新弹窗按实际结果报告缓存回读、读取失败或范围切换。

- 托管预览只读预检可对照分支部署提交及两组 D1 快照样本覆盖。浏览器端真实数据验收仍须获准访问相应预览。

- GSC Performance 支持导出当前已加载的查询、页面、潜在重合候选和单页查询。CSV 含窗口、D1 来源和覆盖限制；延迟响应无法更新旧范围。

- AI 可见度已加入手工 GEO CSV 分析。观察按平台、市场及语言查看，独立显示提及率与引用率的可用样本数，并可下载证据。

- Content Plan 的 Content Brief 支持四种新模板。简报保留按站点和市场隔离的版本，并导出带草稿语言和核验状态的 Markdown。

- Content Plan 已接入 PR #2 的本地 XLSX 关键词导入，支持按序号选择工作表，并保留站点、市场和语言隔离。

- Opportunity Center 的三处建议视图支持展开评分依据。预览 KV 两组真实关键词缓存及 D1 证据均已用于只读建议复算。

- Top Pages 和 Position Changes 已支持样本全量排序、分页及范围明确的 CSV 导出。页面区分供应商匹配数、加载样本和筛选匹配数。

- Organic Keywords、Organic Competitors、Top Pages 和 Provider History 已统一累计排名口径。旧缓存继续复用，缺失排名区间显示未知。历史曲线在缺失观测处断线，关键词 CSV 保留空字段。

- Dashboard 与竞品快照已统一 Ranked Keywords 数据口径。未知的累计排名保持空值，旧缓存可继续读取。竞品界面显示缓存时间和排名样本上限。
- 旧版 DataForSEO 通用代理要求逐批明确确认，旧版界面读取供应商返回的任务数和费用。固定凭据检查与模型列表属于供应商明确标为免费的路由。

- Keyword Overview、Keyword Ideas、SERP Reality 和竞品快照已加入单次付费确认。查询先读缓存，确认后只重试该市场和参数。开发分支的旧 Keyword Ideas 验证已改为隔离测试。
- 开发分支已让 `DATAFORSEO_ENABLED=false` 在 API 实时出口生效。显式确认后的请求仍会被阻断，已缓存的 Keyword Gap 和 Dashboard 报告可继续读取。Cloudflare 生产部署和生产验证待项目所有者批准。
- 独立验收的 Wrangler 作业使用临时 KV/D1，通过 Pages Functions 实际 HTTP 路由验证停用和缓存命中。托管预览须核对成功部署的分支、提交及变量配置，结果以只读就绪检查为准。

V3 不是空项目。当前基线相对 `seo-pro-v3` 多 43 个提交，包含 Cloudflare Pages Functions、D1/KV 存储、DataForSEO 与 GSC 集成、V2 单页前端及 31 个迁移。接管时的 Linux CI 基线为 692/692，该记录已复核，当前阶段断网回归为 760/760；本次接管在 Windows 暴露出 5 个跨平台测试问题并已修复，另增加 2 个 CI 契约测试。

PR #11 经项目所有者批准合并到 `seo-pro-v3`。生产 `main`、生产数据库和生产部署未改动，未触发付费 API。

## 架构盘点

- 前端：`public/v2.html` 与分模块 JavaScript/CSS；域名情报另有 `public/domain-intelligence.html`。
- API：Cloudflare Pages Functions，`functions/api/v2/` 下 68 个端点文件；主要域包括 organic、keywords、backlinks、competitors、content、GSC、AI、dashboard。
- 业务层：`src/v2/`，以 intelligence、storage、providers、GSC、dashboard、scoring、contracts 和 markets 分层。
- 存储：D1 持久化 + KV 缓存；仓库含 31 个顺序迁移（`0001`–`0031`）。
- 外部来源：DataForSEO、Google Search Console；实时 DataForSEO 路径有显式确认与费用元数据，默认可走缓存/预览。
- CI/CD：19 个 GitHub Actions 工作流，覆盖回归、迁移、预览、浏览器证据和 Cloudflare 只读预检。
- MCP/API：V3 保留 Cloudflare Functions 业务 API，并增加本机 MCP stdio 入口，提供内容简报和关键词聚类。远程 MCP、OAuth 和共享数据集成仍待验证。

## 数据真实性边界

| 类型 | 识别方式 | 当前用途 |
|---|---|---|
| D1 | API 元数据 `source: d1` | 持久快照、配置与历史 |
| KV 缓存 | `source: kv_cache` | 零费用快速读取与预览 |
| 实时 | `source: live` 且显式 `allow_live_request` | 需批准的 DataForSEO 刷新 |
| GSC | OAuth 连接、属性、同步端点 | 第一方搜索表现数据 |
| fixture/mock | tests 内构造数据、网络预载拦截 | 仅用于测试，不得进入真实报告 |
| 推导结果 | intelligence/scoring 模块 | 必须保留输入来源、范围和限制 |

## 功能模块审计状态

“已实现”表示存在前端/API/测试资产，不等于已完成生产验收。

| 模块 | 代码状态 | 本阶段证据与缺口 |
|---|---|---|
| SEO Overview | 已实现 | 桌面预览已加载 D1/KV 快照并显示来源、市场、语言和时间；趋势仅一个快照时明确不可用 |
| Organic Keywords | 已实现 | 缓存键与迟到响应已修复。当前页和全部已加载匹配项 CSV 通过隔离浏览器下载验证。隔离预览 KV 已核实美国英语 13 条、意大利语 9 条。CSV 导出程序可就这些实际样本执行只读对账，托管浏览器验收单列。 |
| Keyword Research | 已实现 | ideas/overview/SERP weakness/competitors 端点存在；付费实时路径未触发 |
| Keyword Mapping | 已实现 | 已区分 SERP 观察和缓存写入时间，提供复核原因，隔离浏览器已验证。真实页面映射与冲突仍需人工核验。 |
| Topical Map | 部分实现 | 词汇候选与已核验页面分开。旧版计划的未知意图和 CSV 已经三种视口下载验证；真实 URL 映射仍需 SERP 或人工证据。 |
| Top Pages | 已实现 | 查询范围切换与旧响应清理通过隔离浏览器验证；需大数据分页排序与真实数据对账 |
| Position Changes | 已实现 | 查询范围切换会同时清理旧表格、计数与时间窗口；真实历史窗口仍需对账 |
| Backlinks | 已实现 | 桌面预览缓存分析为 0 美元。Backlink Gap 跨页保留筛选及排序、仅导出可见行，已在三种视口用隔离数据验证。真实预览移动端验收仍受 Access 核验限制。 |
| Referring Domains | 已实现 | 翻页保留筛选，缺页只重试原页，当前页 CSV 带数据范围和来源。待真实缓存对账。 |
| Competitor Analysis | 已实现 | Organic Competitors 已验证切换市场时清理旧结果；其它竞品模块及多市场真实数据仍需对账 |
| Keyword Gap | 已实现 | 缓存优先，实时请求需要单次确认。已标注提供商范围和最大样本数。真实数据分页对账待完成。 |
| Opportunities | 已实现、持续优化 | 两市场使用独立的关键词缓存，全站 GSC 的行动队列跨市场一致。美国英语、意大利语和全站 GSC 已通过托管预览登录后验证。 |
| Google Search Console | 已实现 | OAuth、属性、映射、同步、intelligence 端点存在；不能在无用户授权下做生产连接验证 |
| Technical SEO Audit | 部分实现 | 单页诊断可读缓存或显式查询。批量报告可比对 10 个 URL 的既有 Google 索引记录并导出。实时 HTTP 及站点爬取仍待建设。 |
| Content Strategy | 已实现基础能力 | clusters/brief/page mapping 存在，并包含证据检查清单；需真实站点人工复核 |
| GEO Analysis | 部分实现 | GSC 对比要求两个完整窗口，稀疏观测保持中性；三个视口已验证。DataForSEO 与 Prompt Tracker 仍待分别核验。 |
| Domain Intelligence | 已实现公共来源查询 | 独立分支的 API、页面、回归和工作流已等价存在，V2 导航可达。修复 DNS 结果状态及 CSV；实际 TLS 检查仍未实现。 |
| MCP / API Integration | 已实现 V3 HTTP 业务 API 与本机 stdio MCP | 本机仅支持内容简报和关键词聚类。旧 V2 PR #6 的远程 MCP、REST 和 OAuth scope 仍须按 V3 用户、站点和费用边界评审。 |

## Git 与 PR 关系

- 八个开放 PR 的 Base、Head、CI、文件级覆盖与采纳顺序见 [开放 PR 对账](docs/open-pr-adoption-audit.md)。#1–#6 为并行于 V3 的旧 V2 接力分支。#10 的 43 个提交已全部进入当前分支。

- `audit/opportunities-v05`：`d07618c`，相对 `seo-pro-v3` 前进 43 个提交。
- `main`：相对当前开发谱系有 1 个独有提交；当前基线相对共同祖先有 792 个提交，不能直接覆盖或快进假定兼容。
- PR #10 的 43 个基线提交已随 PR #11 合入 `seo-pro-v3`，GitHub 自动将 #10 标记为已合并。
- PR #9：draft，`fix/v3-release-verification -> seo-pro-v3`，与 PR #10 为兄弟分支，不是其依赖。PR #9 的部分工作流改动会弱化当前迁移校验，不能整体 cherry-pick。
- `feature/domain-intelligence` 与 `fix/v3-browser-modules` 的独有提交已做文件级审查，现有分支已保留对应功能，不需要重复合并。旧 release-verification 只作参考。生产预检的历史写入工作流仍保留在原分支，详情见交接记录。

## CI 与浏览器证据

- 当前基线 full-regression job `148297555955`：Linux/Node 22，692 tests、692 pass、0 fail。
- full-acceptance 的失败来自固定旧 SHA `994505c` 的 baseline-comparison：627 tests、621 pass、6 fail；它不是当前 head 回归失败。本分支已把旧基线改为 advisory，当前回归仍保持阻断。
- 历史 browser-evidence job `148297555456` 的页码断言已修复。最新隔离 GitHub browser evidence 通过并上传三个视口的截图。当前代码 Linux Node 回归 695/695 通过。运行链接见 `HANDOVER.md`。
- 当前独立分支的实时 Cloudflare 预检已确认 `main` 和生产/预览 D1、KV 隔离。现有预览的 31 项迁移账本完整。Access 就绪检查受阻，详情见 `HANDOVER.md`，含对应运行记录。
- 实际桌面浏览器已验证开发预览可加载 Overview 和 Backlinks；缓存分析显示 1 命中、1 缺失、健康度 65、实际费用 0 美元。移动端完整流程尚未完成，不应宣称通过。

## 当前限制

- 本机没有可用的 `python`/`py`，无法在当前工作树重跑 Python 测试。
- 尚未连接真实 GSC 账户，也未触发 DataForSEO 实时请求。
- 项目所有者已确认用获准账号打开现有 Cloudflare 预览并看见 SEO Overview。通配策略全域覆盖、移动端真实数据全流程仍待核验。
- README 主要描述 V2/旧阶段，后续应在不丢失历史的前提下更新入口说明。
