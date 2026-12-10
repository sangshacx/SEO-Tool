const PROFILES = {
  b2b: {
    label: ["B2B Procurement", "B2B 采购"],
    title: ["Specifications and Selection", "规格与选型指南"],
    angle: ["Organize the page around the buyer's application, fit and verification needs.", "围绕采购用途、适配条件和待核验资料组织页面。"],
    cta: ["Link to a verified specification or quotation channel.", "引导至已核验的规格资料或询价渠道。"],
    outline: [
      [["Specifications and selection criteria", "技术规格与选型条件"], ["Operating ranges and test conditions", "工况、尺寸和测试条件"]],
      [["Product categories and applications", "产品分类与应用场景"], ["Model differences and compatibility", "型号差异与兼容性"]],
      [["Verification and procurement", "证据与采购清单"], ["Certification sources and quote checklist", "认证来源与询价清单"]],
    ],
    check: ["Verify each specification, certification and quotation channel against current first-party records.", "逐项核验规格、认证和询价渠道的原始资料。"],
  },
  editorial: {
    label: ["Editorial Guide", "内容站专题"],
    title: ["Practical Guide and References", "实用指南与参考资料"],
    angle: ["Answer the main question and separate verified findings from examples.", "先回答主要问题，区分已核实结论与示例。"],
    cta: ["Link to primary references and relevant further reading.", "提供原始出处和相关延伸阅读。"],
    outline: [
      [["Core answer and scope", "核心答案和适用范围"], ["Definitions, audience and conclusion", "定义、适用对象与结论"]],
      [["Methods and exceptions", "方法、实例和例外"], ["Worked examples and verification steps", "实例、反例与核验步骤"]],
      [["References and maintenance", "参考资料和后续维护"], ["Primary sources and review date", "原始来源和复核日期"]],
    ],
    check: ["Check primary sources, examples and the review date before publishing.", "发布前核对原始出处、案例和复核日期。"],
  },
  affiliate: {
    label: ["Affiliate Review", "Affiliate 评测"],
    title: ["Comparison Criteria and Trade-offs", "比较标准与取舍"],
    angle: ["Describe which products were evaluated and how the comparison was conducted.", "说明评估对象、比较标准和评测方法。"],
    cta: ["Offer links to verified merchants and identify affiliate relationships where applicable.", "提供已核验的商家链接，并在适用时披露佣金关系。"],
    outline: [
      [["Scope and comparison criteria", "比较范围与评估标准"], ["Sample selection and test method", "样本选择与测试方法"]],
      [["Trade-offs and suitable buyers", "差异与适用人群"], ["Availability, price date and use cases", "供应情况、价格时间和使用场景"]],
      [["Sources and disclosures", "数据出处与佣金披露"], ["Limitations and unverified claims", "证据局限与未核验声明"]],
    ],
    check: ["Verify testing claims, prices and disclosure placement before publishing.", "发布前核对评测声明、价格和佣金披露位置。"],
  },
  tool: {
    label: ["Tool Landing Page", "工具页"],
    title: ["Inputs, Outputs and Limits", "输入、输出与适用限制"],
    angle: ["Explain what the tool computes and how to reproduce a result.", "解释工具计算的内容，并说明如何复现结果。"],
    cta: ["Let readers try a reproducible example or inspect the method.", "让读者尝试可复现实例或查看计算方法。"],
    outline: [
      [["Inputs and workflow", "输入数据与使用步骤"], ["Units, defaults and boundaries", "单位、默认值与输入边界"]],
      [["Outputs and worked example", "输出结果与可复现实例"], ["Expected result and interpretation", "预期结果和解读方法"]],
      [["Method, privacy and limits", "计算方法、隐私与限制"], ["Formula sources and data retention", "公式出处与数据保留"]],
    ],
    check: ["Run the example and verify its output, limits and data handling against the implementation.", "复跑示例，并对照实现核验输出、限制和数据处理。"],
  },
};

export function isContentBriefTemplate(value) {
  return value === "standard" || Object.hasOwn(PROFILES, value);
}

export function buildContentTemplateFields(keyword, template, targetLanguage, intent) {
  if (!Object.hasOwn(PROFILES, template)) return null;
  const profile = PROFILES[template];
  const language = ["zh", "zh-cn", "zh-hans", "zh-sg"].includes(String(targetLanguage ?? "").toLowerCase()) ? 1 : 0;
  const title = language ? `${keyword} · ${profile.title[language]}` : `${keyword}: ${profile.title[language]}`;
  const pageType = template === "b2b"
    ? intent === "transactional" ? ["Product Detail Page", "产品详情页"]
      : intent === "commercial" ? ["Product Category / Buyer Guide", "产品分类／选型指南"] : ["B2B Guide", "B2B 专题指南"]
    : profile.label;
  const outline = profile.outline.map(([section, detail], index) => ({
    order: index + 1,
    heading: section[language],
    subheading: detail[language],
    goal: detail[language],
  }));
  return {
    template_label: profile.label[language],
    page_type: pageType[language],
    content_angle: profile.angle[language],
    working_title: title,
    title_options: [title],
    meta_title: title.slice(0, 60),
    meta_description: `${title} · ${profile.angle[language]}`.slice(0, 155),
    primary_cta: profile.cta[language],
    draft_language: language ? "zh-CN" : "en",
    outline,
    faq_questions: [],
    internal_link_ideas: [],
    evidence_checklist: language
      ? [profile.check[language], "用目标市场的 SERP 核验搜索意图，核对现有页面、事实和引用日期。"]
      : [profile.check[language], "Check target-market search intent, existing URLs, factual claims and source dates."],
  };
}
