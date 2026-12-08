import { csvCell, dlCsv, download } from '../ui.js';
import { OBSERVATION_COLUMNS, annotateObservations, brandProfiles, list, normalizeObservations, summarize } from './observations.js';
import { EVIDENCE_COLUMNS, evidenceReview, recommendations, SCORE_VERSION } from './evidence.js';
import { geoCsv } from './files.js';

const field = id => document.getElementById('geo-' + id);
const status = message => { field('status').textContent = message; };
const size = 25;
let state = null;
let page = 0;
const percentage = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const rate = value => value == null ? '未采集' : percentage.format(value);
const node = (tag, text) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
};

const captures = { captured: '已完整记录', partial: '部分记录', unknown: '未采集' };
const checks = { author: '署名', date: '更新日期', evidence: '证据链接', schema: '结构化数据', entities: '实体覆盖' };
const schema = { recognized: '识别到 Schema.org 类型声明', review: 'JSON 可解析，需核对类型或上下文',
  invalid: 'JSON-LD 格式无效', missing: '未提供 JSON-LD', limit: '超出检查范围' };
const advice = { sample: '补采回答或引用，分别核对样本分母。',
  competitor: '复查只提及竞品的回答，核对问题意图与品牌覆盖。',
  page: '核对该样本页面缺少的证据项，并补充可复查资料。',
  missingPage: '导入这些已被引用的自有页面的证据快照。' };
const errors = {
  INVALID_BRAND: '请填写有效的品牌名和域名。每行竞品也需要品牌名和域名。',
  DUPLICATE_BRAND: '品牌别名重复，或所选品牌域名范围重叠。',
  BRAND_LIMIT: '最多添加 10 个竞品。', ROW_LIMIT: '最多导入 1,500 条回答样本。',
  PAGE_LIMIT: '最多导入 300 个页面快照。', FILE_LIMIT: '单个 CSV 文件不能超过 2 MiB。',
  INVALID_MANUAL: '请填写 AI 平台、两位市场代码、回答语言、采集日期和原始提问，再提供回答或记录引用。',
  INVALID_FILE: '请选择 CSV 文件。', SAMPLE_HEADER: '样本表需含 engine、prompt、market、language 和 observed_at。',
  PAGE_HEADER: '页面证据表需要 url 列。', DUPLICATE_HEADER: '文件中存在重复字段。',
  INVALID_CSV: 'CSV 引号或字段格式无效。'
};

function filters() {
  return Object.fromEntries(['engine','market','language','start','end','search'].map(key => [key, field(key).value]));
}

function report() {
  const settings = filters();
  const query = settings.search.trim().toLowerCase();
  const observations = state.observations.filter(row =>
    (!query || [row.id, row.prompt, row.source].some(value => value.toLowerCase().includes(query))) &&
    ['engine','market','language'].every(key => !settings[key] || row[key] === settings[key]) &&
    (!settings.start || row.observedAt.slice(0, 10) >= settings.start) &&
    (!settings.end || row.observedAt.slice(0, 10) <= settings.end));
  const measured = summarize(observations, state.brands);
  return { filters: settings, brands: state.brands, observed: { ...measured, observations },
    ruleAssessment: { version: SCORE_VERSION, pages: state.pages },
    recommendations: recommendations(observations, measured.comparison, state.pages) };
}

function detail(title, lines) {
  field('detail-heading').textContent = title;
  field('detail-body').textContent = lines.join('\n\n');
  field('detail').hidden = false;
  field('detail-heading').focus();
}

function detailButton(action) {
  const button = node('button', '查看详情');
  button.type = 'button';
  button.className = 'btn btn-ghost btn-sm';
  button.addEventListener('click', action);
  return button;
}

function openSample(row) {
  detail(row.id + ' · ' + row.engine, [
    [row.observedAt, row.market, row.language, row.source || '未提供样本出处'].join(' · '),
    '问题：' + row.prompt, '回答：' + (row.answer || '未采集'),
    '引用覆盖：' + captures[row.citationCoverage],
    row.citations.map(citation => citation.url).join('\n') || '无已导入引用记录',
    '已匹配实体：' + (row.entities.join('、') || '无')
  ]);
}

const previewList = values => values.slice(0, 12).join('、') + (values.length > 12 ? ' 等 ' + values.length + ' 项' : '');

function rowsFor(view, result) {
  const { observed, ruleAssessment } = result;
  if (view === 'comparison') return observed.comparison.map(row => [row.brand, row.mentions + ' / ' + row.answerSamples,
    rate(row.mentionRate), row.capturedCitationHits + ' / ' + row.citationSamples, rate(row.citationRate), row.citationObservations]);
  if (view === 'samples') return observed.observations.map(row => [row.id, row.engine, row.market, row.language, row.observedAt,
    row.prompt, row.answer ? row.mentions.map(id => state.brands[id].name).join('、') || '未提及' : '未采集',
    captures[row.citationCoverage], row.citations.length, detailButton(() => openSample(row))]);
  if (view === 'sources') return observed.sources.map(row => [row.domain, row.url,
    row.brand == null ? '其他来源' : state.brands[row.brand].name, row.samples.length, previewList(row.samples)]);
  if (view === 'trend') {
    const byDay = new Map();
    for (const row of observed.observations) {
      const date = row.observedAt.slice(0, 10);
      if (!byDay.has(date)) byDay.set(date, []);
      byDay.get(date).push(row);
    }
    return [...byDay].sort(([a],[b]) => a.localeCompare(b)).map(([date, samples]) => {
      const own = summarize(samples, state.brands).comparison[0];
      return [date, samples.length, own.mentions + ' / ' + own.answerSamples,
        own.capturedCitationHits + ' / ' + own.citationSamples];
    });
  }
  if (view === 'evidence') return ruleAssessment.pages.map(row => [row.url, row.title, row.score + ' / 100',
    schema[row.structured.status], row.found.join('、'), row.missing.join('、'),
    detailButton(() => detail('规则评分 · ' + row.scoreVersion, [
      row.url, row.checks.map(check => checks[check.key] + '：' + (check.pass ? '已提供' : '待核对')).join('\n'),
      '署名：' + (row.author || '—'), '日期：' + (row.updated || '—'),
      '页面提供的证据链接：\n' + (row.references.join('\n') || '—'),
      '识别到的声明类型：' + (row.structured.types.join('、') || '—')
    ]))]);
  return result.recommendations.map(row => [advice[row.key], row.url ?? '',
    row.key === 'page' ? row.evidence.map(key => checks[key]).join('、') : previewList(row.evidence)]);
}

const headings = {
  comparison: ['品牌', '提及 / 回答样本', '样本提及率', '引用 / 完整引用样本', '样本引用率', '全部已见引用样本'],
  samples: ['样本', '平台', '市场', '语言', '采集时间', '问题', '品牌提及', '引用覆盖', '记录的引用', '详情'],
  sources: ['域名', '引用 URL', '归属', '样本数', '对应样本'],
  trend: ['采集日', '样本量', '自有品牌提及 / 回答样本', '自有域引用 / 完整引用样本'],
  evidence: ['页面', '标题', '规则评分', '结构化数据', '实体匹配', '缺少术语', '详情'],
  recommendations: ['排查建议', '关联页面', '依据']
};

function render() {
  const result = report();
  const view = field('view').value;
  const rows = rowsFor(view, result);
  const last = Math.max(1, Math.ceil(rows.length / size));
  page = Math.min(page, last - 1);
  field('prev').disabled = page === 0;
  field('next').disabled = page === last - 1;
  field('count').textContent = (page + 1) + ' / ' + last + ' · ' + rows.length + ' 行';
  field('method').textContent = view === 'evidence'
    ? '页面快照规则 ' + SCORE_VERSION + '；只检查证据字段和类型声明，未验证事实、链接或 Google 富媒体资格。'
    : view === 'recommendations' ? '规则建议用于人工排查。页面快照评分不受回答筛选条件影响。'
    : '筛选后共 ' + result.observed.samples + ' 个样本，含回答 ' + result.observed.answerSamples +
      ' 个，完整引用记录 ' + result.observed.citationSamples + ' 个。部分引用会显示，但不纳入引用率分母。';
  const container = field('table');
  if (!rows.length) { container.replaceChildren(node('p', '当前没有符合条件的数据。')); return; }
  const table = node('table');
  table.setAttribute('aria-label', field('view').selectedOptions[0].textContent);
  const header = table.createTHead().insertRow();
  for (const label of headings[view]) {
    const th = node('th', label);
    th.scope = 'col';
    header.append(th);
  }
  const body = table.createTBody();
  for (const row of rows.slice(page * size, (page + 1) * size)) {
    const tr = body.insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value === '' ? '—' : value;
    }
  }
  container.replaceChildren(table);
}

function resets() {
  for (const key of ['engine','market','language']) {
    const values = [...new Set(state.observations.map(row => row[key]))].sort();
    field(key).replaceChildren(new Option('全部', ''), ...values.map(value => new Option(value, value)));
  }
  field('view').value = state.observations.length ? 'comparison' : 'evidence';
  field('start').value = field('end').value = field('search').value = '';
  field('detail').hidden = true;
  page = 0;
}

function manualObservation() {
  if (!field('manual').open) return null;
  const row = Object.fromEntries(OBSERVATION_COLUMNS.map(key => [key, field('manual-' + key).value.trim()]));
  if (!Object.entries(row).some(([key, value]) => key === 'citations_status' ? value !== 'unknown' : value)) return null;
  if (!normalizeObservations([row]).rows.length) throw new Error('INVALID_MANUAL');
  return row;
}

field('form').addEventListener('submit', async event => {
  event.preventDefault();
  const run = field('run');
  run.disabled = true;
  status('正在读取导入数据…');
  try {
    const competitors = field('competitors').value.split(/\r?\n/u).filter(line => line.trim()).map(line => {
      const [name, domain, ...aliases] = line.split('|');
      return { name, domain, aliases: aliases.join('|') };
    });
    const brands = brandProfiles({ name: field('brand').value, domain: field('domain').value, aliases: field('aliases').value }, competitors);
    const entities = list(field('entities').value);
    const [sampleRows, pageRows] = await Promise.all(['samples','evidence'].map(kind => geoCsv(field(kind).files[0], kind)));
    const manual = manualObservation();
    const samples = normalizeObservations(manual ? [...sampleRows, manual] : sampleRows);
    const evidence = evidenceReview(pageRows, brands[0].domain, entities);
    if (!samples.rows.length && !evidence.pages.length) {
      status('没有可用数据。跳过 ' + samples.skipped + ' 条样本、' + evidence.skipped + ' 个页面，请检查日期、国家、语言及品牌域名。');
      return;
    }
    state = { brands, observations: annotateObservations(samples.rows, brands, entities), pages: evidence.pages };
    resets();
    field('results').hidden = false;
    render();
    status(state.observations.length + ' 个样本 · ' + state.pages.length + ' 个页面 · 去重 ' + samples.duplicates +
      ' 条 · 跳过 ' + (samples.skipped + evidence.skipped) + ' 行 · 略过无效引用 URL ' + samples.ignoredUrls + ' 条');
  } catch (error) { status(errors[error.message] ?? '读取失败，请确认文件的编码及格式。'); }
  finally { run.disabled = false; }
});

field('sample-template').addEventListener('click', () => dlCsv(OBSERVATION_COLUMNS.map(csvCell).join(',') + '\r\n', 'geo-observations.csv'));
field('evidence-template').addEventListener('click', () => dlCsv(EVIDENCE_COLUMNS.map(csvCell).join(',') + '\r\n', 'geo-page-evidence.csv'));
for (const id of ['view','engine','market','language','start','end']) field(id).addEventListener('change', () => {
  field('detail').hidden = true;
  page = 0;
  render();
});
field('search').addEventListener('input', () => { field('detail').hidden = true; page = 0; render(); });
field('prev').addEventListener('click', () => { page--; render(); });
field('next').addEventListener('click', () => { page++; render(); });
field('export').addEventListener('click', () => download(JSON.stringify(report(), null, 2), 'geo-report.json', 'application/json'));
