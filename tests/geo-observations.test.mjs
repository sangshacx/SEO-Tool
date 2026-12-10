import assert from "node:assert/strict";
import test from "node:test";
import { parseManualGeoCsv, summarizeManualGeo } from "../public/v2-geo-observations.js";

const header = "engine,prompt,market,language,observed_at,answer,citations,citations_status,source\n";

test("manual GEO reads quoted CSV and reports separate evidence denominators per market, language and engine", () => {
  const full = 'ChatGPT,"Question, one",US,en,2026-12-01,"Acme says ""yes""\nwith evidence",https://docs.example.com/a#intro,captured,Log 1';
  const input = header + [
    full,
    full,
    "ChatGPT,Question two,US,en,2026-12-02,Acmeville stood out,https://example.com.evil.test/,captured,Log 2",
    "ChatGPT,Question three,US,en,2026-12-03,,https://example.com/b,partial,Log 3",
    "ChatGPT,Question four,US,en,2026-12-04,,,captured,Log 4",
    "ChatGPT,Question five,US,en,2026-12-31,,https://example.com/c|invalid,captured,Log 5",
    "ChatGPT,Question six,US,en,2026-02-30,Acme,,,Log 6",
    "ChatGPT,Domanda,IT,it,2026-12-05,Acme,,,Log 7",
    "Gemini,Question,US,en,2026-12-05,Acme,,,Log 8",
  ].join("\n");
  const imported = parseManualGeoCsv(input);
  assert.equal(imported.rows.length, 7);
  assert.equal(imported.duplicates, 1);
  assert.equal(imported.skipped, 1);
  assert.equal(imported.ignoredUrls, 1);
  assert.equal(imported.rows[0].answer, 'Acme says "yes"\nwith evidence');
  const groups = summarizeManualGeo(imported.rows, "example.com", "Acme");
  assert.equal(groups.length, 3);
  const us = groups.find(group => group.engine === "ChatGPT" && group.market === "US");
  assert.deepEqual([us.answerSamples, us.mentions, us.citationSamples, us.citationHits, us.observedCitationHits], [2, 1, 3, 1, 3]);
  assert.equal(us.rows[0].citations[0], "https://docs.example.com/a");
  assert.equal(us.rows[4].citationCoverage, "partial");
});

test("manual GEO preserves missing coverage, handles localized names, and rejects invalid CSV", () => {
  const { rows } = parseManualGeoCsv(header + "Gemini,問題,TW,zh-Hant,2026-12-01T10:30:00+08:00,建議使用海洋防水,,,");
  const [group] = summarizeManualGeo(rows, "example.com", "海洋");
  assert.equal(group.language, "zh-hant");
  assert.equal(group.mentions, 1);
  assert.equal(group.citationSamples, 0);
  assert.throws(() => parseManualGeoCsv("engine,prompt"), /SAMPLE_HEADER/);
  assert.throws(() => parseManualGeoCsv(header + '"unclosed'), /INVALID_CSV/);
  assert.throws(() => parseManualGeoCsv(header.trimEnd() + ",source"), /DUPLICATE_HEADER/);
  assert.throws(() => parseManualGeoCsv(header + "x\n".repeat(1501)), /ROW_LIMIT/);
});
