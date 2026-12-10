import assert from "node:assert/strict";
import test from "node:test";
import { contentPlanCsv, contentScope } from "../public/v2-content-scope.js";
import { prepareContentXlsxImport, validateContentWorkbook } from "../public/v2-content-xlsx-import.js";
import { readSheet, writeSheet } from "../public/vendor/keyword-xlsx.js";

const italy = contentScope({ domain: "example.com", location_code: 2380, language_code: "it" });

test("XLSX keyword import keeps existing items and rejects mismatched scope", () => {
  const existing = [{ keyword: "membrana tpo", intent: "commercial" }];
  const result = prepareContentXlsxImport([
    ["关键词", "Market Scope", "Language Code", "Location Code", "Priority"],
    ["Membrana TPO", italy.key, "it", 2380, 91],
    ["membrana pvc", italy.key, "IT", 2380, 90],
    [" MEMBRANA PVC ", "", "it", "2380", 44],
    ["roof coating", "example.com:2840:en", "en", 2840, 90],
    ["drainage", "", "en", 2380, 91],
    [null, "", "it", 2380, null],
  ], italy, existing);
  assert.deepEqual(result, { keywords: ["membrana pvc"], duplicates: 2, mismatched: 2, invalid: 1 });
  assert.deepEqual(existing, [{ keyword: "membrana tpo", intent: "commercial" }]);
});

test("XLSX keyword import requires an unambiguous header and respects plan capacity", () => {
  assert.throws(() => prepareContentXlsxImport([["Volume"], [12]], italy, []), /MISSING_HEADER/);
  assert.throws(() => prepareContentXlsxImport([["Keyword", "关键词"], ["a", "b"]], italy, []), /DUPLICATE_HEADER/);
  const full = Array.from({ length: 100 }, (_, index) => ({ keyword: "term " + index }));
  assert.throws(() => prepareContentXlsxImport([["Keyword"], ["new term"]], italy, full), /PLAN_LIMIT/);
});

test("archive validation accepts a normal workbook and rejects an invalid short file", async () => {
  const data = await writeSheet([
    { sheet: "One", data: [[{ type: String, value: "Keyword" }], [{ type: String, value: "first" }]] },
    { sheet: "Two", data: [[{ type: String, value: "Keyword" }], [{ type: String, value: "second" }]] },
  ]).toBlob();
  const bytes = await data.arrayBuffer();
  assert.doesNotThrow(() => validateContentWorkbook(bytes));
  assert.throws(() => validateContentWorkbook(new ArrayBuffer(4)), /INVALID_WORKBOOK/);
  assert.deepEqual(await readSheet(bytes, 2), [["Keyword"], ["second"]]);
});

test("exported workbook keywords remain plain text in Content Plan CSV", () => {
  const [header, row] = contentPlanCsv([{ keyword: "=literal", source: "xlsx" }], italy).split("\r\n");
  assert.match(header, /"Market Scope","Input Source"/);
  assert.ok(row.startsWith(`"'=literal",`));
  assert.match(row, /"example.com:2380:it","xlsx"$/);
});
