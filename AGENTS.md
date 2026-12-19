# SEO-Tool V3 开发与安全规范

本仓库是持续开发项目，不得从零重建或丢弃既有成果。开始工作前先阅读 `PROJECT_STATUS.md`、`ROADMAP.md`、`HANDOVER.md`、`CHANGELOG.md`、相关 `docs/` 与当前分支历史。

## 分支与发布

- `main` 是生产分支；不得直接提交、强推或覆盖。
- `seo-pro-v3` 是 V3 基线；功能工作必须使用 `codex/` 前缀的独立分支或经维护者指定的开发分支。
- 不得擅自合并 PR、部署生产、修改生产 D1/KV 或变更生产凭据。
- 核对 Cloudflare Pages 的生产与预览环境配置。两者的 D1、KV 和适用的 OAuth 凭据须隔离。预览迁移只允许指向 `wrangler.migrations.jsonc` 中的 preview 数据库。
- 阶段完成后提交代码和测试证据；发布生产前必须取得项目所有者明确批准。

## 数据与费用安全

- 默认使用 D1/KV 缓存、本地 fixture 与免费数据源。
- 需要阻断 DataForSEO 出站请求的环境须显式设置 `DATAFORSEO_ENABLED=false`。变量未设置时保持现有部署兼容性。已设置的值只有 `true` 才允许进入原有实时请求判断。新增 DataForSEO 调用必须在读取可用缓存后、发起出站请求前应用该开关。
- 未经明确批准，不得发起会产生 DataForSEO 费用的请求。任何实时请求必须要求 `allow_live_request === true`，并展示预估/实际费用、任务数和数据时间。
- 不得使用虚假数据填充真实报告。fixture、演示、缓存、实时、GSC 与推导数据必须在 API 和 UI 中清楚区分。
- 指标必须注明来源、市场/语言、时间范围、更新时间、置信度或限制。未知值保持 `null`/不可用，不得伪造为 0。
- DataForSEO 累计排名只使用供应商完整提供的区间。读取旧缓存时保留可核实的原始指标，不将无法追溯的累计值作为已知事实。
- 报表须区分供应商总量、已加载样本和筛选匹配数。CSV 应保留市场、来源、快照时间与实际导出范围。
- 建议依据只标注对应行实际使用的证据。当前市场的 GSC 依据只采用符合条件的国家级 Query+Page 匹配，保留日期及搜索语言未知的限制。
- 不得输出、提交或记录 API 密钥、OAuth 凭据、Cookie、数据库内容或其他敏感信息。
- SEO 分数与阈值必须有可追踪定义；不得把未经验证的经验值称为行业标准。

- 全球报表必须显式选择 `scope=worldwide`，只有供应商文档支持的端点才允许省略地区和语种。全球缓存和单一市场缓存保持隔离，不得用默认国家代替全球数据。变更 Site Explorer 范围或导出时运行 `python scripts/test-worldwide-site-explorer.py`。

## 修改流程

1. 确认当前分支、工作树状态、相关 PR/提交与迁移依赖，避免重复开发。
2. 先编写或锁定失败测试，再做最小修复；错误处理不得吞掉数据来源、费用或范围信息。
3. 迁移只能追加，文件名保持有序；先在临时/preview 数据库验证，不得修改已应用的生产迁移。
4. 对桌面、移动、导航、按钮、分页、筛选、排序、图表、导出及空/错/加载状态做实际验证。
5. 完成阶段后更新 `PROJECT_STATUS.md`、`ROADMAP.md`、`CHANGELOG.md` 和 `HANDOVER.md`。

## 必要验证

```powershell
node --import ./tests/no-network-preload.mjs --test tests/*.test.mjs
git diff --check
```

同时对变更的 JavaScript 运行 `node --check`，对变更工作流运行契约测试，并在条件允许时运行 Python 测试与 Cloudflare 预览浏览器证据。测试不得访问网络，除非该测试明确使用受控 mock。任何未运行或失败的检查都必须写入交接记录，不能用旧结果代替。

浏览器从 `public/src/` 加载服务器共享模块的副本。共享模块改动需同步对应副本，`tests/browser-module-parity.test.mjs` 会校验内容一致性。

## 评审与证据

- 审查 PR 时记录 base/head SHA、独有提交、CI 结果和迁移差异；不要整分支复制可能回退新实现的旧修复。
- 浏览器证据应包含目标 URL、viewport、操作路径、可见来源/范围/时间、控制台错误和失败截图/状态。
- 对外宣称“完成/通过”前，必须在当前提交重新运行相关验证并记录精确通过数。

