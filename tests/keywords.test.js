import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyze, frequency, MAX_ROWS, normalizeRows, validPage } from '../public/js/keywords/analysis.js';
import { parseCsv, records } from '../public/js/keywords/csv.js';
import { decodeCsv, makeXlsx } from '../public/js/keywords/files.js';
import { readSheet } from 'read-excel-file/universal-single-thread';

test('CSV handles quoted commas, line breaks, CRLF and localized headers', () => {
  const data = records(parseCsv('\uFEFF关键词,国家,来源\r\n"one, ""two""",US,"line 1\r\nline 2"\r\n'));
  assert.equal(data[0].keyword, 'one, "two"');
  assert.equal(data[0].source, 'line 1\r\nline 2');
  assert.throws(() => parseCsv('keyword\n"unterminated'), { message: 'INVALID_CSV' });
  assert.throws(() => records([['category'], ['gear']]), { message: 'MISSING_HEADER' });
  assert.throws(() => records([['keyword'], ...Array.from({ length: MAX_ROWS + 1 }, () => ['x'])]), { message: 'ROW_LIMIT' });
  assert.equal(decodeCsv(new Uint8Array([0xff, 0xfe, 0x2d, 0x4e])), '中');
});

test('normalization deduplicates width and case within a market and preserves metric provenance', () => {
  const { rows, duplicates, incomplete } = normalizeRows([
    { keyword: 'Ｇｅａｒ Pump', language: 'en', country: 'us', volume: 10, cpc: 0, source: 'Fixture A', date: '2026-01-01' },
    { keyword: 'gear pump', language: 'en', country: 'US', volume: 20, cpc: 0, source: 'Fixture B', date: '2026-01-02' },
    { keyword: 'gear pump', language: 'en', country: 'GB', volume: 4, kd: 101 },
    { keyword: 'gear pump', language: 'de', country: 'US', volume: 100, source: 'Invalid date', date: '2026-02-30' }
  ]);
  assert.equal(duplicates, 1);
  assert.equal(incomplete, 3);
  assert.deepEqual(rows.map(({ country, language, volume, cpc, source }) => [country, language, volume, cpc, source]),
    [['US','en',20,0,'Fixture B'], ['GB','en',null,null,''], ['US','de',null,null,'Invalid date']]);
});

test('word and URL clusters respect market, and frequency distinguishes repeats from keyword coverage', () => {
  const topUrls = 'https://EXAMPLE.com/#section | https://example.org/products';
  const { rows } = normalizeRows([
    { keyword: 'buy gear pump now', country: 'US', language: 'en', serp: topUrls },
    { keyword: 'buy gear pump', country: 'US', language: 'en', serp: 'https://example.com/' },
    { keyword: 'buy gear pump', country: 'GB', language: 'en', serp: topUrls },
    { keyword: '如何购买水泵', language: 'zh' },
    { keyword: 'gear gear', language: 'en' }
  ]);
  const result = analyze(rows);
  assert.equal(result[0].intent, 'transactional');
  assert.equal(result[0].longTail, true);
  assert.equal(result[0].topic, result[1].topic);
  assert.equal(result[0].serpGroup, result[1].serpGroup);
  assert.notEqual(result[0].topic, result[2].topic);
  assert.notEqual(result[0].serpGroup, result[2].serpGroup);
  assert.ok(result[3].tokens.length > 1);
  assert.equal(result[3].serpGroup, '');
  assert.deepEqual(frequency(result, 1).find(row => row.phrase === 'gear'), { phrase: 'gear', count: 5, keywords: 4 });
  assert.equal(frequency(result, 2).find(row => row.phrase === 'gear pump').count, 3);
  assert.equal(frequency(result, 4)[0].phrase, 'buy gear pump now');
  assert.deepEqual(frequency(result, 5), []);
  assert.equal(validPage('//example.org'), '');
  assert.equal(validPage('javascript:void(0)'), '');
  assert.equal(validPage('/pumps'), '/pumps');
});

test('XLSX export round-trips CJK, numeric zero and formula-looking strings as text', async () => {
  const matrix = [['keyword', 'volume', 'source'], ['水泵', 0, '=1+1']];
  const blob = await makeXlsx(matrix);
  assert.deepEqual(await readSheet(await blob.arrayBuffer(), 1), matrix);
});
