import { analyze, classifyIntent, normalizeRows, words } from '../keywords/analysis.js';

export const MAX_PAGES = 300;
export const PAGE_COLUMNS = ['url', 'title', 'text', 'keywords', 'language', 'country', 'updated_at', 'links', 'page_type', 'translation_key'];
const PAGE_TYPES = new Set(['category','product','guide','comparison','tool','landing','support']);
export const SITE_TYPES = ['b2b', 'editorial', 'affiliate', 'tool'];
const clean = (value, max) => String(value ?? '').normalize('NFKC').trim().slice(0, max);
const fold = value => clean(value, 255).replace(/\s+/gu, ' ').toLowerCase();
const splitList = value => String(value ?? '').split(/[|\r\n]+/u).map(value => clean(value, 2048)).filter(Boolean);
const scope = value => JSON.stringify([value.language, value.country]);
const enumerated = ['informational', 'commercial', 'transactional', 'navigational', 'unknown'];
const commonTerms = new Set(['the','and','for','with','from','that','this','are','was','were','has','had',
  'und','der','die','das','des','les','aux','une','pour','avec','que','del','los','las','para','como','com']);
const structuredTerms = (text, language) => words(text, language).slice(0, 800);

function urlFor(value, base) {
  try {
    const url = new URL(value, base);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

const localeFor = (value, fallback) => /^[a-z]{2,3}(?:-[a-z]{2,4})?$/u.test(value) ? value : fallback;
function isoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return '';
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 10) === value ? value : '';
}

export function preparePages(raw, defaults = {}) {
  if (raw.length > MAX_PAGES) throw new Error('PAGE_LIMIT');
  const seen = new Set();
  const pages = [];
  let skipped = 0;
  for (const input of raw) {
    const url = urlFor(clean(input.url, 2048));
    const title = clean(input.title, 240);
    const text = clean(input.text, 16000);
    const keywords = [...new Set(splitList(input.keywords).map(fold))].slice(0, 40);
    const language = localeFor(clean(input.language, 10).toLowerCase(), defaults.language || '');
    const region = clean(input.country, 4).toUpperCase();
    const country = /^[A-Z]{2}$/u.test(region) ? region : defaults.country || '';
    if (!url || (!title && !text && !keywords.length) || seen.has(url)) { skipped++; continue; }
    seen.add(url);
    const body = structuredTerms(text, language);
    const lead = words(title, language);
    const tokens = new Set([...lead, ...body]);
    pages.push({
      url, title, language, country, keywords, tokens, lead: new Set(lead), body,
      pageType: PAGE_TYPES.has(input.page_type?.trim().toLowerCase()) ? input.page_type.trim().toLowerCase() : '',
      translationKey: fold(input.translation_key).slice(0, 100),
      updatedAt: isoDate(clean(input.updated_at, 16)),
      links: [...new Set(splitList(input.links).slice(0, 100).map(link => urlFor(link, url)).filter(Boolean))]
    });
  }
  return { pages, skipped };
}

const website = url => new URL(url).hostname.replace(/^www\./u, '');
const overlap = (a, b) => {
  const smaller = a.size < b.size ? a : b;
  const larger = smaller === a ? b : a;
  let matches = 0;
  for (const item of smaller) if (larger.has(item)) matches++;
  return matches / (a.size + b.size - matches || 1);
};
const phraseShingles = page => new Set(page.body.slice(1).map((token, index) => page.body[index] + '\u0000' + token));

function pageMatches(page, candidate) {
  const query = fold(candidate.keyword);
  if (page.keywords.includes(query)) return true;
  if (!candidate.tokens.length) return false;
  return candidate.tokens.every(token => page.lead.has(token));
}

function keywordCandidates(own, rivals, supplied, defaults) {
  const pageRows = [...rivals, ...own].flatMap(page => (page.keywords.length ? page.keywords : [page.title]).filter(Boolean).map(keyword => ({
    keyword, language: page.language, country: page.country
  })));
  // User-supplied data has priority within the 1,500-row local analysis limit.
  const input = [...supplied.map(row => ({ ...row, country: row.country || defaults.country })), ...pageRows].slice(0, 1500);
  return { rows: analyze(normalizeRows(input, defaults).rows), limited: supplied.length + pageRows.length > 1500 };
}

function coverageTerms(pages, present) {
  const counts = new Map();
  for (const page of pages) {
    for (const token of new Set(page.body)) {
      if (token.length > 1 && !commonTerms.has(token) && !present.has(token)) counts.set(token, (counts.get(token) || 0) + 1);
    }
  }
  return [...counts].filter(([, count]) => count >= 2).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12).map(([token, pages]) => ({ token, pages }));
}

function suggestedType(type, intent) {
  if (type === 'b2b' && intent === 'transactional') return 'product';
  if (type === 'b2b' && intent === 'commercial') return 'category';
  if (type === 'affiliate' && ['commercial','transactional'].includes(intent)) return 'comparison';
  if (type === 'tool' && ['commercial','transactional'].includes(intent)) return 'tool';
  if (intent === 'navigational') return 'support';
  return 'guide';
}

function buildTopics(rows, own, rivals, now, type) {
  const groups = new Map();
  for (const candidate of rows) {
    const id = JSON.stringify([scope(candidate), candidate.topic || fold(candidate.keyword), candidate.intent]);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(candidate);
  }
  const topics = [...groups.values()].flatMap(group => {
    const targets = new Set(group.map(row => row.page).filter(Boolean));
    if (targets.size < 2) return [group];
    const byTarget = new Map();
    for (const row of group) {
      if (!byTarget.has(row.page)) byTarget.set(row.page, []);
      byTarget.get(row.page).push(row);
    }
    return [...byTarget.values()];
  });
  return topics.map((group, index) => {
    const first = group[0];
    const mapped = group.find(row => row.page)?.page;
    const local = own.filter(page => scope(page) === scope(first));
    const competitors = rivals.filter(page => scope(page) === scope(first));
    const owners = local.map(page => ({
      page, matches: group.filter(candidate => pageMatches(page, candidate)).length
    })).filter(item => item.matches).sort((a, b) => b.matches - a.matches || a.page.url.localeCompare(b.page.url));
    const evidence = competitors.filter(page => group.some(candidate => pageMatches(page, candidate)));
    const domains = [...new Set(evidence.map(page => website(page.url)))];
    const matched = owners[0]?.page;
    const keywordGaps = group.filter(candidate => !owners.some(item => pageMatches(item.page, candidate)))
      .map(candidate => ({ keyword: candidate.keyword,
        evidence: evidence.filter(page => pageMatches(page, candidate)).map(page => page.url) }));
    const covered = group.length - keywordGaps.length;
    const overlapPages = owners.filter(item => item.matches >= Math.ceil(group.length / 2));
    const distinct = domains.length >= 2 && ['informational','commercial','transactional'].includes(first.intent);
    const action = overlapPages.length > 1 ? 'consolidate'
      : matched ? (covered < group.length ? 'update' : 'maintain') : distinct ? 'reviewNew' : 'research';
    const stale = matched?.updatedAt ? Math.max(0, Math.floor((now - Date.parse(matched.updatedAt)) / 86400000)) : null;
    const priority = Math.min(100, (action === 'maintain' ? 10 : action === 'research' ? 20 : 40) +
      Math.min(30, domains.length * 10) + (stale >= 365 ? 15 : 0) + (first.intent === 'transactional' ? 10 : 0));
    const pageType = matched?.pageType || suggestedType(type, first.intent);
    const groupTokens = new Set(group.flatMap(row => row.tokens));
    const parentCategory = type === 'b2b' && pageType === 'product'
      ? local.filter(page => page.pageType === 'category' && page.url !== matched?.url &&
          (!matched || website(page.url) === website(matched.url)))
        .map(page => ({ url: page.url, score: overlap(page.tokens, groupTokens) }))
        .filter(page => page.score > 0).sort((a,b) => b.score - a.score)[0]?.url ?? '' : '';
    return {
      pageType, parentCategory,
      id: 'T' + (index + 1), keyword: first.keyword, keywords: group.map(row => row.keyword),
      language: first.language, country: first.country, intent: first.intent, action, priority, stale,
      target: mapped || matched?.url || '', covered, keywordGaps, ownPages: owners.map(item => item.page.url),
      competitorPages: evidence.map(page => page.url), domains,
      terms: coverageTerms(evidence, matched?.tokens ?? new Set()),
      sources: group.filter(row => row.source && row.date && row.country)
        .map(row => ({ keyword: row.keyword, source: row.source, date: row.date, country: row.country }))
    };
  }).sort((a, b) => b.priority - a.priority || a.keyword.localeCompare(b.keyword));
}

function duplicateCandidates(pages) {
  const duplicates = [];
  const shingles = pages.map(page => page.body.length >= 20 ? phraseShingles(page) : null);
  for (let a = 0; a < pages.length; a++) {
    if (!shingles[a]) continue;
    for (let b = a + 1; b < pages.length; b++) {
      if (!shingles[b] || scope(pages[a]) !== scope(pages[b])) continue;
      const score = overlap(shingles[a], shingles[b]);
      if (score >= 0.78) duplicates.push({ first: pages[a].url, second: pages[b].url, score });
    }
  }
  return duplicates.sort((a, b) => b.score - a.score).slice(0, 100);
}

function linksFor(pages) {
  const inbound = new Map(pages.map(page => [page.url, 0]));
  for (const from of pages) for (const link of from.links) {
    if (link !== from.url && inbound.has(link) && website(link) === website(from.url)) inbound.set(link, inbound.get(link) + 1);
  }
  const suggestions = [];
  for (const target of pages.filter(page => inbound.get(page.url) === 0)) {
    const matches = pages.filter(from => from !== target && scope(from) === scope(target) && website(from.url) === website(target.url))
      .map(from => ({ from: from.url, to: target.url, score: overlap(from.tokens, target.tokens) }))
      .filter(item => item.score >= 0.2).sort((a, b) => b.score - a.score);
    suggestions.push(...matches.slice(0, 2));
  }
  return { suggestions: suggestions.sort((a,b) => b.score - a.score).slice(0, 150),
    noInbound: pages.filter(page => inbound.get(page.url) === 0).map(page => page.url) };
}

function languageVariants(pages) {
  const variants = new Map();
  for (const page of pages) {
    if (!page.translationKey) continue;
    if (!variants.has(page.translationKey)) variants.set(page.translationKey, []);
    variants.get(page.translationKey).push({ url: page.url, language: page.language, country: page.country });
  }
  return [...variants].map(([key, pages]) => ({ key, pages }));
}

function siteSummaries(pages) {
  const sites = new Map();
  for (const page of pages) {
    const host = website(page.url);
    if (!sites.has(host)) sites.set(host, { host, pages: 0, locales: new Set(), keywords: new Set() });
    const entry = sites.get(host);
    entry.pages++;
    entry.locales.add([page.language, page.country].filter(Boolean).join('/') || '—');
    for (const keyword of page.keywords) entry.keywords.add(keyword);
  }
  return [...sites.values()].map(site => ({ host: site.host, pages: site.pages,
    locales: [...site.locales].sort(), keywords: site.keywords.size })).sort((a, b) => b.pages - a.pages);
}

export function planContent({ ownRows, competitorRows, keywords = [], language = 'en', country = '', type = 'editorial' }, now = Date.now()) {
  if (!SITE_TYPES.includes(type)) throw new Error('SITE_TYPE');
  const defaults = { language, country };
  const { pages: own, skipped: ownSkipped } = preparePages(ownRows, defaults);
  const ownedHosts = new Set(own.map(page => website(page.url)));
  const competitors = preparePages(competitorRows, defaults);
  const rivals = competitors.pages.filter(page => !ownedHosts.has(website(page.url)));
  if (!own.length && !rivals.length && !keywords.length) throw new Error('EMPTY');
  const { rows, limited } = keywordCandidates(own, rivals, keywords, defaults);
  return { type, topics: buildTopics(rows, own, rivals, now, type), duplicates: duplicateCandidates(own), links: linksFor(own),
    sites: siteSummaries(rivals), variants: languageVariants(own), ownPages: own.map(({ url, language, country }) => ({ url, language, country })),
    skipped: ownSkipped + competitors.skipped + competitors.pages.length - rivals.length,
    ownCount: own.length, rivalCount: rivals.length, limited };
}

const BRIEFS = {
  b2b: ['技术规格与选型条件', '产品分类、适用场景与详情页关系', '检测、认证及询价所需资料'],
  editorial: ['给出核心答案并界定适用范围', '验证方法、实例与例外情况', '参考资料和后续阅读'],
  affiliate: ['比较范围及评测标准', '产品对比与适用人群', '数据来源、限制及佣金披露'],
  tool: ['输入数据与使用步骤', '输出结果与示例', '计算方法、隐私与限制']
};
const DETAIL_ZH = {
  b2b: ['尺寸、工况和测试条件', '产品规格差异与选型例子', '认证机构和询价清单'],
  editorial: ['定义、适用对象和结论', '实例、反例和验证步骤', '原始参考资料和更新时间'],
  affiliate: ['样本选择和测试方法', '差异、价格时间和适用场景', '披露位置和无法验证的声明'],
  tool: ['参数格式、边界和缺省值', '用一个可复现的例子验证输出', '公式出处、限制和数据保留']
};
const DETAIL_EN = {
  b2b: ['Dimensions, operating ranges, and test conditions', 'Model differences and selection example', 'Certifying bodies and quote checklist'],
  editorial: ['Definitions, audience, and conclusion', 'Examples, exceptions, and validation steps', 'Primary references and review date'],
  affiliate: ['Sample selection and test method', 'Differences, price date, and use cases', 'Placement of disclosures and unverified claims'],
  tool: ['Parameter formats, bounds, and defaults', 'One reproducible output example', 'Formula sources, limits, and retention']
};
const BRIEFS_EN = {
  b2b: ['Specifications and selection criteria', 'Product categories, use cases, and detail pages', 'Testing, certifications, and quote requirements'],
  editorial: ['Core answer and scope', 'Methods, examples, and exceptions', 'References and further reading'],
  affiliate: ['Comparison scope and testing criteria', 'Product comparison and suitable buyers', 'Sources, limitations, and affiliate disclosure'],
  tool: ['Inputs and workflow', 'Outputs and worked example', 'Method, privacy, and limitations']
};

function markdownText(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/[\\\x60*_{}[\]<>#|]/gu, '\\$&');
}

export function makeBrief(topic, type, { target = topic.target, angle = '' } = {}) {
  const zh = topic.language.startsWith('zh');
  const baseHeadings = (zh ? BRIEFS : BRIEFS_EN)[type];
  const headings = baseHeadings.slice();
  if (type === 'b2b' && topic.intent === 'transactional') {
    headings[1] = zh ? '型号规格、适用条件与产品分类入口' : 'Model specifications, fit, and category entry';
  }
  const lines = ['# ' + markdownText(topic.keyword), '',
    zh ? '内容简报 · 待编辑审核' : 'Content brief · Editorial review required', '',
    (zh ? '目标页：' : 'Target page: ') + (target ? markdownText(target) : '—'),
    (zh ? '语言和市场：' : 'Language and market: ') + [topic.language, topic.country].filter(Boolean).join(' / '),
    (zh ? '页面类型：' : 'Page type: ') + markdownText(topic.pageType),
    (zh ? '相关分类页：' : 'Related category: ') + (topic.parentCategory ? markdownText(topic.parentCategory) : '—'),
    (zh ? '搜索意图：' : 'Search intent: ') + (enumerated.includes(topic.intent) ? topic.intent : 'unknown'),
    (zh ? '选题角度：' : 'Editorial angle: ') + (angle ? markdownText(angle) : '—'), ''];
  const details = (zh ? DETAIL_ZH : DETAIL_EN)[type];
  headings.forEach((heading, index) => lines.push('## ' + heading, '', '### ' + details[index], ''));
  const list = (title, values) => lines.push('## ' + title, ...values.map(value => '- ' + markdownText(value)), '');
  list(zh ? '相关关键词' : 'Related keywords', topic.keywords);
  list(zh ? '待核实的语义主题' : 'Semantic topics to verify', topic.terms.map(term => term.token));
  list(zh ? '竞品样本' : 'Competitor samples', topic.competitorPages);
  list(zh ? '未覆盖关键词及样本' : 'Uncovered keywords and samples', topic.keywordGaps.map(item =>
    item.keyword + (item.evidence.length ? ' · ' + item.evidence.join(', ') : '')));
  list(zh ? '关键词出处' : 'Keyword provenance', topic.sources.map(source =>
    [source.keyword, source.source, source.date, source.country].join(' · ')));
  lines.push(zh ? '发布前核实独立搜索价值、站内已有页面及事实出处。可将本地化页面手动关联到对应市场与语言。' :
    'Before publishing, verify distinct search value, existing coverage, and factual sources. Review localization against the intended language and market.');
  return lines.join('\n');
}
