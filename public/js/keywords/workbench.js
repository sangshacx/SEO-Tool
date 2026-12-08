import { analyze, columns, frequency, MAX_ROWS, normalizeRows, validPage } from './analysis.js';
import { coverageChecklist, coverageFields, normalizeCoverageUrl, sortChecklists } from './coverage.js';
import { importFile, makeXlsx } from './files.js';
import { csvCell, dlCsv, download } from '../ui.js';

const rowLimit = MAX_ROWS.toLocaleString('en-US');
const zh = {
  title:'关键词工作台', interface:'界面语言', intro:`文件留在浏览器。支持 UTF-8 或带 BOM 的 UTF-16 CSV，以及 XLSX 第一张工作表，每次最多 ${rowLimit} 行。`,
  file:'导入 CSV / XLSX', template:'下载 CSV 模板', defaultLanguage:'默认关键词语言', auto:'自动分词', paste:'或粘贴关键词，每行一个',
  analyze:'分析粘贴的关键词', view:'视图', keywords:'关键词', frequency:'词频', search:'搜索词、市场、页面或分组',
  intent:'意图', all:'全部', transactional:'交易', commercial:'商业调研', informational:'信息', navigational:'导航', unknown:'未判定',
  sort:'排序', inputOrder:'导入顺序', alphabetical:'关键词', volume:'搜索量', tailOnly:'只看长尾候选', destination:'目标页面',
  assign:'映射选中行', csv:'导出 CSV', xlsx:'导出 XLSX', prev:'上一页', next:'下一页',
  method:'主题按词项重合度分组。SERP 按导入的前十条 URL 分组。意图和商业价值是规则估算，长尾候选为至少四个词项。导出包含当前筛选结果。',
  keyword:'关键词', country:'国家', language:'语言', value:'商业价值', tail:'长尾候选', topic:'主题', serpGroup:'SERP 组',
  source:'来源', date:'查询日期', page:'目标页面', high:'高', medium:'中', low:'低', yes:'是', no:'否',
  phrase:'词项', count:'出现次数', keywordCount:'覆盖关键词', select:'选择', selectPage:'全选当前页',
  empty:'没有匹配结果。', EMPTY:'没有可用的关键词。', MISSING_HEADER:'首行需要 keyword 或 关键词 列。',
  DUPLICATE_HEADER:'同一个字段有重复的列名。', INVALID_CSV:'CSV 格式或引号不正确。', ROW_LIMIT:`每次最多处理 ${rowLimit} 行。`, FILE_LIMIT:'文件过大或压缩后展开量超限。',
  INVALID_XLSX:'无法读取 XLSX 第一张工作表。', INVALID_FILE:'请选择 CSV 或 XLSX。', error:'文件处理失败。请确认编码和文件格式。',
  importing: '正在读取文件…',
  sendStrategy:'将筛选词转入内容策略', coverage:'页面关键词覆盖检查', coverageHelp:'输入完整网址即可检查。可选择已映射的页面；留空则检查勾选的关键词，未勾选时使用当前筛选结果。',
  titleTag:'页面标题（Title）', description:'Meta 描述', headings:'H1–H3（每行一个）', body:'页面正文',
  pageUrl:'公开页面 URL', fetchCoverage:'读取页面并检查', manualCoverage:'手动检查页面稿件',
  coverageFetching:'正在读取页面…', coverageRequestError:message => message, coverageFetchError:'无法读取公开页面，请确认网址可直接访问，或使用手动检查。',
  coverageUrlMissing:'请输入要检查的网址。', coverageUrlInvalid:'无法识别为公开 HTTPS 网址。请检查拼写，或从浏览器地址栏复制。', coverageNoKeywords:'没有可检查的关键词，请调整筛选条件。', coverageSource:url => '已读取页面：' + url,
  checkCoverage:'检查覆盖', mappedPageOptional:'已映射的目标页面（选填）', choosePage:'使用勾选或筛选的关键词', coverageInput:'请选择目标页面，并至少填写一项页面内容。',
  saveCoverage:'保存本次检查', historyStorage:'最近 50 次记录保存在当前浏览器，仅保存目标页面、摘要及比较所需的指纹。',
  coverageHistory:'覆盖检查历史', checkedAt:'检查时间', checkedTotal:'已查关键词', checkedHits:'命中关键词', coverageChange:'较上次可比记录',
  noComparable:'暂无可比记录', coverageSaved:'已保存本次检查。', coverageSaveFailed:'无法保存本次检查，请确认浏览器允许本地存储。',
  batchCoverage:'批量检查已映射页面', batchSite:'站点网址（相对路径需要）', batchCoverageRun:'开始批量检查',
  batchCoverageHelp:'检查当前筛选结果中已映射的页面，每批最多 10 页。完整网址直接使用；相对路径会拼接站点网址。',
  batchMissing:'当前筛选结果中没有已映射的页面。', batchLimit:'本批超过 10 页。请在关键词视图按目标页面或关键词缩小范围。',
  batchNeedsSite:'有相对路径，请填写站点的完整 HTTPS 网址。所有目标均须使用 HTTPS。',
  batchProgress:(done, total) => `正在检查页面 · ${done} / ${total}`,
  batchDone:(ok, failed) => `批量检查完成 · ${ok} 页已读取 · ${failed} 页未读取。可导出当前清单。`,
  priorityFailed:'读取失败', fetchFailed:'未取得可检查的公开页面内容。请核对网址或改用手动检查。',
  actionOnly:'只看待复核项', priority:'检查顺序', action:'建议操作', url:'实际读取 URL', checkedAt:'检查时间（UTC）',
  priorityGap:'1 · 优先核对', priorityTitle:'2 · 核对标题', priorityEvidence:'3 · 补充证据', priorityKeep:'已覆盖',
  coverageGap:'标题和正文未见该词组。先确认产品与搜索意图是否匹配，再补充具体规格或用途。',
  reviewTitle:'描述或正文已命中。核对 Title 或 H1–H3 是否清楚说明这类产品或用途。',
  checkEvidence:'页面字段或词项不足。先核对页面内容，再决定是否修改。',
  keepCoverage:'Title 或 H1–H3 已命中。保持表述自然，无需刻意重复。',
  checklistMethod:'检查顺序依据词组在已提供字段中的命中位置。建议供人工复核，导出包含当前清单。',
  hit:'命中', absent:'未命中', unchecked:'未提供',
  coverageDone:(hits, total) => `已检查 ${total} 个关键词，${hits} 个在至少一项已提供的内容中命中。`,
  mappingSelection:'请先勾选要映射的关键词。', mappingPath:'请输入站内路径（以 / 开头）或完整的 HTTP(S) URL。', imported:(rows, duplicates, incomplete, skipped) =>
    rows + ' 个关键词 · 去重 ' + duplicates + ' 行 · 未采用 ' + incomplete + ' 个缺少出处或无效的指标 · 跳过 ' + skipped + ' 行',
  mapped: count => '已更新 ' + count + ' 个关键词的目标页面。'
};
const en = {
  title:'Keyword Workbench', interface:'Interface language', intro:`Files stay in your browser. Import UTF-8 or BOM-marked UTF-16 CSV, or the first XLSX sheet, up to ${rowLimit} rows.`,
  file:'Import CSV / XLSX', template:'Download CSV template', defaultLanguage:'Default keyword language', auto:'Automatic segmentation',
  paste:'Or paste one keyword per line', analyze:'Analyze pasted keywords', view:'View', keywords:'Keywords', frequency:'Word frequency',
  search:'Search terms, markets, pages or groups', intent:'Intent', all:'All', transactional:'Transactional', commercial:'Commercial research',
  informational:'Informational', navigational:'Navigational', unknown:'Unclassified', sort:'Sort', inputOrder:'Import order', alphabetical:'Keyword',
  volume:'Search volume', tailOnly:'Long-tail candidates', destination:'Target page', assign:'Map selected rows', csv:'Export CSV', xlsx:'Export XLSX',
  prev:'Previous', next:'Next', method:'Topics use token overlap. SERP groups use the first ten imported URLs. Intent and commercial value are rule-based estimates. Long-tail candidates have at least four tokens. Exports include all filtered rows.',
  keyword:'Keyword', country:'Country', language:'Language', value:'Commercial value', tail:'Long-tail candidate', topic:'Topic',
  serpGroup:'SERP group', source:'Source', date:'Query date', page:'Target page', high:'High', medium:'Medium', low:'Low', yes:'Yes', no:'No',
  phrase:'Term', count:'Occurrences', keywordCount:'Keywords covered', select:'Select', selectPage:'Select current page', empty:'No matching results.',
  EMPTY:'No usable keywords.', MISSING_HEADER:'Add a keyword column to the first row.', DUPLICATE_HEADER:'A field has duplicate column headers.', INVALID_CSV:'The CSV format or quoting is invalid.',
  ROW_LIMIT:`Limit: ${rowLimit} rows.`, FILE_LIMIT:'The file exceeds the size or expansion limit.', INVALID_XLSX:'Cannot read the first XLSX worksheet.',
  INVALID_FILE:'Select a CSV or XLSX file.', error:'Could not process the file. Check the format and encoding.',
  importing: 'Reading file…',
  sendStrategy:'Send filtered keywords to Content Strategy', coverage:'Page keyword coverage', coverageHelp:'Enter the full URL. Choose a mapped page or leave it blank to check selected keywords, or the filtered list when none are selected.',
  titleTag:'Page title (Title)', description:'Meta description', headings:'H1–H3 (one per line)', body:'Page copy',
  pageUrl:'Public page URL', fetchCoverage:'Fetch page and check', manualCoverage:'Check a draft manually',
  coverageFetching:'Reading page…', coverageRequestError:message => message, coverageFetchError:'Could not read the public page. Verify that it is publicly accessible, or use the manual check.',
  coverageUrlMissing:'Enter the page URL.', coverageUrlInvalid:'Enter a valid public HTTPS URL. Check the spelling or copy it from the browser address bar.', coverageNoKeywords:'No keywords to check. Adjust your filters.', coverageSource:url => 'Page read: ' + url,
  checkCoverage:'Check coverage', mappedPageOptional:'Mapped target page (optional)', choosePage:'Use selected or filtered keywords', coverageInput:'Choose a target page and enter at least one content field.',
  saveCoverage:'Save this check', historyStorage:'This browser keeps the latest 50 checks with the target page, summary and a fingerprint for comparison.',
  coverageHistory:'Coverage history', checkedAt:'Checked at', checkedTotal:'Keywords checked', checkedHits:'Keywords found', coverageChange:'Change from comparable check',
  noComparable:'No comparable check', coverageSaved:'Check saved.', coverageSaveFailed:'Could not save the check. Verify that browser storage is available.',
  batchCoverage:'Check mapped pages in bulk', batchSite:'Site URL (for relative paths)', batchCoverageRun:'Start batch check',
  batchCoverageHelp:'Check up to 10 mapped pages in the current filtered keyword list. Relative paths use the site URL.',
  batchMissing:'No mapped pages in the filtered list.', batchLimit:'More than 10 pages. Narrow the keyword or target page filter.',
  batchNeedsSite:'Provide the HTTPS site URL for relative paths. All targets must use HTTPS.',
  batchProgress:(done, total) => `Checking pages · ${done} / ${total}`,
  batchDone:(ok, failed) => `Batch complete · ${ok} pages read · ${failed} pages unavailable. Export the current checklist.`,
  priorityFailed:'Page unavailable', fetchFailed:'Could not read usable public page content. Check the URL or use manual review.',
  actionOnly:'Show review items only', priority:'Review order', action:'Suggested action', url:'Fetched URL', checkedAt:'Checked at (UTC)',
  priorityGap:'1 · Check coverage', priorityTitle:'2 · Review headings', priorityEvidence:'3 · Check evidence', priorityKeep:'Covered',
  coverageGap:'The phrase is missing from the title, headings and copy. Confirm search intent before adding relevant specifications or uses.',
  reviewTitle:'The description or copy contains the phrase. Review whether the title or headings clearly describe this product or use.',
  checkEvidence:'More page content or keyword evidence is needed. Review the page before making changes.',
  keepCoverage:'Found in the title or headings. Keep the wording natural and avoid unnecessary repetition.',
  checklistMethod:'Review order is based on where phrases appear in the supplied fields. Review suggestions manually. Exports include the current checklist.',
  hit:'Found', absent:'Not found', unchecked:'Not provided',
  coverageDone:(hits, total) => `Checked ${total} keywords. Found ${hits} in at least one supplied field.`,
  mappingSelection:'Select the keywords to map.', mappingPath:'Enter a site path starting with / or a full HTTP(S) URL.', imported:(rows, duplicates, incomplete, skipped) =>
    rows + ' keywords · ' + duplicates + ' duplicate rows · ' + incomplete + ' metrics omitted · ' + skipped + ' skipped rows',
  mapped: count => 'Target page updated for ' + count + ' keywords.'
};

const field = id => document.getElementById('kw-' + id);
const label = key => locale[key] ?? key;
const root = document.getElementById('page-keyword-workbench');
const PAGE_SIZE = 25;
const rowColumns = ['keyword', 'country', 'language', 'intent', 'value', 'tail', 'topic', 'serpGroup', 'volume', 'cpc', 'kd', 'source', 'date', 'page'];
let locale = zh;
let dataset = [];
let selected = new Set();
let page = 0;
let notice = null;
let mappingNotice = null;
let coverageRows = [];
let coverageNotice = null;
let currentCheck = null;
let coverageRequest = null;
let historyStatus = '';
const coverageHistoryKey = 'seo-pro.keyword-coverage-history';
const historyLimit = 50;

const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
};

function status(key, ...args) {
  showStatus(key, args);
}

function showStatus(key, args, filename = '') {
  notice = [key, args, filename];
  const message = locale[key] ?? locale.error;
  const detail = typeof message === 'function' ? message(...args) : message;
  field('analysis-status').textContent = filename ? filename + ' · ' + detail : detail;
}

function showMappingStatus(key, ...args) {
  mappingNotice = key ? [key, ...args] : null;
  const node = field('mapping-status');
  const message = key && locale[key];
  node.hidden = !key || field('mapping').hidden;
  node.textContent = typeof message === 'function' ? message(...args) : message || '';
}

function applyLanguage() {
  const english = field('ui-language').value === 'en';
  locale = english ? en : zh;
  root.lang = english ? 'en' : 'zh-CN';
  for (const node of root.querySelectorAll('[data-kw-label]')) node.textContent = label(node.dataset.kwLabel);
  const navButton = document.querySelector('[data-page="keyword-workbench"]');
  const navOption = document.querySelector('#mobile-nav option[value="keyword-workbench"]');
  navButton.textContent = navOption.textContent = locale.title;
  if (root.classList.contains('active')) document.getElementById('topbar-title').textContent = locale.title;
  if (notice) showStatus(...notice);
  if (mappingNotice) showMappingStatus(...mappingNotice);
  refreshCoveragePages();
  renderCoverageStatus();
  renderCoverageHistory();
  render();
}

function filteredRows() {
  const query = field('filter').value.normalize('NFKC').trim().toLowerCase();
  const intent = field('intent').value;
  const rows = dataset.filter(row => (!intent || row.intent === intent) && (!field('tail').checked || row.longTail) &&
    (!query || [row.keyword, row.country, row.language, row.topic, row.serpGroup, row.page].some(value =>
      value.toLowerCase().includes(query))));
  const sort = field('sort').value;
  if (sort === 'keyword') rows.sort((a, b) => a.keyword.localeCompare(b.keyword));
  else if (sort !== 'input') rows.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
  return rows;
}

export function keywordsForStrategy() {
  return filteredRows().map(row => ({ ...row, serp: row.serp.join(' | ') }));
}

function view() {
  if (field('view').value === 'coverage') {
    const rows = field('action-only').checked ? coverageRows.filter(row => row.action !== 'keepCoverage') : coverageRows;
    return { rows, keys: ['keyword', 'priority', 'action', ...coverageFields, 'country', 'language', 'page', 'url', 'checkedAt'],
      coverageView: true };
  }
  const rows = filteredRows();
  const size = Number(field('view').value);
  return size ? { rows: frequency(rows, size), keys: ['phrase', 'count', 'keywords'], frequencyView: true }
    : { rows, keys: rowColumns, frequencyView: false };
}

const priorityLabels = { fetchFailed: 'priorityFailed', coverageGap: 'priorityGap', reviewTitle: 'priorityTitle',
  checkEvidence: 'priorityEvidence', keepCoverage: 'priorityKeep' };

function heading(key) {
  if (key === 'title') return label('titleTag');
  if (key === 'keywords') return label('keywordCount');
  return ['cpc', 'kd'].includes(key) ? key.toUpperCase() : label(key);
}

function value(row, key, display) {
  if (key === 'action') return label(row.action);
  if (key === 'priority') return label(priorityLabels[row.action]);
  if (coverageFields.includes(key)) return label(row[key] === null ? 'unchecked' : row[key] ? 'hit' : 'absent');
  if (key === 'tail') return display ? label(row.longTail ? 'yes' : 'no') : row.longTail ? 'yes' : 'no';
  if (key === 'serp') return row.serp.join(' | ');
  if (display && (key === 'intent' || key === 'value')) return label(row[key]);
  return row[key];
}

function checkbox(name, checked, onChange) {
  const input = element('input');
  input.type = 'checkbox';
  input.setAttribute('aria-label', name);
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  return input;
}

function render() {
  const { rows, keys, frequencyView, coverageView } = view();
  const selectable = !frequencyView && !coverageView;
  for (const key of ['filter', 'intent', 'sort', 'tail']) field(key).disabled = Boolean(coverageView);
  field('mapping').hidden = !selectable;
  field('action-filter').hidden = !coverageView;
  field('method').textContent = label(coverageView ? 'checklistMethod' : 'method');
  field('mapping-status').hidden = !selectable || !mappingNotice;
  field('analysis-results').hidden = dataset.length === 0;
  if (!dataset.length) return;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const visible = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  field('page-count').textContent = (page + 1) + ' / ' + pages + ' · ' + rows.length;
  field('prev').disabled = page === 0;
  field('next').disabled = page === pages - 1;
  field('send-strategy').hidden = !selectable;
  field('send-strategy').disabled = !rows.length;
  field('export-csv').disabled = !rows.length;
  field('export-xlsx').disabled = !rows.length;
  const container = field('analysis-table');
  container.replaceChildren();
  if (!rows.length) { container.append(element('p', label('empty'))); return; }
  const table = element('table');
  table.setAttribute('aria-label', label(coverageView ? 'coverage' : frequencyView ? 'frequency' : 'keywords'));
  const header = table.createTHead().insertRow();
  if (selectable) {
    const head = element('th');
    head.append(checkbox(label('selectPage'), visible.every(row => selected.has(row)),
      checked => { for (const row of visible) checked ? selected.add(row) : selected.delete(row); render(); }));
    header.append(head);
  }
  for (const key of keys) header.append(element('th', heading(key)));
  const body = table.createTBody();
  for (const row of visible) {
    const line = body.insertRow();
    if (selectable) line.insertCell().append(checkbox(label('select') + ' ' + row.keyword, selected.has(row),
      checked => { if (checked) selected.add(row); else selected.delete(row); }));
    for (const key of keys) line.insertCell().textContent = value(row, key, true) ?? '—';
  }
  container.append(table);
}

export function loadKeywordRows(input, filename) {
  const stats = normalizeRows(input, { language: field('token-language').value });
  if (!stats.rows.length) throw new Error('EMPTY');
  dataset = analyze(stats.rows);
  field('coverage-form').reset();
  clearCoverage();
  refreshCoveragePages();
  showMappingStatus();
  field('page-target').removeAttribute('aria-invalid');
  selected = new Set();
  page = 0;
  field('filter').value = '';
  field('intent').value = '';
  field('tail').checked = false;
  field('view').value = '0';
  showStatus('imported', [dataset.length, stats.duplicates, stats.incomplete, stats.skipped], filename);
  render();
}

function matrix() {
  const { rows, keys, frequencyView, coverageView } = view();
  const fields = frequencyView || coverageView ? keys : [...columns, ...keys.filter(key => !columns.includes(key))];
  return [coverageView ? fields.map(heading) : fields, ...rows.map(row => fields.map(key => value(row, key, false)))];
}

function exportCsv(rows, filename) {
  dlCsv(rows.map(row => row.map(csvCell).join(',')).join('\r\n'), filename);
}

function refreshCoveragePages() {
  const picker = field('coverage-page');
  const current = picker.value;
  const pages = [...new Set(dataset.map(row => row.page).filter(Boolean))];
  const options = ['', ...pages].map(path => {
    const option = element('option', path || label('choosePage'));
    option.value = path;
    return option;
  });
  picker.replaceChildren(...options);
  if (pages.includes(current)) picker.value = current;
}

function renderCoverageStatus() {
  const [key, ...args] = coverageNotice ?? [];
  const message = key && locale[key];
  const summary = typeof message === 'function' ? message(...args) : message || '';
  field('coverage-status').textContent = currentCheck?.source ? locale.coverageSource(currentCheck.source) + ' · ' + summary : summary;
}

function readCoverageHistory() {
  try {
    const records = JSON.parse(localStorage.getItem(coverageHistoryKey) ?? '[]');
    return Array.isArray(records) ? records.filter(entry => entry && typeof entry.page === 'string' &&
      typeof entry.signature === 'string' && Number.isFinite(entry.time) &&
      Number.isSafeInteger(entry.total) && Number.isSafeInteger(entry.hits) &&
      (entry.change === null || Number.isSafeInteger(entry.change))).slice(0, historyLimit) : [];
  } catch { return []; }
}

function renderCoverageHistory() {
  const container = field('coverage-history');
  container.replaceChildren();
  field('coverage-history-status').textContent = historyStatus ? label(historyStatus) : '';
  const records = readCoverageHistory();
  if (!records.length) return;
  const table = element('table');
  table.setAttribute('aria-label', label('coverageHistory'));
  const header = table.createTHead().insertRow();
  for (const key of ['destination', 'checkedAt', 'checkedTotal', 'checkedHits', 'coverageChange']) {
    const cell = element('th', label(key));
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  const language = root.lang;
  for (const record of records) {
    const row = body.insertRow();
    const change = record.change === null ? label('noComparable') : record.change > 0 ? '+' + record.change : record.change;
    for (const value of [record.page, new Date(record.time).toLocaleString(language), record.total, record.hits, change]) {
      row.insertCell().textContent = value;
    }
  }
  container.append(table);
}

field('coverage-save').addEventListener('click', async () => {
  if (!currentCheck) return;
  const check = currentCheck;
  field('coverage-save').disabled = true;
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(check.comparison));
    const signature = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const records = readCoverageHistory();
    const previous = records.find(entry => entry.page === check.page && entry.signature === signature);
    const { page, time, total, hits } = check;
    const change = previous ? hits - previous.hits : null;
    localStorage.setItem(coverageHistoryKey, JSON.stringify([
      { page, time, total, hits, signature, change }, ...records
    ].slice(0, historyLimit)));
    if (currentCheck === check) historyStatus = 'coverageSaved';
  } catch {
    if (currentCheck === check) {
      historyStatus = 'coverageSaveFailed';
      field('coverage-save').disabled = false;
    }
  }
  renderCoverageHistory();
});

function clearCoverage() {
  coverageRequest?.abort();
  coverageRequest = null;
  field('coverage-fetch').disabled = field('coverage-batch-run').disabled = false;
  currentCheck = null;
  historyStatus = '';
  field('coverage-save').disabled = true;
  renderCoverageHistory();
  coverageRows = [];
  coverageNotice = null;
  const viewPicker = field('view');
  if (viewPicker.value === 'coverage') viewPicker.value = '0';
  viewPicker.querySelector('[value="coverage"]').hidden = true;
  renderCoverageStatus();
}

field('coverage-form').addEventListener('input', () => {
  if (!coverageRows.length && !coverageNotice) return;
  clearCoverage();
  render();
});
field('coverage-page').addEventListener('change', () => {
  const page = field('coverage-page').value;
  field('coverage-url').value = /^https:\/\//iu.test(page) ? page : '';
  for (const key of coverageFields) field('coverage-' + key).value = '';
  clearCoverage();
  render();
});
function showCoverage(destination, rows, fields, source) {
  if (!destination || !rows.length || !Object.values(fields).some(text => text.trim())) {
    coverageNotice = ['coverageInput'];
    renderCoverageStatus();
    return;
  }
  const time = Date.now();
  coverageRows = coverageChecklist(rows, fields, { url: source, checkedAt: new Date(time).toISOString() });
  field('action-only').checked = false;
  const hits = coverageRows.filter(row => coverageFields.some(key => row[key] === true)).length;
  const checked = coverageFields.filter(key => fields[key]?.trim());
  const keywords = rows.map(row => JSON.stringify([row.tokens, row.language, row.country])).sort();
  currentCheck = { page: source || destination, source, time, total: rows.length, hits,
    comparison: JSON.stringify([checked, keywords]) };
  historyStatus = '';
  field('coverage-save').disabled = false;
  renderCoverageHistory();
  coverageNotice = ['coverageDone', hits, rows.length];
  renderCoverageStatus();
  showCoverageView();
}

function showCoverageView() {
  page = 0;
  const viewPicker = field('view');
  viewPicker.querySelector('[value="coverage"]').hidden = false;
  viewPicker.value = 'coverage';
  render();
}

async function fetchCoveragePage(url, signal) {
  const response = await fetch('/api/workspace/page-content', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }),
    redirect: 'manual', signal
  });
  if (response.type === 'opaqueredirect') throw new Error('Access 会话已过期，请重新登录后再试。');
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? `页面检查服务返回 HTTP ${response.status}`);
  if (!result?.fields || !coverageFields.some(key => result.fields[key]?.trim())) throw new Error();
  return result;
}

field('coverage-check-manual').addEventListener('click', () => {
  clearCoverage();
  const fields = Object.fromEntries(coverageFields.map(key => [key, field('coverage-' + key).value]));
  const destination = field('coverage-page').value;
  showCoverage(destination, dataset.filter(row => row.page === destination), fields);
});

field('coverage-form').addEventListener('submit', async event => {
  event.preventDefault();
  clearCoverage();
  render();
  const destination = field('coverage-page').value;
  const urlInput = field('coverage-url');
  const url = normalizeCoverageUrl(urlInput.value);
  if (!url) {
    coverageNotice = [urlInput.value.trim() ? 'coverageUrlInvalid' : 'coverageUrlMissing'];
    renderCoverageStatus();
    urlInput.setAttribute('aria-invalid', 'true');
    urlInput.focus();
    return;
  }
  urlInput.value = url;
  urlInput.removeAttribute('aria-invalid');
  const rows = destination ? dataset.filter(row => row.page === destination)
    : (selected.size ? [...selected] : filteredRows()).map(row => ({ ...row, page: url }));
  if (!rows.length) {
    coverageNotice = ['coverageNoKeywords'];
    renderCoverageStatus();
    return;
  }
  const request = new AbortController();
  coverageRequest = request;
  field('coverage-fetch').disabled = field('coverage-batch-run').disabled = true;
  coverageNotice = ['coverageFetching'];
  renderCoverageStatus();
  try {
    const result = await fetchCoveragePage(url, request.signal);
    if (!request.signal.aborted) showCoverage(destination || url, rows, result.fields, result.url);
  } catch (error) {
    if (!request.signal.aborted) {
      coverageNotice = error instanceof Error && error.message ? ['coverageRequestError', error.message] : ['coverageFetchError'];
      renderCoverageStatus();
    }
  } finally {
    if (coverageRequest === request) {
      coverageRequest = null;
      field('coverage-fetch').disabled = field('coverage-batch-run').disabled = false;
    }
  }
});

function coverageTargets() {
  const mapped = filteredRows().filter(row => row.page);
  if (!mapped.length) throw new Error('batchMissing');
  const base = field('coverage-site').value.trim();
  const targets = new Map();
  for (const row of mapped) {
    let url;
    try {
      url = new URL(row.page, base || undefined);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error();
      url.hash = '';
    } catch { throw new Error('batchNeedsSite'); }
    if (!targets.has(url.href)) targets.set(url.href, []);
    targets.get(url.href).push(row);
    if (targets.size > 10) throw new Error('batchLimit');
  }
  return targets;
}

field('coverage-batch-form').addEventListener('submit', async event => {
  event.preventDefault();
  let targets;
  try { targets = coverageTargets(); }
  catch (error) {
    coverageNotice = [error.message];
    renderCoverageStatus();
    return;
  }
  clearCoverage();
  render();
  const request = new AbortController();
  coverageRequest = request;
  field('coverage-fetch').disabled = field('coverage-batch-run').disabled = true;
  const output = [];
  let checked = 0;
  let failed = 0;
  try {
    for (const [url, rows] of targets) {
      coverageNotice = ['batchProgress', checked + failed + 1, targets.size];
      renderCoverageStatus();
      let result;
      try { result = await fetchCoveragePage(url, request.signal); }
      catch {
        if (request.signal.aborted) return;
        failed++;
      }
      if (request.signal.aborted) return;
      if (result) checked++;
      output.push(...coverageChecklist(rows, result?.fields ?? {}, {
        url: result?.url, failed: !result
      }));
    }
    coverageRows = sortChecklists(output);
    field('action-only').checked = false;
    coverageNotice = ['batchDone', checked, failed];
    renderCoverageStatus();
    showCoverageView();
  } finally {
    if (coverageRequest === request) {
      coverageRequest = null;
      field('coverage-fetch').disabled = field('coverage-batch-run').disabled = false;
    }
  }
});

field('paste').maxLength = MAX_ROWS * 256;
field('analysis-form').addEventListener('submit', event => {
  event.preventDefault();
  try { loadKeywordRows(field('paste').value.split(/\r?\n/u).filter(value => value.trim()).map(keyword => ({ keyword }))); }
  catch (error) { status(error.message); }
});
field('import').addEventListener('change', async () => {
  const input = field('import');
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  field('analyze').disabled = true;
  showStatus('importing', [], file.name);
  try { loadKeywordRows(await importFile(file), file.name); }
  catch (error) { showStatus(error.message, [], file.name); }
  finally { input.value = ''; input.disabled = false; field('analyze').disabled = false; }
});
field('mapping').addEventListener('submit', event => {
  event.preventDefault();
  if (!selected.size) { showMappingStatus('mappingSelection'); return; }
  const input = field('page-target');
  const destination = validPage(input.value);
  if (!destination) {
    input.setAttribute('aria-invalid', 'true');
    showMappingStatus('mappingPath');
    input.focus();
    return;
  }
  input.removeAttribute('aria-invalid');
  for (const row of selected) row.page = destination;
  clearCoverage();
  refreshCoveragePages();
  if (/^https:\/\//iu.test(destination)) {
    field('coverage-page').value = destination;
    field('coverage-url').value = destination;
    field('coverage-url').removeAttribute('aria-invalid');
  }
  showMappingStatus('mapped', selected.size);
  selected.clear();
  render();
});
field('template').addEventListener('click', () => exportCsv([columns], 'seo-keyword-template.csv'));
function exportName(extension) {
  return (field('view').value === 'coverage' ? 'seo-page-optimization.' : 'seo-keywords.') + extension;
}

field('action-only').addEventListener('change', () => { page = 0; render(); });
field('export-csv').addEventListener('click', () => exportCsv(matrix(), exportName('csv')));
field('export-xlsx').addEventListener('click', async () => {
  const button = field('export-xlsx');
  button.disabled = true;
  const filename = exportName('xlsx');
  try { download(await makeXlsx(matrix()), filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }
  catch { status('error'); }
  finally { render(); }
});
field('ui-language').addEventListener('change', applyLanguage);
field('filter').addEventListener('input', () => { page = 0; render(); });
for (const key of ['intent', 'sort', 'tail', 'view']) field(key).addEventListener('change', () => { page = 0; render(); });
field('prev').addEventListener('click', () => { page--; render(); });
field('next').addEventListener('click', () => { page++; render(); });
applyLanguage();
