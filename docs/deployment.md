# Pages 配置、迁移与回滚

当前开发分支使用独立本地配置。远程预览和生产的 Access、D1、密钥及计费配置需用户分别批准。自动化检查只编译代码、运行本地迁移和执行测试。

## 独立 Cloudflare 预览

1. 使用 Pages 构建输出目录 public，Node.js 24，构建命令可设为 npm ci && npm test。当前项目保持构建命令为空也可打包。服务端使用随仓库提交的 JOSE 模块，Cloudflare Pages 无需安装 npm 依赖即可编译 Functions。更新 JOSE 后运行 npm run vendor:jose 并提交生成文件与许可证。部署分支只选 feature/seo-pro-v2。为独立测试数据库应用 migrations/0001_foundation.sql，并在 Pages 预览环境绑定为 SEO_DB。生产数据库使用单独的绑定。远程迁移前检查 D1 现有表结构、数据备份与迁移记录。
2. 创建或复用 Cloudflare Access 自托管应用，覆盖实际主机名的页面及 /api/*，并将访问策略限制在批准的人员。处理 Pages 默认域及部署别名，保证数据流量通过受保护主机。Pages Functions 独立校验 RS256 签名、签发方、应用受众、有效期及用户主体。公开路径上的静态文件不含分析结果或秘密。
3. 在 Pages 中设置下列预览变量。默认保持 DATAFORSEO_ENABLED=false。先验证 Access 登录、项目同步和独立数据边界。任何付费测试需单独批准后再设定准确上限并启用调用。

| 配置 | 说明 |
| --- | --- |
| SEO_DB | Cloudflare D1 绑定 |
| ACCESS_ISSUER | 团队域 https://团队名.cloudflareaccess.com，无末尾斜杠 |
| ACCESS_AUD | Access 应用 Audience tag |
| SEO_RATE_PER_MINUTE | 每用户每 UTC 分钟请求上限，默认 120。大批量分析受该上限和预算共同约束 |
| DATAFORSEO_ENABLED | 仅字面值 true 允许付费请求 |
| DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD | Pages Secrets，分别录入账号和 API 密码 |
| DATAFORSEO_DAILY_BUDGET_MICROS | 全体用户共享的 UTC 日预算。1 USD = 1,000,000 micros |
| DATAFORSEO_MAX_TASK_MICROS | 以白名单端点路径为键、每项最高费用为值的 JSON 对象。缺省端点关闭 |

审批后，应依据账户套餐和当前 DataForSEO 价格，为允许的最大结果数、关键词数及请求参数核定费用。D1 在发送上游请求前原子地占用额度。供应商报告费用后，以报告值结算。超时或缺失计费信息会保留预留至该 UTC 日结束，并阻止同账号相同请求在约 24 小时内重发。供应商实际收费若高于配置，该次费用可能已经发生；当前 UTC 日同端点的新请求会被拦截。供应商账单、账户套餐和其他客户端消费需要独立核对。

三天缓存按 Access 用户、端点及规范化请求区分。历史显示最近 50 次请求，单个响应 JSON 超过 750,000 字节时保留计费和时间记录。数据库保留期、手动核账权限和供应商许可条款应在真实环境启用前确定。三天有效期仅控制缓存复用。换 Access 应用、组织或身份策略时先验证用户主体标识的稳定性。

## 一次性预览付费测试

保持常规 `DATAFORSEO_ENABLED=false`。仅在 Preview 为本次演练设置独立的 `DATAFORSEO_TEST_LOGIN`、`DATAFORSEO_TEST_PASSWORD`（均为密钥）及 `DATAFORSEO_TEST_UNTIL`（ISO 8601 UTC 到期时间，最多提前 1 小时）。重新部署包含测试代码的预览分支。只接受批量指标界面的 `agricultural gearbox`、美国、英语，两个端点各一次；同一用户重复查看可命中缓存。共享日预算为 2 美元，两项预留分别为 0.10 和 0.05 美元。到期自动关闭。供应商最终收费以其账单为准。

## 浏览器迁移

- 新版首次加载时删除本浏览器原有的 seo_login 和 seo_pass。密钥录入在 Cloudflare 完成。旧凭据轮换应由已授权人员执行。
- 在旧数据所在的同源浏览器打开新版，进入「我的站点」，点击「下载旧版数据」保留站点详情和历史缓存，再点击「导入旧版站点」同步域名。独立预览域无法读取生产域的 localStorage。
- 导入支持重复运行。D1 项目保存域名，旧缓存中的指标和历史留在下载的 JSON 中。第三方指标需要重新查询时，使用项目的刷新按钮。
- 预览和生产如需独立迁移时，先保留旧数据，再根据项目清单逐批导入或通过已登录的界面录入。

## 回滚

- 仅停用远程独立预览时，关闭预览的 DATAFORSEO_ENABLED。保留 D1，便于核对未结算费用和排查数据。
- 经批准发布后如需回滚，先关闭 DATAFORSEO_ENABLED，核对剩余预留，备份或记录 D1 Time Travel 恢复点，再使用 Cloudflare Pages 回滚至上一个确认可用的部署。新表可以保留，回滚静态资源和 Functions 即可。生产恢复操作另行审批。
- 旧版会要求在浏览器输入供应商凭据，并尝试将其写回 localStorage。回滚涉及旧链路时保留 Access 保护并由负责人决定如何恢复外部数据查询。回滚也无法还原此前已自动清除的浏览器凭据。
