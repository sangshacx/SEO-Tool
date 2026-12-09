import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const acceptance = await readFile(new URL("../.github/workflows/opportunities-full-acceptance.yml", import.meta.url), "utf8");
const browser = await readFile(new URL("../.github/workflows/opportunities-v08-browser.yml", import.meta.url), "utf8");

test("current-branch regression stays blocking while the immutable legacy baseline is advisory", () => {
  const current = acceptance.split("full-regression:")[1]?.split("baseline-comparison:")[0] ?? "";
  const baseline = acceptance.split("baseline-comparison:")[1] ?? "";

  assert.match(current, /node --import \.\/tests\/no-network-preload\.mjs --test tests\/\*\.test\.mjs/);
  assert.doesNotMatch(current, /continue-on-error:\s*true/);
  assert.match(baseline, /ref:\s*994505ccc9c2cbadcfd1c5d4217e7a85598c8f72/);
  assert.match(baseline, /continue-on-error:\s*true/);
  assert.match(baseline, /GITHUB_STEP_SUMMARY/);
});

test("browser evidence waits for the gap module and prints actionable state on timeout", () => {
  assert.match(browser, /wait_for_function\("window\.BacklinkGapView\?\.createBacklinkGapRequestGate"\)/);
  assert.ok(browser.includes("location.hash = 'opportunities'"));
  assert.ok(browser.includes('page.locator("#backlinkGapBtn").click()'));
  assert.match(browser, /BROWSER_EVIDENCE_STATE/);
  assert.match(browser, /page_errors/);
  assert.match(browser, /gap_calls/);
});

test("browser pagination expectations include the total returned by the fixture", () => {
  for (const page of [1, 2, 3]) {
    assert.ok(browser.includes(`第 ${page} / 3 页`), `missing page label for page ${page}`);
  }
});
