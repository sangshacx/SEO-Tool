# SEO Pro 2.0 路线图

从现有 Pages 应用增量升级。每阶段单独建 PR，提交实际变更、测试证据、预览、风险、配置和回滚说明。第一阶段审核通过后再启动第二阶段。仓库已有的 seo-pro-v2 与 seo-pro-v3 分支可在对应阶段评估和移植适用模块。

| 阶段 | 交付 | 验收重点 |
| --- | --- | --- |
| 2 · 关键词深度分析 | CSV/XLSX 导入和导出，规范化去重，按语言分词、词频及 2–5 gram，长尾分析，文本聚类，SERP 重合度聚类，搜索意图，商业价值和页面分配 | 本地算法可离线运行。多语言、引号、编码、异体字符和大文件有边界测试；筛选、排序、分页和批量操作；搜索量、CPC、KD 每条可追溯到来源、查询日期、国家与数据覆盖；发布中文和英文界面 |
| 3 · Search Console | Google OAuth 和凭据加密，多网站属性同步，页面和词的点击、曝光、CTR、排名趋势，5–20 位机会、高曝光低 CTR、流量下降、关键词蚕食，国家/设备/日期过滤，Sitemap 与 URL Inspection | 验证撤销授权、分页、Google 配额和增量回填。保存原始点击/曝光，使用加权 CTR 和排名。UI 明示第一方实绩、隐私聚合缺口和第三方估算的边界 |
| 4 · SEO 内容策略 | 竞争分析及内容差距、主题地图、语义覆盖和页面映射、内容简报、H1/H2/H3 大纲、内链分析、重复检测、产品分类与详情页规划、更新优先级及多语言策略 | B2B 外贸、内容站、Affiliate、工具站的代表性项目可走完整流程。差距建议附来源，稳定的页面意图决定是否合并、更新或新建。避免批量创建无独立搜索价值的页面 |
| 5 · GEO | 按引擎、提示词、市场和时间采集 AI 可见性、品牌提及及引用，及实体覆盖、证据质量、结构化数据、竞争对比和优化建议 | 每条观测展示来源、引擎、提示词、市场与时间。算法评分带规则版本；模型推断单列。缺样本显示未观测；无将推断写成排名或引用记录的路径 |
| 6 · ChatGPT、Work 与 MCP | 版本化 API、OAuth 和权限范围，支持 MCP 工具发现及输入验证；开放用户指定的 13 个工具 | 先发布本地无费用工具；按权限、项目隔离、确认和预算开放付费工具。验证真实客户端授权、错误结构、速率限制和费用账本。为未来 ChatGPT Plugin 提供可复用工具定义 |

第六阶段工具清单

- 域名和搜索数据：analyze_domain、research_keywords、analyze_serp、analyze_backlinks。
- 本地分析：analyze_word_frequency、analyze_ngrams、cluster_keywords。
- Search Console：get_gsc_performance、find_keyword_opportunities、detect_keyword_cannibalization。
- 内容策略：analyze_content_gap、generate_topical_map、generate_content_brief。

第二阶段先建立数据来源、市场和查询时间的通用表示。第三至第五阶段沿用相同来源规则并分别保存观测、估算、评分和推断。第六阶段工具接口消费已经稳定的分析契约，避免让 MCP 工具成为任意上游请求的转发渠道。
