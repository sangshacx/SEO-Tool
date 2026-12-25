# SEO-Tool V3 项目状态

## 2026-12-25 Sunny MCP 1.1 发布验收

- PR #32 已获用户明确生产发布授权。候选 `d2ddf56`：GitHub Actions 51715217292 全仓隔离测试 809/809、全部 JS 语法检查及本地 Pages Functions 验收通过；51715217288 预览 D1/KV 隔离检查通过；51715217393 对应 Cloudflare 预览提交成功部署、匿名 MCP 请求 403、预览 MCP OAuth 未配置且付费 API 开关关闭。新增 MCP 的授权工具列表、报价、供应商模拟结果及月度预算测试均通过。
- 前一轮两项原有可移植性测试失败：`public/v2.html` 的全球工具链接硬编码生产域名；将其改为同站 `/worldwide`（生产目标不变），全仓复测通过。通用旧预览就绪检查仍提示非本次 MCP 所需的 GSC 0032 迁移及通用 Access 服务令牌未配置；本次没有应用迁移或修改 Access 设置，MCP 专项预检独立通过。
- 生产账本只读汇总：2026-12（Asia/Shanghai）计费与预留合计 USD 3.75132，未结算预留 0，46 条记账记录；剩余额度 USD 6.24868。保留原 D1 表，验收花费 DataForSEO USD 0。本次发布前再次验证当前提交；正式部署回读与 ChatGPT 新旧工具零费用测试仍需完成。

## 私人 ChatGPT MCP Labs 扩展（2026-12-25）

- 针对当前生产代码基线 `main@92d081f`（早期 `seo-pro-v3` 尚无远程 MCP），只在独立开发分支扩展 `/mcp` 服务器为 1.1.0。保留 `seo_keywords`、OAuth、原缓存键和原 D1 账本；新增竞品自然排名关键词、分类相关关键词、长尾关键词和搜索意图四种工具。
- 缓存优先；免费报价，显式授权才实时请求。所有远程工具共享上海自然月 10 美元上限和每任务 0.10 美元原子预留。按已知官方价格结算，未知费用保留预留，异常超额锁定本月。结果限制 200 条、意图单批最多 100 词，禁止高级付费参数。独立意图端点不接收国家/语种；市场指标不可冒充全球指标。
- 当前修改的 Node 24 隔离测试 13/13，通过 JS 语法检查及 `git diff --check`。未执行全仓测试（工作区仅获得相关源码），未验证托管预览绑定、远程 OAuth 工具刷新或真实付费返回，未执行生产迁移、合并或发布。DataForSEO 支出 $0；仪表盘、stdio MCP、WordPress 未改动。


## Site Explorer 全球范围开发（2026-12-20，Asia/Hong_Kong）

- 基于生产提交 `8261934` 独立开发。总览此前已支持全球。本次把默认全球范围扩展到 Site Explorer 的自然关键词、热门页面和排名变化，并保留原站点的单一市场选择。竞品和历史趋势继续限定市场。
- 全球指供应商收录范围，单次结果仍受所选深度限制。没有全球缓存时询问授权，不使用某一国家的缓存填补。关键词、排名变化按行展示市场，CSV 保留全球范围和行级地区及语种。热门页面保留全球汇总范围。
- 本地集成目录 792 项断网测试通过，含两项额外审计测试。桌面、平板和手机 Chromium 测试通过。等待远程精确提交的 CI 和预览验证。未合并、未上线、未调用付费接口。

## 全球总览开发（2026-12-15，Asia/Hong_Kong）

- 直接打开 Site Explorer 等工作区时，隐藏的总览不再发出请求。打开总览后按当前站点和范围加载，避免其他工具启动时占用总览的查询资源。

- 总览默认进入「全球 · 所有语种」。自然排名用 DataForSEO 全地区和全语种覆盖，全球快照与所选市场分开。Site Explorer、关键词差距及市场建议可继续使用站点保存的国家和语种。
- 本地全仓断网测试 785 项通过。Chromium 1440×900 和 390×844 验证了范围切换、缺少全球缓存、刷新审核及保留原研究市场。托管预览和上线仍待核验；此次开发未调用付费 API。

2026-12-11 已在登录后的 V3 托管预览核对美国英语、意大利语和全站 GSC 的建议来源。意大利语首项建议通过约 410 CSS 像素宽度的托管预览检查。Site Explorer 页签换行已通过 390 和 768 像素的整页溢出回归。真实数据预检的两市场、两种推荐范围均为 $0。

更新日期：2026-12-10（Asia/Hong_Kong）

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

