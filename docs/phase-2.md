# 第二阶段 · 关键词工作台

在侧栏或移动端页面选择器进入「关键词工作台」。可以粘贴每行一个的关键词，或导入 CSV / XLSX。旧关键词分析完成后可以用「在关键词工作台分析」转入当前结果。这个动作复用原查询结果和服务端记录的查询日期，不发起供应商请求。

用户已同意先行开发第二阶段。第一阶段 PR 的远程联调仍保留为待办。

## 使用与数据

- 下载 CSV 模板查看列名。必需列只有 keyword 或「关键词」。关键词工作台每批最多 5,000 行，上传文件最多 2 MiB。CSV 支持 UTF-8 或带 BOM 的 UTF-16、逗号分隔和带引号的值。XLSX 读取第一张工作表。
- 关键词按 Unicode 兼容规范化、大小写、语言和国家去重。有完整出处的新日期记录优先，重复记录的指标不会跨行混合。国家使用两位代码，日期使用 YYYY-MM-DD，来源由导入者提供。缺少出处、字段非法或指标缺失时，工作台留空。CPC 保留原值，界面不推断或转换币种。
- 词频和 2–5 gram 用浏览器 Unicode 分词，提供总出现次数与覆盖关键词数。主题聚类使用词项 Jaccard 相似度 0.5。SERP 聚类使用导入前 10 条 URL 的 Jaccard 相似度 0.3，去除片段、保留路径和查询参数。SERP 列可用换行或竖线分隔。不含 URL 的关键词不生成 SERP 组。
- 意图及商业价值是规则估算，缺少匹配词时显示「未判定」。长尾候选使用至少四个词项的规则。分组号代表当前数据集中的顺序，可直接在搜索框筛选。
- 选中关键词后批量写入目标页。可按搜索词、组号、市场、页面、意图或长尾候选筛选，按关键词或指标排序。导出包含全部当前筛选结果，支持 CSV 和 XLSX。刷新前导出需要保留的工作。
- 页面关键词覆盖检查支持选择已映射的页面并填写完整的公开 HTTPS URL，解析服务器返回的 HTML 中的 Title、Meta 描述、H1–H3 和正文（最多 50,000 字符）。手动粘贴可用于页面稿件。检查逐字段匹配连续词项，保留「未提供」状态，报告可导出。页面读取要求 Access 登录，限制请求频率、响应大小和跳转次数，不执行页面脚本。
- 页面优化清单按词组证据给出复核顺序，对缺少字段的结果标记「补充证据」，可筛选待复核项并导出附检查时间和实际读取 URL 的 CSV 或 XLSX。建议仅用于人工复核。
- 点击「保存本次检查」可在当前浏览器和预览地址保留最近 50 次覆盖摘要，页面内容和关键词明细不入历史。只对照同一目标页面、相同关键词范围与相同检查字段的最近一次记录。
- 新工作台支持简体中文和英文。旧页面及全站导航的完整英文版仍待补齐。SERP 重合分析使用文件提供的 URL，自动拉取供应商结果和付费验证未启用。

## 测试和安全

- 本地 Node 测试涵盖 CSV 边界、Unicode 去重、指标出处校验、词频与 2–5 gram、市场范围内的主题和 URL 重合度、意图及 XLSX 往返。
- 在 Chromium 检查 CSV 导入、页面映射、XLSX 导出和重新导入，以及移动端长尾筛选、语言切换和横向布局。浏览器使用固定测试样本，没有付费 API 请求。
- 文件处理在浏览器内进行。Excel 读取使用同源 Worker，检查 ZIP 条目数、声明的解压规模和超时。CSV 导出处理公式前缀，XLSX 按文本单元格保存公式样式的输入。依赖附带许可证及可重建命令 npm run vendor:xlsx。
- Cloudflare Pages 的输出目录为 public，沿用第一阶段部署方法。Excel 组件预先提交，现有 Cloudflare 无安装构建可直接使用。第二阶段没有 D1 迁移、密钥或 Access 配置变更。
- 第二阶段分支以第一阶段 PR 的分支为基底。回滚分支预览可在 Cloudflare 选择上一版部署，无数据库回滚操作。第一阶段的预览 Access 和 D1 联调仍待可用后台会话。

## 主要改动

- 工作台界面及现有查询入口：public/index.html、public/app.css、public/js/app.js、public/js/api.js。
- 本地解析、分析与界面：public/js/keywords/analysis.js、csv.js、files.js、workbench.js、xlsx-worker.js。
- Excel 组件及 CSP：public/js/vendor/keyword-xlsx.js、XLSX-LICENSES.txt、scripts/vendor-xlsx.js、public/_headers。
- 测试与 CI：tests/keywords.test.js、tests/browser.js、.github/workflows/foundation-checks.yml、package.json、package-lock.json。
