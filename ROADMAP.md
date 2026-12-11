# SEO-Tool V3 路线图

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
