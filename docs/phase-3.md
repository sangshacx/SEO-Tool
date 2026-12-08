# 第三阶段 · Google Search Console 数据中心

## 功能与口径

在侧栏或移动导航进入 Search Console。平台以 Google OAuth 只读范围连接用户自己的账号，展示 Google 返回的且该账号有权访问的多个站点。数据源是 Google Search Console 的第一方搜索表现，保留在独立页面。DataForSEO 的第三方估算数据保持原有入口。

- 可选日期范围、国家三位代码和设备。查询网页搜索的已定稿数据，每次最多 90 天。点击、曝光、CTR 与按曝光加权的平均排名均来自 Google API 返回的每日数据。
- 站点整体、页面及具体搜索词趋势带每日表格和可切换指标的趋势图。关键词与页面明细各取 Google 返回的前 1,000 行，关键词–页面组合最多 5,000 行。Google 可能省略低频查询，并且不保证返回所有明细。总计以不按关键词或页面分组的每日数据计算。
- 查询机会取平均排名在 5–20 位的关键词。高曝光低 CTR 候选使用至少 100 次曝光且 CTR 低于 2%。页面下降按等长前期比较，两期可见、前期至少 10 点击且本期下降至少 20% 才列入候选。页面未出现在返回结果中时不推断为零。
- 蚕食候选用同一查询的多个页面重合估算。两页都需平均排名不高于 30，总曝光至少 100，次要页面曝光占比至少 15%。这是供排查的线索。
- 「导出当前视图 CSV」导出当前报表已返回的全部行，附站点、日期、国家、设备和数据来源。精确趋势附筛选词或 URL，点击下降附对照期。CTR 和曝光占比使用百分数。
- 站点地图只读列表及 URL 索引检查使用 Google 官方 API。URL 检查展示已索引版本的状态。

## Preview 配置

应用所需的 Google Cloud 项目、授权与凭据必须另行批准。生产和预览分别配置。阶段一 Preview 的 Access 与独立 D1 仍需要完成远程联调。

1. 保持 Cloudflare Access 对预览页面及 /api/* 的保护，并按第一阶段文档设置 ACCESS_ISSUER、ACCESS_AUD 和独立 SEO_DB 绑定。
2. 在独立预览数据库中应用 0001_foundation.sql 和 0002_search_console.sql。若前一迁移已经登记，只应用新增迁移。验证 gsc_connections 和 gsc_oauth_states 已创建。
3. Google Cloud 开启 Search Console API，使用 Web OAuth 客户端并登记获授权的测试用户。回调使用稳定的分支预览域，例如 https://预览主机/api/gsc/callback。回调必须与实际访问源一致。
4. Pages Preview 设置 GSC_ORIGIN 为完整 HTTPS 源，无末尾斜杠，设置 GSC_CLIENT_ID。把 GSC_CLIENT_SECRET 和 GSC_ENCRYPTION_KEY 写入 Preview Secrets。加密密钥需为 32 字节随机值的 Base64 表示。默认每用户每分钟最多 20 次 GSC 接口请求，可通过 GSC_RATE_PER_MINUTE 调整。
5. 新部署后验证未登录会被 Access 拦截、Google 回调、两个获授权站点的查询、用户隔离、断开授权和 D1 中只存在加密凭据。验证需用获授权测试账号。

回调使用 10 分钟有效、一次性、按 Access 用户主体绑定的状态和 PKCE。令牌交换后仅持久化以 AES-GCM 加密的刷新令牌，密文也绑定用户主体。访问令牌仅在后端请求中使用。Google OAuth 回调返回固定的应用路由。连接断开会请求 Google 撤销再清除当前连接。更换加密密钥会使已有连接需要重新授权，轮换前应另行确认处理计划。

## 验证与回滚

- Node 测试覆盖 PKCE、跨用户状态、回调重放、令牌加密及撤销、站点权限、报表计算和候选规则。Google 请求使用固定样本。
- 桌面 Chromium 检查多站点、日期/国家/设备、趋势、机会、站点地图和 URL 检查。移动端 Chromium 检查未配置状态及布局。原有阶段一和阶段二流程也纳入回归测试。
- 已验证本地 Wrangler 编译和 D1 迁移。正式 Google OAuth 登录、远程 D1 和实际站点数据需要配置后联调。此阶段采用按需读取，暂未实现定时拉取、增量回填或历史归档。
- 回滚时先停止预览中的新 OAuth 连接，按需撤销独立 OAuth 客户端的预览授权，再回滚 Pages 部署。保留两张新增表及测试数据，除非另获清理批准。

修改文件可在 PR 的 Files changed 查看。主要变更在 functions/api/gsc、src/server/gsc、migrations/0002_search_console.sql、public/js/gsc.js、静态页面、样式和测试。
