# 第六阶段 · ChatGPT / MCP 与版本化 API

## 接口和权限

MCP 使用 Streamable HTTP，入口为 /api/mcp。REST 提供 GET /api/v1/tools 和 POST /api/v1/tools/工具名。两个接口共用工具注册表、JSON Schema 和参数校验。MCP 支持协议版本 2025-03-26、2025-06-18、2025-11-25，提供 initialize、ping、tools/list 和 tools/call。POST 返回 JSON，通知返回 202。服务无会话存储，GET 流和旧版 SSE 不在支持范围。

| OAuth 权限 | 工具 |
| --- | --- |
| seo:local | analyze_word_frequency、analyze_ngrams、cluster_keywords、analyze_content_gap、generate_topical_map、generate_content_brief |
| seo:provider | analyze_domain、research_keywords、analyze_serp、analyze_backlinks |
| seo:gsc | get_gsc_performance、find_keyword_opportunities、detect_keyword_cannibalization |

工具目录返回调用者当前有权使用的工具及参数说明。本地工具用调用者提交的数据。DataForSEO 结果携带数据源、市场、查询时间、缓存状态和供应商报告费用。Google Search Console 结果标记第一方来源，附 API 返回的明细覆盖。所有工具都以分析和编辑建议为目的，不包含网站抓取或内容发布。

### 参数速查

- 词频和聚类需要 keywords 字符串数组，可选 language。N-gram 还需要 size 为 2 至 5。词频和 N-gram 可用 limit。
- 内容差距、主题地图与简报使用 own_pages、competitor_pages 或 keywords，支持 language、country、site_type。简报支持 topic_id 和 angle。页面对象可用 url、title、text、keywords、updated_at、语言和市场等。
- 域名和外链需要 domain。关键词和 SERP 需要 keyword。域名分析、关键词、SERP 需要 country 和 language。SERP 可选 device。四个供应商工具均要求 confirm_cost 为 true。
- GSC 三个工具需要 property、start、end，可选三位国家代码 country 和 device。property 在 Google 中必须是获授权站点。日期最长 90 天。

### 调用示例

以下命令使用部署后由获准 OAuth 客户端取得的短期访问令牌。

    curl -X POST https://HOST/api/v1/tools/analyze_ngrams \
      -H "Authorization: Bearer $SEO_ACCESS_TOKEN" \
      -H 'Content-Type: application/json' \
      -d '{"keywords":["gear pump","gear pump supplier"],"language":"en","size":2}'

REST 返回 HTTP 状态与 error/code。MCP 认证和请求限制通过 HTTP 状态返回，协议错误通过 JSON-RPC error 返回，工具错误通过 isError 返回。请求和结果大小有明确上限。费用待核对时不应重试供应商请求，以免重复扣费。

## 配置和发布边界

集成默认关闭。真实域名、OAuth 授权服务器、客户端注册、受众、用户映射和供应商开关需要审批。Cloudflare Pages 当前的 Access 覆盖整个分支预览。外部 MCP 客户端需要一个受控的集成源，能访问 /api/mcp、/api/v1/tools 及子路由，以及 /.well-known/oauth-protected-resource/api/mcp。应在单独批准的集成源为这些路径配置 OAuth 边界，原有网页、GSC 回调及生产的 Access 策略按既有环境管理。

| 变量 | 作用 |
| --- | --- |
| MCP_ENABLED | 值为 true 才启用 |
| MCP_RESOURCE | 完整 HTTPS 服务地址 https://HOST/api/mcp，与令牌受众及客户端入口一致 |
| MCP_ISSUER | 可信 OAuth 授权服务器 issuer，与发现文档及 JWT iss 完全一致 |
| MCP_JWKS_URL | 与授权服务器同源的 HTTPS JWKS 地址 |
| MCP_RATE_PER_MINUTE | 按 OAuth 主体限流，默认 30，使用 SEO_DB |
| MCP_ACCESS_SUBJECT_MAP | 仅 GSC 使用。受信 OAuth sub 到既有 Cloudflare Access 用户主体的 JSON 映射，需运营方审批 |
| MCP_PAID_ENABLED | 独立付费开关。还需要现有 DATAFORSEO_ENABLED、凭据、单次价格上限、共享日预算和用户确认 |

受保护资源元数据通过 RFC 9728 路径发布。授权服务器实施发现、OAuth 授权码与 PKCE，以及客户端要求的注册方式。服务验证 RS256 JWT 的签名、签发方、资源受众、有效期与 scope；JWT 最晚签发至今一小时。浏览器请求限制为同源，服务端客户端可省略 Origin。OAuth 服务器由部署方管理，SEO Pro 不签发客户端访问令牌。GSC 映射不能通过工具调用指定或变更。

GSC 需要先完成第三阶段真实 Google OAuth 和 Preview D1 联调。供应商工具复用现有账本、日预算、去重和缓存。实际接入 ChatGPT / Work、启用供应商调用，以及配置真实账号授权都需要另行批准。未来的 ChatGPT 接入封装可以继续使用同一工具目录及 REST 接口。

## 验证与回滚

- 回滚时关闭 MCP_ENABLED 和 MCP_PAID_ENABLED。本阶段没有新增数据库迁移。
- Node 测试覆盖 JWT、权限、JSON-RPC、参数、成本闭锁和 GSC 用户映射。Chromium 覆盖桌面入口和移动布局。官方 MCP TypeScript SDK 1.29.0 在注入测试身份的本地传输中验证了初始化、工具发现和本地调用。
- 数据接口测试使用固定样本，真实 ChatGPT / Work 授权、Google 站点及供应商计费没有联调。
- 主要修改位于 functions/api/mcp.js、functions/api/v1/tools、functions/_middleware.js、src/server/integration、public/js/integration.js、路由、页面及测试。
