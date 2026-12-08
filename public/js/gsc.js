import { apiFetch } from './api.js';
import { csvCell, dlCsv } from './ui.js';

const field = id => document.getElementById('gsc-' + id);
const endpoint = '/api/gsc/';
const resultSize = 25;
const metrics = ['点击', '曝光', 'CTR', '平均排名'];
const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const rate = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 });
const cell = value => value == null || value === '' ? '—' : typeof value === 'number' ? format.format(value) : value;
const metricValues = row => [row.clicks, row.impressions, row.ctr == null ? null : rate.format(row.ctr), row.position];
let report;
let focusedReport;
let reportParams;
let page = 0;
let busy = false;

function node(tag, text) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
}
const status = text => { field('status').textContent = text; };
const get = (action, params) => apiFetch('GET', endpoint + action + (params ? '?' + params : ''));
const post = (action, params, input) => apiFetch('POST', endpoint + action + (params ? '?' + params : ''), input ?? {});

async function run(operation) {
  if (busy) return;
  busy = true;
  field('controls').disabled = true;
  field('connect').disabled = field('disconnect').disabled = true;
  status('正在处理，请稍候…');
  try { await operation(); }
  catch (error) { status(error.message); }
  finally {
    busy = false;
    field('controls').disabled = false;
    field('connect').disabled = field('disconnect').disabled = false;
  }
}

function resetReport() {
  report = focusedReport = reportParams = null;
  page = 0;
  field('results').hidden = true;
  field('export').disabled = true;
  field('details').hidden = true;
  field('details').replaceChildren();
}

async function connection() {
  field('controls').hidden = true;
  field('connect').hidden = true;
  field('disconnect').hidden = true;
  const { configured, connected } = await get('status');
  field('connect').hidden = !configured;
  field('disconnect').hidden = !configured || !connected;
  field('connect').textContent = connected ? '重新连接 Google' : '连接 Google';
  field('controls').hidden = true;
  if (!configured) return status('管理员尚未配置 Search Console OAuth。');
  if (!connected) return status('连接 Google 账号后可读取获授权的网站。');
  const { properties } = await get('properties');
  const select = field('property');
  const selected = select.value;
  select.replaceChildren(...properties.map(property => {
    const option = node('option', property.siteUrl);
    option.value = property.siteUrl;
    return option;
  }));
  if (properties.some(item => item.siteUrl === selected)) select.value = selected;
  field('controls').hidden = !properties.length;
  status(properties.length ? '已连接 · ' + properties.length + ' 个获授权站点' : 'Google 账号没有可读取的 Search Console 站点。');
}

export function openSearchConsole() {
  if (!field('start').value) {
    const today = Date.now();
    const dateAt = days => new Date(today - days * 86400000).toISOString().slice(0, 10);
    field('start').value = dateAt(30);
    field('end').value = dateAt(3);
    field('start').max = field('end').max = dateAt(0);
  }
  const initial = new URL(location.href).searchParams.get('gsc');
  const messages = { connected: 'Google 授权已完成。', declined: 'Google 授权已取消。', invalid: '授权链接已过期或已使用，请重新连接。', failed: 'Google 授权未完成，请检查 OAuth 配置或再试。' };
  if (initial) history.replaceState(null, '', '/#search-console');
  run(async () => {
    await connection();
    if (messages[initial]) status(messages[initial] + ' ' + field('status').textContent);
  });
}

function table(headers, rows) {
  if (!rows.length) return node('p', '没有符合条件的数据。');
  const output = node('table');
  const header = output.createTHead().insertRow();
  for (const title of headers) {
    const th = node('th', title);
    th.scope = 'col';
    header.append(th);
  }
  const body = output.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of row) {
      const td = line.insertCell();
      if (value instanceof Node) td.append(value);
      else td.textContent = cell(value);
    }
  }
  return output;
}

function drawTrend(rows) {
  const canvas = field('chart');
  const context = canvas.getContext('2d');
  const css = getComputedStyle(canvas);
  const key = field('chart-metric').value;
  const points = rows.filter(row => Number.isFinite(row[key]));
  canvas.hidden = points.length < 2;
  if (canvas.hidden) return;
  const day = row => Date.parse(row.key);
  const minimumTime = day(points[0]);
  const span = day(points.at(-1)) - minimumTime || 1;
  const low = Math.min(...points.map(row => row[key]));
  const high = Math.max(...points.map(row => row[key]));
  const padding = 22;
  const width = canvas.width - padding * 2;
  const height = canvas.height - padding * 2;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = css.getPropertyValue('--border2').trim();
  for (let tick = 0; tick <= 4; tick++) {
    const y = padding + height * tick / 4;
    context.beginPath();
    context.moveTo(padding, y);
    context.lineTo(padding + width, y);
    context.stroke();
  }
  context.beginPath();
  context.lineWidth = 2;
  context.strokeStyle = css.getPropertyValue('--accent').trim();
  points.forEach((row, index) => {
    const x = padding + width * (day(row) - minimumTime) / span;
    const fraction = high === low ? 0.5 : (row[key] - low) / (high - low);
    const y = padding + height * (key === 'position' ? fraction : 1 - fraction);
    if (index) context.lineTo(x, y);
    else context.moveTo(x, y);
  });
  context.stroke();
  context.lineWidth = 1;
}

function reportView() {
  const selected = focusedReport ? 'trend' : field('view').value;
  const current = focusedReport ?? report;
  const rows = selected === 'trend' ? current.trend : report[selected];
  const primary = selected === 'trend' ? '日期' : ['pages','declines'].includes(selected) ? '页面' : '搜索词';
  const headings = selected === 'overlaps' ? ['搜索词', '主要页面', '重叠页面', '合计曝光', '次要页面曝光占比']
    : [primary, ...metrics, ...(selected === 'declines' ? ['前期点击', '减少点击'] : [])];
  return { selected, current, rows, headings };
}

function reportRow(selected, row, percent) {
  if (selected === 'overlaps') {
    return [row.query, row.primary_page.page_url, row.competing_page.page_url,
      row.total_impressions, percent(row.competing_page.impression_share)];
  }
  const values = [row.key, row.clicks, row.impressions, percent(row.ctr), row.position];
  if (selected === 'declines') values.push(row.previousClicks, row.lostClicks);
  return values;
}

function showReport() {
  if (!report) return;
  const { selected, current, rows, headings } = reportView();
  field('view').disabled = Boolean(focusedReport);
  field('unfocus').hidden = !focusedReport;
  field('export').disabled = !rows.length;
  const numberOfPages = Math.max(1, Math.ceil(rows.length / resultSize));
  page = Math.min(page, numberOfPages - 1);
  const canFocus = selected !== 'trend' && selected !== 'overlaps';
  const visible = rows.slice(page * resultSize, (page + 1) * resultSize).map(row => {
    const values = reportRow(selected, row, value => value == null ? null : rate.format(value));
    if (canFocus) {
      const button = node('button', '查看趋势');
      button.className = 'btn btn-ghost btn-sm';
      button.addEventListener('click', () => focusRow(row.key, headings[0] === '页面' ? 'page' : 'query'));
      values.push(button);
    }
    return values;
  });
  if (canFocus) headings.push('每日趋势');
  field('chart-panel').hidden = selected !== 'trend';
  if (selected === 'trend') drawTrend(current.trend);
  field('table').replaceChildren(table(headings, visible));
  field('page').textContent = (page + 1) + ' / ' + numberOfPages + ' · ' + rows.length + ' 行';
  field('prev').disabled = page === 0;
  field('next').disabled = page + 1 >= numberOfPages;
  const cards = metricValues(current.totals).map((value, index) => {
    const card = node('div');
    card.className = 'metric-card';
    const title = node('p', metrics[index]);
    title.className = 'metric-label';
    const score = node('p', cell(value));
    score.className = 'metric-val';
    card.append(title, score);
    return card;
  });
  field('metrics').replaceChildren(...cards);
  const { coverage } = report;
  field('coverage').textContent = focusedReport ? '精确筛选 · ' + focusedReport.focus :
    reportParams.get('property') + ' · ' + reportParams.get('start') + ' 至 ' + reportParams.get('end') +
    ' · 返回 ' + coverage.queryRows + ' 条关键词、' + coverage.pageRows + ' 个页面和 ' + coverage.pairRows +
    ' 条关键词–页面记录。下降对照期 ' + report.previous.startDate + ' 至 ' + report.previous.endDate + '。';
  field('results').hidden = false;
}

function propertyParams() { return new URLSearchParams({ property: field('property').value }); }
function focusRow(key, kind) {
  run(async () => {
    const params = new URLSearchParams(reportParams);
    params.set('focus', key);
    params.set('kind', kind);
    focusedReport = { ...await get('report', params), focus: key, kind };
    page = 0;
    showReport();
    status('已读取每日趋势。');
  });
}

field('connect').addEventListener('click', () => run(async () => {
  const result = await post('connect');
  const target = new URL(result.url);
  if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth') throw new Error('Google 授权地址无效');
  location.assign(target.href);
}));
field('disconnect').addEventListener('click', () => {
  if (!confirm('断开此账号的 Search Console 连接并撤销授权？')) return;
  run(async () => {
    await post('disconnect');
    resetReport();
    await connection();
  });
});
field('property').addEventListener('change', resetReport);
field('report-form').addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const params = propertyParams();
    for (const key of ['start','end','country','device']) params.set(key, field(key).value);
    const latest = await get('report', params);
    resetReport();
    report = latest;
    reportParams = params;
    field('view').value = 'trend';
    showReport();
    status('报告已加载。');
  });
});
field('export').addEventListener('click', () => {
  if (!report) return;
  const { selected, rows, headings, current } = reportView();
  if (!rows.length) return;
  const viewName = focusedReport ? '精确筛选 · 每日趋势' : field('view').selectedOptions[0].textContent;
  const filters = [current.source ?? report.source ?? 'Google Search Console', reportParams.get('property'),
    reportParams.get('start'), reportParams.get('end'), reportParams.get('country'), reportParams.get('device'),
    viewName, focusedReport?.kind, focusedReport?.focus];
  const metadata = ['来源', '站点', '开始日期', '结束日期', '国家', '设备', '报告视图', '精确筛选维度', '精确筛选值'];
  if (selected === 'declines') {
    metadata.push('对照期开始日期', '对照期结束日期');
    filters.push(report.previous.startDate, report.previous.endDate);
  }
  const columns = headings.map(name => /CTR|占比/u.test(name) ? name + ' (%)' : name);
  const values = [[...metadata, ...columns], ...rows.map(row =>
    [...filters, ...reportRow(selected, row, value => value == null ? null : value * 100)])];
  dlCsv(values.map(row => row.map(csvCell).join(',')).join('\r\n'),
    `gsc-${focusedReport?.kind ?? selected}-${reportParams.get('start')}-${reportParams.get('end')}.csv`);
});
field('chart-metric').addEventListener('change', showReport);
field('view').addEventListener('change', () => { page = 0; showReport(); });
field('unfocus').addEventListener('click', () => { focusedReport = null; page = 0; showReport(); });
field('prev').addEventListener('click', () => { page--; showReport(); });
field('next').addEventListener('click', () => { page++; showReport(); });

function showDetails(title, headers, rows) {
  const container = field('details');
  const wrap = node('div');
  wrap.className = 'table-wrap';
  wrap.append(table(headers, rows));
  container.replaceChildren(node('h2', title), wrap);
  container.hidden = false;
}

field('sitemaps').addEventListener('click', () => run(async () => {
  const result = await get('sitemaps', propertyParams());
  showDetails('站点地图', ['地址','提交时间','最近下载','待处理','警告','错误'], result.sitemaps.map(item =>
    [item.path, item.lastSubmitted, item.lastDownloaded, item.isPending ? '是' : '否', item.warnings, item.errors]));
  status('站点地图已加载。');
}));
field('inspect-form').addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const result = await post('inspect', propertyParams(), { url: field('inspection-url').value });
    const index = result.inspection?.indexStatusResult;
    showDetails('URL 索引检查', ['字段','Google 返回值'], index ? [
      ['索引状态', index.coverageState], ['判定', index.verdict], ['上次抓取', index.lastCrawlTime],
      ['Google 选定规范 URL', index.googleCanonical], ['页面声明规范 URL', index.userCanonical],
      ['抓取状态', index.pageFetchState], ['Robots 状态', index.robotsTxtState]
    ] : []);
    status('URL 检查已完成。');
  });
});
