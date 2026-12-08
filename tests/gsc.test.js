import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aggregate, getReport, reportOptions, inspectionInProperty } from '../src/server/gsc/report.js';

const item = (keys, clicks, impressions, position) => ({ keys, clicks, impressions, position });
test('GSC report validates dates and combines metrics using impression weights', () => {
  assert.throws(() => reportOptions(new URLSearchParams('start=2026-02-30&end=2026-03-01')), { code: 'GSC_DATE_RANGE' });
  assert.throws(() => reportOptions(new URLSearchParams('start=2026-01-01&end=2026-05-01')), { code: 'GSC_DATE_RANGE' });
  assert.throws(() => reportOptions(new URLSearchParams('start=2026-01-01&end=2026-01-02&device=tv')), { code: 'GSC_DEVICE' });
  assert.deepEqual(aggregate([{ clicks: 9, impressions: 100, position: 2 }, { clicks: 1, impressions: 300, position: 10 }]),
    { clicks: 10, impressions: 400, ctr: 0.025, position: 8 });
  assert.equal(aggregate([]).position, null);
});

test('GSC report generates opportunities, overlap and period declines from Google rows', async () => {
  const options = reportOptions(new URLSearchParams('start=2026-01-10&end=2026-01-12&country=USA&device=mobile'));
  assert.deepEqual(options.previous, { startDate: '2026-01-07', endDate: '2026-01-09' });
  const client = { analytics: async (property, params) => {
    assert.equal(property, 'sc-domain:example.com');
    assert.equal(params.dataState, 'final');
    assert.deepEqual(params.dimensionFilterGroups[0].filters.slice(0, 2).map(filter => filter.expression), ['usa', 'MOBILE']);
    const set = params.dimensions.join(',');
    if (set === 'date') return { rows: [item(['2026-01-11'], 4, 400, 8)] };
    if (set === 'query') return { rows: [item(['pumps'], 1, 200, 10)] };
    if (set === 'query,page') return { rows: [item(['pumps','one'], 1, 60, 10), item(['pumps','two'], 0, 45, 11)] };
    if (params.startDate === '2026-01-07') return { rows: [item(['one'], 20, 200, 12), item(['omitted'], 100, 400, 1)] };
    return { rows: [item(['one'], 8, 120, 14)] };
  } };
  const result = await getReport(client, 'sc-domain:example.com', options);
  assert.equal(result.positionOpportunities[0].key, 'pumps');
  assert.equal(result.lowCtr[0].key, 'pumps');
  assert.equal(result.declines[0].lostClicks, 12);
  assert.equal(result.declines.length, 1);
  assert.equal(result.overlaps[0].competing_page.page_url, 'two');
  assert.equal(result.totals.ctr, 0.01);
  const focused = await getReport(client, 'sc-domain:example.com', { ...options,
    focus: { dimension: 'query', operator: 'equals', expression: 'pumps' } });
  assert.equal(focused.focused, true);
  assert.equal(focused.queries, undefined);
});

test('URL inspection is restricted to an exact property origin or domain boundary', () => {
  assert.equal(inspectionInProperty('sc-domain:example.com', 'https://www.example.com/page'), true);
  assert.equal(inspectionInProperty('sc-domain:example.com', 'https://example.com.other.test/'), false);
  assert.equal(inspectionInProperty('https://example.com/shop/', 'https://example.com/shopping'), false);
  assert.equal(inspectionInProperty('https://example.com/shop/', 'https://example.com/shop/item'), true);
  assert.equal(inspectionInProperty('sc-domain:example.com', 'https://a:pass@example.com/page'), false);
});
