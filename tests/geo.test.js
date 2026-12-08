import assert from 'node:assert/strict';
import { test } from 'node:test';
import { annotateObservations, brandProfiles, normalizeObservations, phrasePresent, summarize } from '../public/js/geo/observations.js';
import { evidenceReview, inspectJsonLd, recommendations, SCORE_VERSION } from '../public/js/geo/evidence.js';
import { geoCsv } from '../public/js/geo/files.js';

const brand = { name: 'Acme', domain: 'acme.example', aliases: '阿克米' };
const rival = { name: 'Rival', domain: 'rival.example' };
const sample = (more = {}) => ({ engine: 'Fixture engine', prompt: 'Select a gearbox', market: 'us',
  language: 'en', observed_at: '2026-01-15', answer: 'Try ACME and Rival.', ...more });

test('observations keep valid provenance, deduplicate and distinguish missing citation capture', async () => {
  const file = new File(['engine,prompt,market,language,observed_at,answer\r\nFixture,"Question, with comma",US,en,2026-01-15,"answer\r\nnext line"\r\n'], 'geo.csv');
  const imported = await geoCsv(file, 'samples');
  assert.equal(imported[0].answer, 'answer\r\nnext line');
  const { rows, skipped, duplicates, ignoredUrls } = normalizeObservations([
    sample(), sample(), sample({ engine: 'Different', observed_at: '2026-02-30' }),
    sample({ engine: 'Other', answer: '', citations_status: 'captured' }),
    sample({ engine: 'Third', citations_status: 'captured', citations: 'https://acme.example/#one | javascript:alert(1)' }),
    sample({ engine: 'Fourth', citations: 'https://rival.example/' })
  ]);
  assert.equal(skipped, 1);
  assert.equal(duplicates, 1);
  assert.equal(ignoredUrls, 1);
  assert.deepEqual(rows.map(row => row.citationCoverage), ['unknown','captured','partial','partial']);
  assert.equal(rows[2].citations[0], 'https://acme.example/');
});

test('mention and citation denominators remain independent and domain matching respects boundaries', () => {
  assert.equal(phrasePresent('ACMECO', 'Acme'), false);
  assert.equal(phrasePresent('建议选择阿克米减速机。', '阿克米'), true);
  const brands = brandProfiles(brand, [rival]);
  assert.throws(() => brandProfiles(brand, [{ name: 'Rival', domain: 'sub.acme.example' }]), { message: 'DUPLICATE_BRAND' });
  const { rows } = normalizeObservations([
    sample({ citations_status: 'captured', citations: 'https://docs.acme.example/model | https://acme.example.other.test/' }),
    sample({ engine: 'Other', answer: 'Rival lists torque limits.', citations: 'https://acme.example/' }),
    sample({ engine: 'Third', answer: '', citations_status: 'captured', citations: 'https://rival.example/' })
  ]);
  const observations = annotateObservations(rows, brands, ['torque']);
  const report = summarize(observations, brands);
  assert.equal(report.answerSamples, 2);
  assert.equal(report.citationSamples, 2);
  assert.deepEqual(observations[1].entities, ['torque']);
  assert.equal(report.comparison[0].citationObservations, 2);
  assert.equal(report.comparison[0].capturedCitationHits, 1);
  assert.equal(report.comparison[0].citationRate, 0.5);
  assert.equal(report.comparison[0].mentionRate, 0.5);
  assert.equal(report.sources.find(row => row.domain === 'acme.example.other.test').brand, null);
  assert.equal(summarize([], brands).comparison[0].citationRate, null);
});

test('JSON-LD and evidence scores report only checked snapshot fields with explainable signals', () => {
  const jsonld = '{"@context":"https://schema.org","@graph":[{"@type":"Product"},{"@type":["Organization","WebPage"]}]}';
  assert.deepEqual(inspectJsonLd(jsonld), { status: 'recognized', types: ['Organization','WebPage','Product'], typedEntities: 2 });
  assert.equal(inspectJsonLd('{"@type":"Product"}').status, 'review');
  assert.equal(inspectJsonLd('{"@type":').status, 'invalid');
  assert.equal(inspectJsonLd(' '.repeat(64001) + '{}').status, 'limit');
  const checked = evidenceReview([
    { url: 'https://acme.example/gears#model', title: 'Torque ratings', author: 'Engineering', updated_at: '2026-02-30',
      evidence_urls: 'https://example.org/test | javascript:alert(1)', jsonld },
    { url: 'https://rival.example/', title: 'Other site' }
  ], brand.domain, ['torque','IP rating'], '2026-12-01');
  assert.equal(checked.skipped, 1);
  const [page] = checked.pages;
  assert.equal(page.score, 60);
  assert.equal(page.scoreVersion, SCORE_VERSION);
  assert.deepEqual(page.missing, ['IP rating']);
  assert.deepEqual(page.external, ['https://example.org/test']);
});

test('recommendations retain sample references and never create new observations', () => {
  const brands = brandProfiles(brand, [rival]);
  const { rows } = normalizeObservations([sample({ answer: 'Rival is a supplier.', citations: 'https://acme.example/spec' })]);
  const observations = annotateObservations(rows, brands);
  const pages = evidenceReview([{ url: 'https://acme.example/' }], brand.domain).pages;
  const result = recommendations(observations, summarize(observations, brands).comparison, pages);
  assert.deepEqual(result.map(row => row.key), ['sample','competitor','page','missingPage']);
  assert.ok(result.every(row => row.kind === 'recommendation'));
  assert.deepEqual(result[1].evidence, ['S1']);
});
