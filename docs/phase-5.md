# 第五阶段 · GEO 分析中心

在侧栏或移动端进入「GEO 分析」，填写自有品牌名称、域名和别名，可选填最多 10 个竞品以及需要核对的实体。下载模板后导入回答样本、页面证据，或同时导入两者。浏览器每次最多读取 1,500 条回答和 300 个页面，每份 CSV 最多 2 MiB。支持 UTF-8 或带 BOM 的 UTF-16 及带引号的多行字段。文件不会上传；刷新前请导出需要保留的结果。

## 观测数据

| 字段 | 口径 |
| --- | --- |
| engine、prompt、market、language、observed_at | 必填。记录平台、提问、两位市场代码、语言及采集日期。日期可填 YYYY-MM-DD 或带时区的 ISO 时间 |
| answer | 原始回答文本；缺失时不参与品牌提及率分母 |
| citations | 实际记录的引用 URL，以竖线或换行分隔。HTTP(S) 链接去除片段后去重，保留路径和查询参数 |
| citations_status | 完整记录填 captured，包括确认没有引用的样本；只采集到部分填 partial；留空或 unknown 表示未确认覆盖 |
| source | 样本来源说明，例如采样人员、报告或手动记录编号 |

品牌匹配使用名称和别名，拉丁字母等有空格的文本按单词边界匹配。CJK 及其他支持的无空格文字按子串匹配。引用归属使用精确域名或子域名边界。提及率分母为含回答的样本。引用率分母为完整记录引用的样本。部分引用仍出现在来源表和「全部已见引用样本」列。失效或超出数量上限的已填引用会降为部分记录。系统不会从回答正文推测引用。

筛选可按平台、市场、语言、采集日期或样本编号及问题。观测按品牌与竞品比较、回答样本、引用来源和采集日查看。样本不是随机或完整覆盖，结果不代表任何 AI 平台的总体可见性。

## 规则评分与建议

页面证据 CSV 使用 url、title、text、author、updated_at、evidence_urls、jsonld。只有自有域名及子域的页面参加检查。evidence_urls 填实际提供的资料链接；jsonld 填 JSON-LD 内容，无需 script 标签。规则版本 geo-evidence-v1，按可检查字段等权计算：署名、有效更新日期、至少一条证据链接、Schema.org 上下文及类型声明、指定实体的覆盖情况。未指定实体时，该项不计入分母。数据只表示在快照中检测到这些字段，不验证链接可达性、来源可信性或事实真伪。JSON-LD 检查不执行脚本，也不访问远程上下文或验证 Google 富媒体结果资格。

建议引用具体样本编号、页面 URL 或缺失检查项。按样本筛选不会改变已导入页面的规则评分。导出的 JSON 分为 observed、ruleAssessment 和 recommendations。实体覆盖按输入词表进行，开放式实体识别、模型推断、自动平台采集、持久监测与定时任务尚未接入。

## 验证、文件和部署

- Node 测试覆盖 CSV、去重、日期、引用分母、品牌边界、实体、JSON-LD、规则评分和建议来源。Chromium 覆盖桌面样本筛选、来源详情、评分与 JSON 导出，以及移动端单独查看页面证据。测试均使用固定样本。
- 变更包括 public/index.html、public/app.css、public/js/app.js、public/js/geo 下的 observations.js、evidence.js、files.js 和 workspace.js，以及 tests/geo.test.js、tests/browser.js 和 CI 配置。
- 沿用 Pages 的 public 输出目录。没有新增远程配置、数据库迁移或运行时依赖。回滚可恢复前一版预览，不需回滚数据库。
- DataForSEO 等付费服务未启用。实际回答必须由用户或日后获批的数据源提供。第一阶段 Access/D1 与第三阶段 Google OAuth 的远程联调继续保留。
