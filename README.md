# SEO Pro — Cloudflare Pages

现有站点、关键词、外链、批量分析及 DNS 查询保留在 Cloudflare Pages。DataForSEO 提供第三方估算数据，DNS 查询使用 Google Public DNS。项目、分析记录和 API 使用账本使用 Cloudflare D1。

## 本地验证

需要 Node.js 24。以下命令使用独立本地 D1，默认关闭 DataForSEO。

    npm ci
    npm test
    npm run check:build
    npx wrangler d1 migrations apply SEO_DB --local --config wrangler.local.jsonc
    npm run dev -- --config wrangler.local.jsonc

在另一个终端运行浏览器测试。可以安装 Playwright Chromium，或将系统 Chromium 路径传给 CHROMIUM_PATH。

    npx playwright-core install chromium
    npm run test:browser

浏览器测试覆盖桌面和模拟移动设备。测试拦截浏览器的 API 请求并使用固定样本。验证实际 Access 登录、远程 D1 和供应商接口需要单独配置环境。

- [第一阶段审计与交付记录](docs/phase-1.md)
- [Pages 配置、数据迁移及回滚](docs/deployment.md)
- [第二至第六阶段路线图](docs/roadmap.md)
