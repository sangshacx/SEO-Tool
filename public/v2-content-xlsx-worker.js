import { readSheet } from "./vendor/keyword-xlsx.js";
import { prepareContentXlsxImport } from "./v2-content-xlsx-import.js";

self.onmessage = async ({ data: { bytes, sheet, scope, existing } }) => {
  try {
    const rows = await readSheet(bytes, sheet);
    self.postMessage({ result: prepareContentXlsxImport(rows, scope, existing) });
  } catch (error) {
    const validationErrors = ["MISSING_HEADER", "DUPLICATE_HEADER", "ROW_LIMIT", "PLAN_LIMIT"];
    const code = validationErrors.includes(error.message) ? error.message
      : error.name === "SheetNotFoundError" ? "INVALID_SHEET" : "INVALID_WORKBOOK";
    self.postMessage({ error: code });
  }
};
