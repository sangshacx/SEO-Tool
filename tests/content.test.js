import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBrief, planContent, preparePages } from '../public/js/content/strategy.js';
import { pageRecords, readStrategyCsv } from '../public/js/content/files.js';

const page = (url, extras = {}) => ({
  url, title: 'Gear pump', language: 'en', country: 'US', ...extras
});

test('inventory accepts multilingual CSV, normalizes links and rejects unsafe URLs', async () => {
  const file = new File(['url,title,links,language\nhttps://example.com/a,水泵,"/b | javascript:alert(1)",zh\n'], 'inventory.csv');
  const input = pageRecords(await readStrategyCsv(file));
  const normalized = preparePages([...input, { url: 'https://name:pass@example.com/', title: 'Rejected' }]);
  assert.equal(normalized.pages[0].title, '水泵');
  assert.deepEqual(normalized.pages[0].links, ['https://example.com/b']);
  assert.equal(normalized.skipped, 1);
  assert.throws(() => pageRecords([['url','URL'], ['a','b']]), { message: 'DUPLICATE_HEADER' });
  assert.throws(() => pageRecords([['url'], ...Array.from({ length: 301 }, () => ['a'])]), { message: 'PAGE_LIMIT' });
});

test('one B2B topic maps related terms to the same existing product and suggests a category', () => {
  const category = page('https://example.com/pumps/', { title: 'Industrial pump category', page_type: 'category' });
  const own = page('https://example.com/pumps/gears', {
    title: 'Gear pump', keywords: 'buy gear pump', updated_at: '2023-05-01', page_type: 'product', translation_key: 'gear'
  });
  const translated = page('https://example.com/fr/pompes', {
    title: 'Pompe à engrenages', language: 'fr', country: 'FR', keywords: 'pompe', translation_key: 'gear'
  });
  const competitorRows = [
    page('https://first.example.com/pump', { keywords: 'buy gear pump now', text: 'pressure compatibility material' }),
    page('https://rival.org/pump', { keywords: 'buy gear pump now', text: 'pressure compatibility testing' })
  ];
  // A www variant of the analyzed host is excluded from competitor evidence.
  competitorRows.push(page('https://www.example.com/ignored', { keywords: 'buy gear pump now' }));
  const plan = planContent({ ownRows: [category, own, translated], competitorRows, type: 'b2b',
    country: 'US', keywords: [{ keyword: 'buy gear pump', volume: '11', source: 'Fixture', date: '2024-01-01' }] },
    Date.parse('2026-06-01'));
  const topic = plan.topics.find(row => row.intent === 'transactional');
  assert.equal(topic.action, 'update');
  assert.equal(topic.target, own.url);
  assert.equal(topic.parentCategory, category.url);
  assert.equal(topic.pageType, 'product');
  assert.equal(topic.domains.length, 2);
  assert.equal(topic.keywords.length, 2);
  assert.equal(topic.sources[0].country, 'US');
  assert.equal(topic.terms[0].pages, 2);
  assert.equal(topic.keywordGaps[0].evidence.length, 2);
  assert.equal(plan.variants[0].pages.length, 2);
  assert.match(makeBrief(topic, 'b2b', { angle: '<unsafe>' }), /### Dimensions, operating ranges, and test conditions/);
  assert.doesNotMatch(makeBrief(topic, 'b2b', { angle: '<unsafe>' }), / <unsafe>/);
});

test('gap rules require independent competitor domains before suggesting a new page', () => {
  const rivalA = page('https://rival-one.com/guide', { keywords: 'how to choose a pump' });
  const rivalB = page('https://rival-two.com/guide', { keywords: 'how to choose a pump' });
  const differentMarket = { ...rivalB, country: 'GB' };
  const noEvidence = planContent({ ownRows: [], competitorRows: [rivalA, differentMarket] });
  assert.equal(noEvidence.topics.length, 2);
  assert.ok(noEvidence.topics.every(row => row.action === 'research'));
  const independent = planContent({ ownRows: [], competitorRows: [rivalA, rivalB] });
  assert.equal(independent.topics[0].action, 'reviewNew');
  assert.equal(independent.topics[0].target, '');
});

test('near-duplicate and link suggestions stay within the intended data scope', () => {
  const text = 'gear pump pressure flow internal external industrial design rotation speed viscosity sizing efficiency operating motor fluid inlet outlet installation instructions material steel seal cooling';
  const ownRows = [
    page('https://example.com/a', { text, links: 'https://another.org/target' }),
    page('https://example.com/b', { text }),
    page('https://example.com/fr', { text, language: 'fr' }),
    page('https://another.org/target', { text })
  ];
  const plan = planContent({ ownRows, competitorRows: [] });
  assert.ok(plan.duplicates.some(row => row.first.endsWith('/a') && row.second.endsWith('/b')));
  assert.ok(!plan.duplicates.some(row => row.first.endsWith('/fr') || row.second.endsWith('/fr')));
  assert.ok(plan.links.noInbound.includes('https://another.org/target'));
  assert.ok(plan.links.suggestions.every(row => new URL(row.from).host === new URL(row.to).host));
});
