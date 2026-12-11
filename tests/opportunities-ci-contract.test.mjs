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

test("Cloudflare preflight requires main and readiness requires the requested preview and complete ledger", async () => {
  const config = await readFile(new URL("../.github/workflows/opportunities-cloudflare-preflight.yml", import.meta.url), "utf8");
  const readiness = await readFile(new URL("../scripts/opportunities-preview-readiness.py", import.meta.url), "utf8");
  assert.ok(config.includes('p.get("production_branch")=="main"'));
  assert.ok(readiness.includes("latest=matching_deployments[0] if matching_deployments else None"));
  assert.ok(readiness.includes('not report.get("pending_migrations")'));
  assert.ok(readiness.includes('report["wildcard_policy_check"]=="no_bypass_seen"'));
  assert.doesNotMatch(readiness, /operator_ui_wildcard_confirmed/);
});

test("the Pages Functions acceptance job uses only local bindings and no deployment credentials", async () => {
  const job = acceptance.split("pages-functions:")[1]?.split("baseline-comparison:")[0] ?? "";
  const script = await readFile(new URL("../scripts/verify-dataforseo-pages.sh", import.meta.url), "utf8");
  assert.match(job, /bash scripts\/verify-dataforseo-pages\.sh/);
  assert.doesNotMatch(job, /secrets\.|continue-on-error/);
  assert.match(script, /--binding DATAFORSEO_ENABLED=false --kv "CACHE=\$cache_id" --d1 "DB=\$database_id"/);
  assert.match(script, /d1 migrations apply DB --local/);
  assert.match(script, /--binding CACHE --local/);
  assert.match(script, /pages dev .*--ip 127\.0\.0\.1/);
  assert.match(script, /cat > wrangler\.jsonc/);
  assert.doesNotMatch(script, /--remote|pages deploy|pages dev .*--config/);
});
