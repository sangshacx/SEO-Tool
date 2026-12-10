# 开放 PR 对账与采纳边界

审计日期为 2026-12-10（香港时间）。代码基线为开发分支提交 [8a97bcc](https://github.com/sangshacx/SEO-Tool/commit/8a97bcc517974480e10ca2c19d3ec8c46041230a)。

GitHub 元数据确认八个 PR 仍开放，其中 #9、#10 为草稿。分支名和 SHA 来自 GitHub，文件覆盖以各 PR 的 `base...head` 对比开发分支同路径 Git blob。相同文件已纳入当前分支，同路径差异需结合模块口径判读，缺少同一路径也可能存在现有等价功能。

## 分支和 CI

| PR | Base / Head | PR 提交 / 文件 | 当前分支同路径状态 | 原 PR 的 CI |
|---|---|---:|---|---|
| [#1 安全基础](https://github.com/sangshacx/SEO-Tool/pull/1) | `main@f397e76` / `feature/seo-pro-v2@8463031` | 4 / 37 | 32 缺少同路径，5 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/47791116102) |
| [#2 关键词工作台](https://github.com/sangshacx/SEO-Tool/pull/2) | `feature/seo-pro-v2@8463031` / `feature/seo-pro-v2-keywords@da82977` | 1 / 19 | 18 缺少同路径，1 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/47796215370) |
| [#3 Search Console](https://github.com/sangshacx/SEO-Tool/pull/3) | `feature/seo-pro-v2-keywords@da82977` / `feature/seo-pro-v2-gsc@8355c8b` | 1 / 18 | 17 缺少同路径，1 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/47960605910) |
| [#4 内容策略](https://github.com/sangshacx/SEO-Tool/pull/4) | `feature/seo-pro-v2-gsc@8355c8b` / `feature/seo-pro-v2-content@315634c` | 1 / 10 | 9 缺少同路径，1 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/47962772892) |
| [#5 GEO](https://github.com/sangshacx/SEO-Tool/pull/5) | `feature/seo-pro-v2-content@315634c` / `feature/seo-pro-v2-geo@746dd81` | 1 / 11 | 10 缺少同路径，1 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/47965759033) |
| [#6 MCP 与版本化 API](https://github.com/sangshacx/SEO-Tool/pull/6) | `feature/seo-pro-v2-geo@746dd81` / `feature/seo-pro-v2-mcp@db75dbb` | 17 / 40 | 38 缺少同路径，2 有差异 | [Foundation checks 通过](https://github.com/sangshacx/SEO-Tool/actions/runs/48017434739) |
| [#9 V3 发布验证](https://github.com/sangshacx/SEO-Tool/pull/9) | `seo-pro-v3@994505c` / `fix/v3-release-verification@6a9ed3c` | 3 / 8 | 8 有差异 | 该 head 未查到 push 或 pull_request Actions 记录 |
| [#10 Opportunities](https://github.com/sangshacx/SEO-Tool/pull/10) | `seo-pro-v3@994505c` / `audit/opportunities-v05@d07618c` | 43 / 151 | 129 完全相同，22 已有后续变更 | [集成回归通过](https://github.com/sangshacx/SEO-Tool/actions/runs/48302329016)，原 head [浏览器](https://github.com/sangshacx/SEO-Tool/actions/runs/48302313421) 和 [全量验收](https://github.com/sangshacx/SEO-Tool/actions/runs/48302313246) 曾失败 |

PR #1–#6 依次叠加，与当前开发分支的共同祖先为 `68f39da`。#6 除 MCP 外还累计包含关键词覆盖检查、GSC 导出、内容交接和手工 GEO 样本。它的本地验证适用于旧分支的架构。#9 与 #10 都指向 `seo-pro-v3`，是并行分支。#10 的 `d07618c` 是当前开发分支祖先。当前基线的 [独立验收](https://github.com/sangshacx/SEO-Tool/actions/runs/48497018972)、[浏览器](https://github.com/sangshacx/SEO-Tool/actions/runs/48497019073) 和 [Cloudflare 只读预检](https://github.com/sangshacx/SEO-Tool/actions/runs/48497019115) 已通过。

## 采纳清单

| PR | 当前已有能力 | 独立采纳目标和依赖 |
|---|---|---|
| #1 | 环境停用开关、单次付费确认、D1 记账和 Dashboard 刷新协调 | 对比 `src/server/ledger.js` 和 `policy.js` 的预算预留、结算和并发去重，再以当前 `api_usage` 和现有租约为基础设计。旧分支的通用代理请求、页面和数据契约与 V3 不同。 |
| #2 | 现有关键词研究、缓存分页、CSV、关键词映射和内容工作区 | 优先评估本地 XLSX 导入和验证逻辑，检查 `public/js/keywords/files.js`、`xlsx-worker.js` 及文件和测试夹具。词频、聚类、导出接入前对齐当前站点和市场范围。 |
| #3 | V3 已有 GSC OAuth、属性映射、分区同步、存储和表现报表 | 使用当前 OAuth 和 GSC 迁移。对比旧版站点地图与 URL 检查的交互，保留 V3 已有 URL Inspection 接口。按用户绑定账号属于独立数据模型工作。 |
| #4 | 内容规划、主题候选、页面映射、WordPress 公开证据和文章简报 | 对比 `public/js/content/strategy.js` 的站点类型简报和 Markdown 大纲，复用已存在的市场、页面与证据口径。 |
| #5 | AI Visibility、Prompt Tracker、GSC Generative AI 与页面证据 | 优先评估 `public/js/geo/observations.js` 的手工答案样本导入、提及和引用分母。保留人工样本来源，与在线观测分开。 |
| #6 | V3 当前已有 GSC 和 DataForSEO JSON API 及人工费用确认 | 独立评审 `1cc4f2d` 的 MCP 工具契约。先接仅使用调用方输入的工具，确认身份、隔离和成本边界后评审 GSC 与供应商工具。单独审查其余 16 个提交，尤其需公开页面访问和远程配置的部分。 |
| #9 | 当前已保留完整迁移校验、桌面/移动导航、跨市场缓存身份和迟到响应防护 | 保留按需读取或单独评估进入 Site Explorer 自动读取缓存的交互，确保切换范围时清除旧响应且不产生供应商调用。不得以历史五条迁移账本验证替代当前的完整账本检查。 |
| #10 | 43 个提交全部可从当前开发分支到达，8 个迁移文件内容一致 | 保留当前分支后续修复和新测试。原 PR 可以作为历史评审基线，发布以当前候选提交的证据为准。 |

## 已复现的 GSC 迁移冲突

旧版 `0002_search_console.sql` 以 `owner` 为键创建 `gsc_connections`。当前 V3 `0014_gsc_connections.sql` 用固定 `id = 1` 的连接、不同的凭据字段和独立站点映射。两条分支的 `0001`、`0002` 迁移编号也对应不同用途。

在内存 SQLite 按顺序应用 V3 的 31 项迁移，再在事务中执行 #3 原始 SQL，复现 `table gsc_connections already exists`。已回滚事务。单纯改文件编号无法解决同名表结构冲突。任何账号模型升级都需要显式映射旧接口、凭据结构和站点归属，并通过当前迁移账本的兼容性验证。

## 本次验证和剩余验收

- 当前开发分支断网 Node 测试 729/729 通过。本地 SQLite 验证只读历史文件并在内存复现故障。
- 已审阅分支关系、文件覆盖、迁移和所列候选。旧 PR 的真实 OAuth、KV、GSC 数据和付费路径未重新联调。
- 没有合并、关闭或更改已有 PR。没有执行 Cloudflare 远程迁移、修改生产配置或发起付费请求。
