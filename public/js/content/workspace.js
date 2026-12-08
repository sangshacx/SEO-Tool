import { records } from '../keywords/csv.js';
import { csvCell, dlCsv, download } from '../ui.js';
import { PAGE_COLUMNS, makeBrief, planContent } from './strategy.js';
import { pageRecords, readStrategyCsv } from './files.js';

const ui = id => document.getElementById('strategy-' + id);
const pageSize = 20;
let plan = null;
let topic = null;
let brief = '';
let page = 0;
const edits = new Map();
let workbenchKeywords = [];
const labels = {
  consolidate: '评估合并', update: '更新现有页', maintain: '保留现有页', reviewNew: '评估新页面', research: '补充证据',
  category: '分类页', product: '产品详情', guide: '指南', comparison: '对比页', tool: '工具页', landing: '落地页', support: '支持页',
  informational: '信息', commercial: '商业调研', transactional: '交易', navigational: '导航', unknown: '未判定'
};
const errors = {
  EMPTY: '导入页面清单或关键词后再分析。', PAGE_LIMIT: '每份页面清单最多 300 行。', ROW_LIMIT: '关键词表最多 1,500 行。',
  FILE_LIMIT: '单个 CSV 文件不能超过 2 MiB。', PAGE_HEADER: '页面文件的表头需要 url 列。',
  MISSING_HEADER: '关键词文件的表头需要 keyword 或「关键词」列。', DUPLICATE_HEADER: '同一字段存在重复列。',
  INVALID_CSV: 'CSV 的引号或字段格式无效。', INVALID_FILE: '请选择 CSV 文件。'
};
const methods = {
  topics: '关键词按意图、语言、市场和词项重合度分组。竞品样本可支持选题，优先补充、更新或合并现有页。',
  sites: '只统计导入样本中的页面和关键词覆盖。样本之外的站点覆盖未知。',
  duplicates: '同语言和市场中，正文词对 Jaccard 相似度至少 78% 才进入候选。请人工检查是否确需合并。',
  links: '为清单内没有已知入链的页面寻找同站点、同语言及市场的相关来源页。',
  variants: '根据自有页面清单中的 translation_key 对应同一内容的不同语言版本。',
  noInbound: '只依据导入的 links 字段。未提供全量链接时，不能判断页面是否无入链。'
};

function node(tag, text) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
}
const status = message => { ui('status').textContent = message; };
const showScore = value => Math.round(value * 100) + '%';

export function receiveStrategyKeywords(rows) {
  workbenchKeywords = rows;
  ui('workbench-label').textContent = '使用工作台转入的 ' + rows.length + ' 个关键词（含已映射目标页）';
  ui('workbench-option').hidden = false;
  ui('workbench').checked = true;
}

ui('keywords').addEventListener('change', () => {
  if (ui('keywords').files.length) ui('workbench').checked = false;
});

function rowsFor(view) {
  if (view === 'sites') return plan.sites.map(row => [row.host, row.pages, row.locales.join(' · '), row.keywords]);
  if (view === 'duplicates') return plan.duplicates.map(row => [row.first, row.second, showScore(row.score)]);
  if (view === 'links') return plan.links.suggestions.map(row => [row.from, row.to, showScore(row.score)]);
  if (view === 'variants') return plan.variants.flatMap(group =>
    group.pages.map(row => [group.key, row.language, row.country, row.url]));
  if (view === 'noInbound') return plan.links.noInbound.map(url => [url]);
  return plan.topics.map(row => [row.id, row.keyword, [row.language, row.country].filter(Boolean).join(' / '),
    labels[row.intent], labels[row.action], labels[row.pageType], row.priority, row.covered + ' / ' + row.keywords.length,
    row.domains.length, edits.get(row.id)?.target ?? row.target, row]);
}
const headers = {
  topics: ['主题', '代表词', '语言 / 市场', '意图', '建议', '页面类型', '优先级', '自有覆盖词', '竞品域名数', '目标页面', '简报'],
  sites: ['域名', '样本页面', '语言 / 市场', '样本关键词'],
  duplicates: ['页面 A', '页面 B', '词对相似度'],
  links: ['建议链接来源', '目标页面', '词项相似度'],
  noInbound: ['清单内无入链页面'], variants: ['版本组', '语言', '市场', '页面']
};

function render() {
  const view = ui('view').value;
  const search = ui('search').value.trim().toLowerCase();
  const rows = rowsFor(view).filter(row => row.some(value => {
    if (value && typeof value === 'object') return value.keywords.some(keyword => keyword.toLowerCase().includes(search));
    return String(value).toLowerCase().includes(search);
  }));
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  page = Math.min(page, pages - 1);
  ui('prev').disabled = page === 0;
  ui('next').disabled = page === pages - 1;
  ui('page-count').textContent = (page + 1) + ' / ' + pages + ' · ' + rows.length + ' 行';
  ui('method').textContent = methods[view];
  if (!rows.length) {
    ui('table').replaceChildren(node('p', '没有符合条件的分析结果。'));
    return;
  }
  const table = node('table');
  table.setAttribute('aria-label', ui('view').selectedOptions[0].textContent);
  const head = table.createTHead().insertRow();
  for (const title of headers[view]) {
    const cell = node('th', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows.slice(page * pageSize, (page + 1) * pageSize)) {
    const line = body.insertRow();
    for (const value of row) {
      const cell = line.insertCell();
      if (value && typeof value === 'object') {
        const action = node('button', '查看简报');
        action.className = 'btn btn-ghost btn-sm';
        action.type = 'button';
        action.addEventListener('click', () => showBrief(value));
        cell.append(action);
      } else cell.textContent = value === '' ? '—' : value;
    }
  }
  ui('table').replaceChildren(table);
}

function updateBrief() {
  const target = ui('target').value;
  const angle = ui('angle').value.trim();
  edits.set(topic.id, { target, angle });
  brief = makeBrief(topic, plan.type, { target, angle });
  ui('brief').textContent = brief;
  render();
}

function showBrief(value) {
  topic = value;
  const edit = edits.get(topic.id);
  const target = ui('target');
  target.replaceChildren(new Option('待定 · ' + labels[topic.action], ''));
  for (const row of plan.ownPages.filter(row => row.language === topic.language && row.country === topic.country)) {
    target.append(new Option(row.url, row.url));
  }
  const current = edit?.target ?? topic.target;
  if (current && !Array.from(target.options).some(option => option.value === current)) {
    target.append(new Option('已映射 · ' + current, current));
  }
  target.value = current;
  ui('angle').value = edit?.angle ?? '';
  ui('evidence').textContent = topic.id + ' · ' + topic.keyword + ' · 竞品样本 ' + topic.competitorPages.length +
    ' 页 · 重合自有页面 ' + topic.ownPages.length + ' 页 · ' + (topic.stale == null ? '暂无更新日期' : '距上次更新 ' + topic.stale + ' 天');
  ui('detail').hidden = false;
  updateBrief();
  ui('detail-heading').focus();
}

ui('input').addEventListener('submit', async event => {
  event.preventDefault();
  const run = ui('run');
  run.disabled = true;
  status('正在读取本地文件…');
  try {
    const supplied = ui('workbench').checked ? workbenchKeywords : null;
    const [ownRows, competitorRows, keywordRows] = await Promise.all(
      ['own','rivals','keywords'].map(key => readStrategyCsv(key === 'keywords' && supplied ? null : ui(key).files[0]))
    );
    plan = planContent({
      ownRows: pageRecords(ownRows), competitorRows: pageRecords(competitorRows),
      keywords: supplied ?? (keywordRows.length ? records(keywordRows) : []), type: ui('type').value,
      language: ui('language').value, country: ui('country').value.toUpperCase()
    });
    page = 0;
    topic = null;
    edits.clear();
    ui('detail').hidden = true;
    ui('results').hidden = false;
    ui('search').value = '';
    ui('view').value = 'topics';
    render();
    status('自有页面 ' + plan.ownCount + ' · 竞品页面 ' + plan.rivalCount + ' · 主题 ' + plan.topics.length +
      ' · 跳过 ' + plan.skipped + ' 行' + (plan.limited ? ' · 分析使用前 1,500 条关键词记录' : ''));
  } catch (error) {
    status(errors[error.message] ?? '无法读取清单。请检查 CSV 编码和表头。');
  } finally { run.disabled = false; }
});
ui('template').addEventListener('click', () => dlCsv(PAGE_COLUMNS.map(csvCell).join(',') + '\r\n', 'seo-content-inventory.csv'));
ui('view').addEventListener('change', () => { page = 0; render(); });
ui('search').addEventListener('input', () => { page = 0; render(); });
ui('prev').addEventListener('click', () => { page--; render(); });
ui('next').addEventListener('click', () => { page++; render(); });
ui('brief-form').addEventListener('submit', event => { event.preventDefault(); updateBrief(); });
ui('download').addEventListener('click', () => download(brief, 'seo-content-brief.md', 'text/markdown;charset=utf-8'));
ui('export').addEventListener('click', () => {
  const saved = { ...plan, topics: plan.topics.map(row => ({ ...row, ...edits.get(row.id) })) };
  download(JSON.stringify(saved, null, 2), 'seo-content-strategy.json', 'application/json');
});
