import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, devices } from 'playwright-core';

const base = process.env.SEO_TEST_ORIGIN ?? 'http://127.0.0.1:3000';
const responseBody = (result, task = {}) => ({
  status_code: 20000, cost: 0, tasks: [{ status_code: 20000, result, ...task }],
  seo_pro: { source: 'DataForSEO', queried_at: '2026-01-01T00:00:00Z', cached: false }
});
const keyword = '中英 gearbox';
const backlinkAnchor = '<strong>Anchor fixture</strong>';
let browser;

before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
});
after(async () => browser?.close());

async function fixtures(page) {
  const domains = new Set();
  await page.route('https://dns.google/**', route => route.fulfill({ json: { Answer: [] } }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    assert.equal(request.headers().login, undefined);
    assert.equal(request.headers().password, undefined);
    if (url.pathname === '/api/test') return route.fulfill({
      json: { authenticated: true, provider_enabled: true, usage: { reported_micros: 0, reserved_micros: 0 } }
    });
    if (url.pathname.endsWith('/page-content')) return route.fulfill({
      json: { url: request.postDataJSON().url, fields: { title: 'Buy Gear Pump Now', body: 'Specifications and pricing' } }
    });
    if (url.pathname.endsWith('/projects')) {
      if (request.method() === 'POST') for (const domain of request.postDataJSON().domains) domains.add(domain);
      if (request.method() === 'DELETE') domains.delete(request.postDataJSON().domain);
      return route.fulfill({ json: { projects: [...domains].map(domain => ({ domain })) } });
    }
    if (url.pathname.endsWith('/history')) {
      return route.fulfill({ json: url.searchParams.has('id') ? { source: 'DataForSEO', result: { fixture: true } } : {
        runs: [{ id: 'fixture-run', endpoint: 'backlinks/summary/live', requested_at: Date.UTC(2026, 0, 1),
          state: 'success', reported_micros: 0, has_result: 1 }]
      } });
    }
    assert.equal(request.postDataJSON().length, 1);
    const metrics = { organic: { count: 42, etv: 56 } };
    const k = { keyword, keyword_info: { search_volume: 400, cpc: 1.5 }, keyword_properties: { keyword_difficulty: 12 } };
    let results = [];
    if (url.pathname.includes('backlinks/summary')) results = [{ rank: 222, backlinks: 125, referring_domains: 19 }];
    if (url.pathname.includes('backlinks/backlinks')) results = [{ items: [{
      url_from: 'https://example.org/page', url_to: 'https://example.com/', anchor: backlinkAnchor, rank: 5
    }] }];
    if (url.pathname.includes('referring_domains')) results = [{ items: [{ domain: 'example.org', rank: 44, backlinks: 1 }] }];
    if (url.pathname.includes('domain_rank_overview')) results = [{ items: [{ metrics }] }];
    if (url.pathname.includes('historical_rank_overview')) results = [{ items: [{ date: '2025-11-01', metrics }, { date: '2025-12-01', metrics }] }];
    if (url.pathname.includes('keyword_suggestions')) results = [{ seed_keyword_data: k, items: [{ keyword_data: k }] }];
    if (url.pathname.includes('search_volume')) results = [{ keyword, search_volume: 400, cpc: 1.5 }];
    if (url.pathname.includes('bulk_keyword_difficulty')) results = [{ items: [{ keyword, keyword_difficulty: 12 }] }];
    if (url.pathname.includes('/serp/')) results = [{ items: [{ type: 'organic', title: 'SERP fixture', url: 'https://example.org/' }] }];
    return route.fulfill({ json: responseBody(results) });
  });
}

test('preview serves security headers and paid API fails closed', async () => {
  const page = await browser.newPage();
  try {
    const response = await page.goto(base);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-security-policy'], /script-src-attr 'none'/);
    await page.getByRole('button', { name: '连接与费用', exact: true }).click();
    await page.getByRole('dialog').getByText('管理员尚未配置登录服务').waitFor();
    assert.equal(await page.locator('input[type=password]').count(), 0);
    const api = await page.request.post(base + '/api/dataforseo/backlinks/summary/live', { data: [{ target: 'example.com' }] });
    assert.ok([401, 403, 503].includes(api.status()));
  } finally {
    await page.close();
  }
});

test('desktop workspace, analyses, safe rendering, CSV export, and history', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      localStorage.setItem('seo_login', 'legacy-fixture');
      localStorage.setItem('seo_pass', 'legacy-fixture');
      localStorage.setItem('seo_sites', JSON.stringify([{ domain: 'legacy.example' }]));
      sessionStorage.setItem('seeded', '1');
    });
    await fixtures(page);
    await page.goto(base);
    await page.getByText('API 已启用', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('seo_pass')), null);
    await page.locator('[data-page="my-sites"]').click();
    await page.getByRole('button', { name: '导入旧版站点' }).click();
    await page.locator('#my-sites-list').getByText('legacy.example', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: '项目域名' }).fill('example.com');
    await page.getByRole('textbox', { name: '项目域名' }).press('Enter');
    await page.locator('#my-sites-list').getByText('example.com', { exact: true }).waitFor();

    await page.locator('[data-page="site-explorer"]').click();
    await page.getByRole('textbox', { name: '分析域名或页面链接' }).fill('example.com');
    await page.getByRole('textbox', { name: '分析域名或页面链接' }).press('Enter');
    await page.getByText('权威分', { exact: false }).waitFor();
    await page.getByRole('button', { name: '页面分析', exact: true }).click();
    await page.locator('#se-pages-content').getByText('暂无页面数据').waitFor();

    await page.locator('[data-page="backlinks"]').click();
    await page.getByRole('textbox', { name: '外链分析域名或页面链接' }).fill('example.com');
    await page.getByRole('textbox', { name: '外链分析域名或页面链接' }).press('Enter');
    await page.getByText(backlinkAnchor, { exact: true }).waitFor();
    assert.equal(await page.locator('#bl-bk strong').count(), 0);
    const download = page.waitForEvent('download');
    await page.locator('#bl-bk').getByRole('button', { name: '导出 CSV' }).click();
    assert.equal((await download).suggestedFilename(), 'backlinks.csv');
    await page.getByRole('button', { name: '引用域名 (1)' }).click();
    await page.locator('#bl-rd').getByText('example.org').waitFor();

    await page.locator('[data-page="keyword-explorer"]').click();
    await page.getByRole('textbox', { name: '关键词', exact: true }).fill(keyword + '\nsecond keyword');
    await page.locator('#kw-btn').click();
    await page.getByRole('button', { name: '在关键词工作台分析' }).click();
    const transferred = page.locator('#kw-analysis-table').getByRole('row').filter({ hasText: keyword });
    await transferred.getByText('DataForSEO', { exact: true }).waitFor();
    await transferred.getByText('2026-01-01', { exact: true }).waitFor();
    await transferred.getByText('US', { exact: true }).waitFor();
    await page.locator('[data-page="keyword-explorer"]').click();
    await page.locator('#kwr-main').getByText(keyword, { exact: true }).first().click();
    await page.getByRole('button', { name: 'SERP 排名', exact: false }).click();
    await page.getByText('SERP fixture', { exact: true }).waitFor();

    await page.locator('[data-page="batch"]').click();
    await page.locator('#batch-input').fill('example.com\nexample.org');
    await page.locator('#batch-btn').click();
    await page.locator('#batch-res').getByText('example.org', { exact: true }).waitFor();

    await page.locator('[data-page="history"]').click();
    await page.getByRole('button', { name: '查看结果' }).click();
    await page.locator('#history-result').getByText('"fixture": true', { exact: false }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('mobile navigation, theme, status dialog, keyword batch, and no horizontal overflow', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await fixtures(page);
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('keyword-explorer');
    await page.getByRole('button', { name: '批量指标' }).click();
    await page.getByRole('textbox', { name: '批量关键词' }).fill(keyword);
    await page.getByRole('button', { name: '批量查询' }).click();
    const batch = page.locator('#kw-res');
    await batch.getByText(keyword, { exact: true }).waitFor();
    await batch.getByText('DataForSEO / US', { exact: true }).waitFor();
    await batch.getByText('2026-01-01', { exact: true }).nth(1).waitFor();
    await batch.getByText('KD 12', { exact: true }).waitFor();
    await page.getByRole('button', { name: '浅色模式' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.getByRole('button', { name: '连接与费用' }).click();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByLabel('页面', { exact: true }).selectOption('history');
    await page.getByRole('button', { name: '查看结果' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('desktop workbench imports CSV, maps and exports XLSX, then reimports it under CSP', async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="keyword-workbench"]').click();
    await page.locator('#kw-import').setInputFiles({
      name: 'keywords.csv', mimeType: 'text/csv', buffer: Buffer.from(
        'keyword,language,country,volume,cpc,kd,source,date,serp\n' +
        'buy gear pump now,en,US,12,0,5,Fixture,2026-01-01,https://example.org/\n' +
        'buy gear pump,en,US,8,1.1,15,Fixture,2026-01-01,https://example.org/\n')
    });
    const workbench = page.locator('#page-keyword-workbench');
    await workbench.getByRole('status').getByText(/^keywords\.csv · 2 个关键词/).waitFor();
    await workbench.getByText('buy gear pump now', { exact: true }).waitFor();
    const map = workbench.getByRole('button', { name: '映射选中行' });
    const target = page.locator('#kw-page-target');
    const mappingStatus = page.locator('#kw-mapping-status');
    await map.click();
    await mappingStatus.getByText('请先勾选要映射的关键词。').waitFor();
    await workbench.getByRole('checkbox', { name: '选择 buy gear pump now' }).check();
    await map.click();
    await mappingStatus.getByText(/请输入站内路径/).waitFor();
    assert.equal(await target.getAttribute('aria-invalid'), 'true');
    assert.equal(await target.evaluate(node => node === document.activeElement), true);
    await target.fill('/pumps');
    await map.click();
    await mappingStatus.getByText('已更新 1 个关键词的目标页面。').waitFor();
    await page.locator('#kw-analysis-table').getByRole('cell', { name: '/pumps', exact: true }).waitFor();
    await page.locator('#kw-coverage-panel > summary').click();
    await page.locator('#kw-coverage-page').selectOption('/pumps');
    await page.locator('#kw-coverage-url').fill('https://example.com/pumps');
    await workbench.getByRole('button', { name: '读取页面并检查' }).click();
    await page.locator('#kw-coverage-status').getByText(/已读取页面：https:\/\/example.com\/pumps.*已检查 1 个关键词，1 个/).waitFor();
    await page.locator('#kw-coverage-manual > summary').click();
    await page.locator('#kw-coverage-title').fill('Buy Gear Pump Now');
    await page.locator('#kw-coverage-headings').fill('buy gear pump\nnow');
    await workbench.getByRole('button', { name: '检查覆盖' }).click();
    await page.locator('#kw-coverage-status').getByText(/已检查 1 个关键词，1 个/).waitFor();
    const coverage = workbench.getByRole('table', { name: '页面关键词覆盖检查' });
    assert.deepEqual((await coverage.locator('tbody td').allTextContents()).slice(0, 7),
      ['buy gear pump now', '已覆盖', 'Title 或 H1–H3 已命中。保持表述自然，无需刻意重复。', '命中', '未提供', '未命中', '未提供']);
    const checklistDownload = page.waitForEvent('download');
    await workbench.getByRole('button', { name: '导出 CSV' }).click();
    const checklistFile = await checklistDownload;
    assert.equal(checklistFile.suggestedFilename(), 'seo-page-optimization.csv');
    const checklistCsv = await (await import('node:fs/promises')).readFile(await checklistFile.path(), 'utf8');
    assert.match(checklistCsv, /"检查顺序","建议操作"/);
    assert.match(checklistCsv, /"buy gear pump now","已覆盖"/);
    await page.locator('#kw-action-only').check();
    await page.locator('#kw-analysis-table').getByText('没有匹配结果。').waitFor();
    await page.locator('#kw-action-only').uncheck();
    const history = workbench.getByRole('table', { name: '覆盖检查历史' });
    await workbench.getByRole('button', { name: '保存本次检查' }).click();
    await history.getByRole('cell', { name: '暂无可比记录' }).waitFor();
    await page.locator('#kw-coverage-title').fill('Replacement cylinders');
    await workbench.getByRole('button', { name: '检查覆盖' }).click();
    await workbench.getByRole('button', { name: '保存本次检查' }).click();
    await history.getByRole('cell', { name: '-1', exact: true }).waitFor();
    const stored = await page.evaluate(() => localStorage.getItem('seo-pro.keyword-coverage-history'));
    assert.equal(JSON.parse(stored).length, 2);
    assert.doesNotMatch(stored, /replacement cylinders|buy gear pump/i);
    await page.locator('#kw-view').selectOption('0');
    const download = page.waitForEvent('download');
    await workbench.getByRole('button', { name: '导出 XLSX' }).click();
    const exported = await download;
    assert.equal(exported.suggestedFilename(), 'seo-keywords.xlsx');
    const bytes = await (await import('node:fs/promises')).readFile(await exported.path());
    await page.locator('#kw-paste').fill('temporary replacement');
    await workbench.getByRole('button', { name: '分析粘贴的关键词' }).click();
    await workbench.getByText('temporary replacement', { exact: true }).waitFor();
    await page.locator('#kw-import').setInputFiles({ name: 'roundtrip.xlsx', mimeType: 'application/octet-stream', buffer: bytes });
    await workbench.getByRole('status').getByText(/^roundtrip\.xlsx · 2 个关键词/).waitFor();
    await page.locator('#kw-analysis-table').getByRole('cell', { name: '/pumps', exact: true }).waitFor();
    await page.locator('#kw-view').selectOption('2');
    await workbench.getByText('gear pump', { exact: true }).waitFor();
    const frequencyDownload = page.waitForEvent('download');
    await workbench.getByRole('button', { name: '导出 XLSX' }).click();
    const frequencyPath = await (await frequencyDownload).path();
    await page.locator('#kw-import').setInputFiles({
      name: 'missing-header.xlsx', mimeType: 'application/octet-stream',
      buffer: await (await import('node:fs/promises')).readFile(frequencyPath)
    });
    await workbench.getByRole('status').getByText(/^missing-header\.xlsx · 首行需要/).waitFor();
    await workbench.getByText('gear pump', { exact: true }).waitFor();
    await page.locator('#kw-ui-language').selectOption('en');
    await workbench.getByRole('heading', { name: 'Keyword Workbench' }).waitFor();
    await page.reload();
    await page.locator('[data-page="keyword-workbench"]').click();
    await page.locator('#kw-import').setInputFiles({
      name: 'reopened.xlsx', mimeType: 'application/octet-stream', buffer: bytes
    });
    await page.locator('#kw-analysis-status').getByText(/^reopened\.xlsx · 2 个关键词/).waitFor();
    await page.locator('#kw-coverage-panel > summary').click();
    await history.getByRole('cell', { name: '-1', exact: true }).waitFor();
  } finally { await page.close(); }
});

test('workbench reads a URL without first mapping the selected keywords', async () => {
  const page = await browser.newPage();
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="keyword-workbench"]').click();
    await page.locator('#kw-paste').fill('buy gear pump now\nunrelated keyword');
    await page.getByRole('button', { name: '分析粘贴的关键词' }).click();
    await page.getByRole('checkbox', { name: '选择 buy gear pump now' }).check();
    await page.locator('#kw-coverage-panel > summary').click();
    assert.equal(await page.locator('#kw-coverage-page').inputValue(), '');
    await page.locator('#kw-coverage-url').fill('https://example.com /pumps');
    await page.getByRole('button', { name: '读取页面并检查' }).click();
    await page.locator('#kw-coverage-status').getByText(/无法识别为公开 HTTPS 网址/).waitFor();
    await page.locator('#kw-coverage-url').fill('\u200Bhttps//example.com/pumps');
    await page.getByRole('button', { name: '读取页面并检查' }).click();
    await page.locator('#kw-coverage-status').getByText(/已检查 1 个关键词，1 个/).waitFor();
    assert.equal(await page.locator('#kw-coverage-url').inputValue(), 'https://example.com/pumps');
    const table = page.locator('#kw-analysis-table');
    assert.equal(await table.getByText('unrelated keyword', { exact: true }).count(), 0);
    await page.locator('#kw-view').selectOption('0');
    await page.getByRole('checkbox', { name: '选择 buy gear pump now' }).uncheck();
    await page.locator('#kw-filter').fill('gear pump');
    await page.getByRole('button', { name: '读取页面并检查' }).click();
    await page.locator('#kw-coverage-status').getByText(/已检查 1 个关键词，1 个/).waitFor();
    assert.equal(await table.getByText('unrelated keyword', { exact: true }).count(), 0);
    await page.locator('#kw-view').selectOption('0');
    await page.getByRole('checkbox', { name: '选择 buy gear pump now' }).check();
    await page.locator('#kw-page-target').fill('https://example.com/other');
    await page.getByRole('button', { name: '映射选中行' }).click();
    assert.equal(await page.locator('#kw-coverage-page').inputValue(), 'https://example.com/other');
    assert.equal(await page.locator('#kw-coverage-url').inputValue(), 'https://example.com/other');
    await page.route('**/api/workspace/page-content', route => route.fulfill({
      status: 422, json: { code: 'PAGE_HTTP', error: '目标站点返回 HTTP 403，无法检查页面' }
    }));
    await page.getByRole('button', { name: '读取页面并检查' }).click();
    await page.locator('#kw-coverage-status').getByText('目标站点返回 HTTP 403，无法检查页面', { exact: true }).waitFor();

  } finally { await page.close(); }
});

test('workbench batch checks unique mapped URLs and keeps unreadable pages in the checklist', async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  const requested = [];
  try {
    await fixtures(page);
    await page.route('**/api/workspace/page-content', route => {
      const { url } = route.request().postDataJSON();
      requested.push(url);
      if (url.endsWith('/missing')) return route.fulfill({ status: 422, json: { code: 'PAGE_FETCH' } });
      return route.fulfill({ json: { url, fields: { title: 'Hydraulic Cylinder', body: 'Hydraulic cylinder specifications' } } });
    });
    await page.goto(base);
    await page.locator('[data-page="keyword-workbench"]').click();
    await page.locator('#kw-import').setInputFiles({
      name: 'mapped.csv', mimeType: 'text/csv', buffer: Buffer.from([
        'keyword,page', 'hydraulic cylinder,/products/cylinders',
        'industrial cylinder,https://example.com/products/cylinders',
        'gearbox,/missing'
      ].join('\n'))
    });
    await page.locator('#kw-analysis-status').getByText(/3 个关键词/).waitFor();
    await page.locator('#kw-coverage-panel > summary').click();
    await page.locator('#kw-coverage-batch > summary').click();
    const run = page.getByRole('button', { name: '开始批量检查' });
    await run.click();
    await page.locator('#kw-coverage-status').getByText(/请填写站点/).waitFor();
    assert.deepEqual(requested, []);
    await page.locator('#kw-coverage-site').fill('https://example.com');
    await run.click();
    await page.locator('#kw-coverage-status').getByText(/1 页已读取 · 1 页未读取/).waitFor();
    assert.deepEqual(requested, ['https://example.com/products/cylinders', 'https://example.com/missing']);
    const table = page.locator('#kw-analysis-table');
    await table.getByText('读取失败', { exact: true }).waitFor();
    await table.getByText('已覆盖', { exact: true }).waitFor();
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 CSV', exact: true }).click();
    const downloaded = await pending;
    const csv = await (await import('node:fs/promises')).readFile(await downloaded.path(), 'utf8');
    assert.match(csv, /"gearbox","读取失败"/);
    assert.match(csv, /"hydraulic cylinder","已覆盖"/);
  } finally { await page.close(); }
});

test('workbench imports 5,000 keywords from CSV and XLSX and reports oversized inputs', async () => {
  const page = await browser.newPage();
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="keyword-workbench"]').click();
    const input = page.locator('#kw-import');
    const status = page.locator('#kw-analysis-status');
    const rows = Array.from({ length: 5000 }, (_, i) => 'hydraulic cylinder model ' + (i + 1));
    const csv = ['keyword', ...rows].join('\n');
    await input.setInputFiles({ name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await status.getByText(/^large\.csv · 5000 个关键词/).waitFor();
    await page.locator('#kw-filter').fill('model 5000');
    await page.locator('#kw-analysis-table').getByText('hydraulic cylinder model 5000', { exact: true }).waitFor();
    await input.setInputFiles({
      name: 'oversized.csv', mimeType: 'text/csv', buffer: Buffer.from(csv + '\nextra keyword')
    });
    await status.getByText('oversized.csv · 每次最多处理 5,000 行。', { exact: true }).waitFor();

    const bytes = await page.evaluate(async values => {
      const { makeXlsx } = await import('/js/keywords/files.js');
      const workbook = await makeXlsx([['keyword'], ...values.map(value => [value])]);
      return Array.from(new Uint8Array(await workbook.arrayBuffer()));
    }, rows);
    await input.setInputFiles({
      name: 'large.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes)
    });
    await status.getByText(/^large\.xlsx · 5000 个关键词/).waitFor();
    await page.locator('#kw-view').selectOption('2');
    await page.locator('#kw-analysis-table').getByRole('row').filter({ hasText: 'hydraulic cylinder' })
      .getByText('5000', { exact: true }).first().waitFor();
  } finally { await page.close(); }
});

test('mobile workbench runs local multilingual analysis and filters long-tail rows', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  let paidCalls = 0;
  try {
    await fixtures(page);
    page.on('request', request => { if (request.url().includes('/api/dataforseo/')) paidCalls++; });
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('keyword-workbench');
    await page.locator('#kw-paste').fill('how to choose a gear pump\n齿轮泵\n齿轮泵');
    await page.getByRole('button', { name: '分析粘贴的关键词' }).click();
    await page.locator('#kw-analysis-status').getByText(/去重 1 行/).waitFor();
    await page.locator('#kw-tail').check();
    assert.equal(await page.locator('#kw-analysis-table tbody tr').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(paidCalls, 0);
  } finally { await page.close(); }
});

async function gscFixtures(page) {
  await fixtures(page);
  let last = null;
  await page.route('**/api/gsc/**', async route => {
    const url = new URL(route.request().url());
    last = url;
    const action = url.pathname.split('/').at(-1);
    if (action === 'status') return route.fulfill({ json: { configured: true, connected: true } });
    if (action === 'properties') return route.fulfill({ json: { properties: [
      { siteUrl: 'sc-domain:example.com' }, { siteUrl: 'https://example.org/' }
    ] } });
    if (action === 'sitemaps') return route.fulfill({ json: { sitemaps: [{ path: 'https://example.com/sitemap.xml' }] } });
    if (action === 'inspect') return route.fulfill({ json: {
      inspection: { indexStatusResult: { coverageState: 'Submitted and indexed', verdict: 'PASS' } }
    } });
    const metric = { clicks: 1, impressions: 200, ctr: 0.005, position: 10 };
    const trend = [{ ...metric, key: '2026-01-11' }, { ...metric, key: '2026-01-12' }];
    return route.fulfill({ json: url.searchParams.has('focus') ? { trend, totals: metric } : {
      trend, totals: metric, queries: [{ ...metric, key: 'gear pump' }],
      positionOpportunities: [{ ...metric, key: 'gear pump' }], lowCtr: [], declines: [],
      overlaps: [], pages: [{ ...metric, key: 'https://example.com/pumps' }],
      previous: { startDate: '2026-01-07', endDate: '2026-01-09' },
      coverage: { queryRows: 1, pageRows: 1, pairRows: 1 }
    } });
  });
  return () => last;
}

test('desktop Search Console filters property data, opens query trends, sitemaps and URL inspection', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const last = await gscFixtures(page);
    await page.goto(base);
    await page.locator('[data-page="search-console"]').click();
    await page.locator('#gsc-status').getByText(/2 个获授权站点/).waitFor();
    await page.locator('#gsc-property').selectOption('https://example.org/');
    await page.locator('#gsc-start').fill('2026-01-10');
    await page.locator('#gsc-end').fill('2026-01-12');
    await page.locator('#gsc-country').fill('USA');
    await page.locator('#gsc-device').selectOption('mobile');
    await page.getByRole('button', { name: '查看搜索表现' }).click();
    await page.locator('#gsc-table').getByText('2026-01-11').waitFor();
    assert.equal(last().searchParams.get('country'), 'USA');
    assert.equal(last().searchParams.get('device'), 'mobile');
    assert.equal(last().searchParams.get('property'), 'https://example.org/');
    assert.equal(await page.locator('#gsc-chart').isVisible(), true);
    await page.locator('#gsc-view').selectOption('positionOpportunities');
    await page.locator('#gsc-table').getByText('gear pump').waitFor();
    const exportButton = page.getByRole('button', { name: '导出当前视图 CSV' });
    async function exportReport() {
      const download = page.waitForEvent('download');
      await exportButton.click();
      const file = await download;
      return (await import('node:fs/promises')).readFile(await file.path(), 'utf8');
    }
    const opportunities = await exportReport();
    assert.match(opportunities, /Google Search Console.*https:\/\/example.org\/.*2026-01-10.*USA.*mobile/);
    assert.match(opportunities, /gear pump/);
    assert.doesNotMatch(opportunities, /查看趋势/);

    await page.getByRole('button', { name: '查看趋势' }).click();
    await page.locator('#gsc-coverage').getByText('精确筛选 · gear pump').waitFor();
    assert.equal(last().searchParams.get('kind'), 'query');
    assert.match(await exportReport(), /"query","gear pump","2026-01-11"/);
    await page.getByRole('button', { name: '返回站点整体趋势' }).click();
    await page.getByRole('button', { name: '查看站点地图' }).click();
    await page.locator('#gsc-details').getByText('https://example.com/sitemap.xml').waitFor();
    await page.locator('#gsc-property').selectOption('sc-domain:example.com');
    await page.locator('#gsc-inspection-url').fill('https://example.com/pumps');
    await page.getByRole('button', { name: '检查索引状态' }).click();
    await page.locator('#gsc-details').getByText('Submitted and indexed').waitFor();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('mobile Search Console renders unconfigured state without provider requests', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  let outgoing = 0;
  try {
    await fixtures(page);
    await page.route('**/api/gsc/status', route => route.fulfill({ json: { configured: false, connected: false } }));
    page.on('request', request => {
      if (/dataforseo\/|googleapis\.com/.test(request.url())) outgoing++;
    });
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('search-console');
    await page.locator('#gsc-status').getByText(/尚未配置/).waitFor();
    assert.equal(await page.locator('#gsc-controls').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(outgoing, 0);
  } finally { await page.close(); }
});

test('desktop content strategy imports inventories, maps an existing page and exports the brief', async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="content-strategy"]').click();
    await page.locator('#strategy-own').setInputFiles({
      name: 'own.csv', mimeType: 'text/csv',
      buffer: Buffer.from('url,title,keywords,language,country,page_type\nhttps://example.com/gear,Gear pump,buy gear pump,en,US,product\n')
    });
    await page.locator('#strategy-rivals').setInputFiles({
      name: 'rivals.csv', mimeType: 'text/csv',
      buffer: Buffer.from('url,title,keywords,language,country\nhttps://rival-one.example/pump,Gear pump,buy gear pump now,en,US\nhttps://rival-two.example/pump,Gear pump,buy gear pump now,en,US\n')
    });
    await page.locator('#strategy-type').selectOption('b2b');
    await page.getByRole('button', { name: '分析内容清单' }).click();
    const table = page.locator('#strategy-table');
    await table.getByText('更新现有页', { exact: true }).waitFor();
    await table.getByRole('button', { name: '查看简报' }).click();
    assert.equal(await page.locator('#strategy-target').inputValue(), 'https://example.com/gear');
    await page.locator('#strategy-angle').fill('Application-specific sizing data');
    await page.getByRole('button', { name: '更新简报与页面映射' }).click();
    await page.locator('#strategy-brief').getByText('Application-specific sizing data', { exact: false }).waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '下载 Markdown' }).click();
    assert.equal((await download).suggestedFilename(), 'seo-content-brief.md');
    await page.locator('#strategy-view').selectOption('sites');
    await table.getByText('rival-one.example', { exact: true }).waitFor();
    await page.locator('[data-page="keyword-workbench"]').click();
    await page.locator('#kw-paste').fill('hydraulic cylinder\nindustrial gearbox');
    await page.getByRole('button', { name: '分析粘贴的关键词' }).click();
    await page.getByRole('checkbox', { name: '选择 hydraulic cylinder' }).check();
    await page.locator('#kw-page-target').fill('/products/hydraulic-cylinders');
    await page.getByRole('button', { name: '映射选中行' }).click();
    await page.locator('#kw-filter').fill('hydraulic');
    await page.getByRole('button', { name: '将筛选词转入内容策略' }).click();
    await page.locator('#strategy-workbench-label').getByText(/转入的 1 个关键词/).waitFor();
    await page.locator('#strategy-own').setInputFiles([]);
    await page.locator('#strategy-rivals').setInputFiles([]);
    await page.getByRole('button', { name: '分析内容清单' }).click();
    await table.getByText('/products/hydraulic-cylinders', { exact: true }).waitFor();
    await table.getByText('补充证据', { exact: true }).waitFor();
    assert.equal(await table.getByText('industrial gearbox', { exact: true }).count(), 0);
    await table.getByRole('button', { name: '查看简报' }).click();
    assert.equal(await page.locator('#strategy-target').inputValue(), '/products/hydraulic-cylinders');
  } finally { await page.close(); }
});

test('mobile content strategy remains local and fits the viewport', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  let apiCalls = 0;
  try {
    await fixtures(page);
    page.on('request', request => { if (request.url().includes('/api/dataforseo/')) apiCalls++; });
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('content-strategy');
    await page.locator('#strategy-keywords').setInputFiles({
      name: 'keywords.csv', mimeType: 'text/csv',
      buffer: Buffer.from('keyword,language,country\n如何选择水泵,zh,CN\n')
    });
    await page.getByRole('button', { name: '分析内容清单' }).click();
    await page.locator('#strategy-table').getByText('如何选择水泵', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(apiCalls, 0);
  } finally { await page.close(); }
});

test('desktop GEO separates observed citations, evidence scores and recommendations', async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="geo"]').click();
    await page.locator('#geo-brand').fill('Acme');
    await page.locator('#geo-domain').fill('acme.example');
    await page.locator('#geo-competitors').fill('Rival | rival.example');
    await page.locator('#geo-entities').fill('torque|IP rating');
    await page.locator('#geo-samples').setInputFiles({
      name: 'samples.csv', mimeType: 'text/csv',
      buffer: Buffer.from('engine,prompt,market,language,observed_at,answer,citations,citations_status,source\n' +
        'Fixture A,Select a pump,US,en,2026-01-15,Acme publishes torque limits,https://acme.example/pump,captured,Test fixture\n' +
        'Fixture B,How to pick a pump,GB,en,2026-01-16,Rival publishes IP ratings,,,Test fixture\n')
    });
    await page.locator('#geo-evidence').setInputFiles({
      name: 'pages.csv', mimeType: 'text/csv',
      buffer: Buffer.from('url,title,author\nhttps://acme.example/pump,Torque guide,Engineering\n')
    });
    await page.getByRole('button', { name: '分析导入数据' }).click();
    await page.locator('#geo-status').getByText(/2 个样本/).waitFor();
    const table = page.locator('#geo-table');
    await table.getByText('50%', { exact: true }).first().waitFor();
    await page.locator('#geo-engine').selectOption('Fixture A');
    await table.getByRole('row').filter({ hasText: 'Acme' }).getByText('100%', { exact: true }).first().waitFor();
    await page.locator('#geo-view').selectOption('samples');
    await table.getByRole('button', { name: '查看详情' }).click();
    await page.locator('#geo-detail-body').getByText(/Test fixture/).waitFor();
    await page.locator('#geo-view').selectOption('evidence');
    await table.getByText('未提供 JSON-LD', { exact: true }).waitFor();
    await page.locator('#geo-view').selectOption('recommendations');
    await table.getByText(/缺少的证据项/).waitFor();
    const received = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出当前报告 JSON' }).click();
    const file = await received;
    const payload = JSON.parse(await (await import('node:fs/promises')).readFile(await file.path(), 'utf8'));
    assert.equal(payload.observed.samples, 1);
    assert.equal(payload.ruleAssessment.version, 'geo-evidence-v1');
    assert.ok(payload.recommendations.every(item => item.kind === 'recommendation'));
  } finally { await page.close(); }
});

test('GEO analyzes a manually captured answer without a CSV or inferred citations', async () => {
  const page = await browser.newPage();
  try {
    await fixtures(page);
    await page.goto(base);
    await page.locator('[data-page="geo"]').click();
    await page.locator('#geo-brand').fill('Gear Works');
    await page.locator('#geo-domain').fill('example.com');
    await page.locator('#geo-manual summary').click();
    await page.locator('#geo-manual-answer').fill('Gear Works supplies industrial gearboxes.');
    await page.getByRole('button', { name: '分析导入数据' }).click();
    await page.locator('#geo-status').getByText(/请填写 AI 平台/).waitFor();
    await page.locator('#geo-manual-engine').fill('ChatGPT');
    await page.locator('#geo-manual-market').fill('US');
    await page.locator('#geo-manual-language').fill('en');
    await page.locator('#geo-manual-observed_at').fill('2026-01-01');
    await page.locator('#geo-manual-prompt').fill('Who supplies industrial gearboxes?');
    await page.getByRole('button', { name: '分析导入数据' }).click();
    await page.locator('#geo-status').getByText(/1 个样本/).waitFor();
    await page.locator('#geo-table').getByText('1 / 1', { exact: true }).waitFor();
    await page.locator('#geo-table').getByText('未采集', { exact: true }).waitFor();
    await page.locator('#geo-manual-citations').fill('https://example.com/gearboxes');
    await page.locator('#geo-manual-citations_status').selectOption('captured');
    await page.getByRole('button', { name: '分析导入数据' }).click();
    await page.locator('#geo-view').selectOption('sources');
    await page.locator('#geo-table').getByText('https://example.com/gearboxes', { exact: true }).waitFor();
  } finally { await page.close(); }
});

test('mobile GEO runs local evidence-only review without DataForSEO calls', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  let paidCalls = 0;
  try {
    await fixtures(page);
    page.on('request', request => { if (request.url().includes('/api/dataforseo/')) paidCalls++; });
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('geo');
    await page.locator('#geo-brand').fill('格力样本');
    await page.locator('#geo-domain').fill('acme.example');
    await page.locator('#geo-evidence').setInputFiles({
      name: 'pages.csv', mimeType: 'text/csv', buffer: Buffer.from('url,title\nhttps://acme.example/gear,产品样本\n')
    });
    await page.getByRole('button', { name: '分析导入数据' }).click();
    await page.locator('#geo-table').getByText('产品样本', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(paidCalls, 0);
  } finally { await page.close(); }
});

test('desktop integration view exposes the MCP address and the unconfigured preview fails closed', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(base);
    await page.locator('[data-page="integrations"]').click();
    await page.locator('#integration-status').getByText('管理员尚未启用 ChatGPT / MCP 集成。').waitFor();
    assert.equal(await page.locator('#integration-endpoint').textContent(), new URL('/api/mcp', base).href);
    const response = await page.request.post(base + '/api/mcp', {
      data: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }
    });
    assert.equal(response.status(), 503);
    assert.equal((await response.json()).code, 'INTEGRATION_DISABLED');
  } finally { await page.close(); }
});

test('mobile integration view keeps endpoint and help link usable', async () => {
  const page = await browser.newPage({ ...devices['Pixel 7'] });
  try {
    await page.goto(base);
    await page.getByLabel('页面', { exact: true }).selectOption('integrations');
    await page.getByRole('link', { name: '查看接入和权限说明' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally { await page.close(); }
});
