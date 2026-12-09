# SEO-Tool V3 Phase-One Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a reproducible V3 audit baseline, remove verified cross-platform and CI false failures, and record a durable project handover without changing production resources.

**Architecture:** Keep `audit/opportunities-v05` as the audited product baseline and make only verification-layer changes on `codex/v3-audit-handover`. Preserve the cache-first and explicit-cost-guard product behavior. Treat PR #9 as evidence and a selective dependency source, not as a branch to merge wholesale.

**Tech Stack:** Cloudflare Pages Functions, JavaScript ES modules, Node test runner, Python unittest, D1 migrations, GitHub Actions, Playwright.

**Spec:** User-supplied SEO-Tool V3 takeover requirements dated 2026-12-09.

## Global Constraints

- Do not modify `main`, merge existing PRs, deploy production, mutate production D1/KV, or make paid DataForSEO requests.
- All verification must identify data source, environment, and limitations.
- Product-code changes require a failing regression test first.
- Preserve existing work and integrate existing handover records instead of overwriting them.

## Review Focus

- Windows file URLs must become valid filesystem paths without duplicating drive letters.
- Generated artifacts must compare consistently under LF and CRLF checkouts.
- Baseline comparison must report known baseline debt without making every feature run fail.
- Browser evidence must wait for required modules and emit useful state when a UI wait fails.
- Documentation must distinguish current branch evidence, legacy baseline evidence, preview evidence, and untested production state.

---

### Task 1: Cross-platform test harness

**Files:**
- Modify: `tests/dashboard-refresh-preview.test.mjs`
- Modify: `tests/site-dashboard-api.test.mjs`
- Modify: `tests/site-profiles-api.test.mjs`
- Modify: `tests/site-profiles-migration.test.mjs`
- Modify: `scripts/generate-v2-market-catalog.mjs`

**Interfaces:**
- Consumes: WHATWG `URL` objects and generated catalog text.
- Produces: platform-native paths via `fileURLToPath()` and newline-normalized check comparisons.

- [x] Confirm the five existing Windows failures on the unmodified branch.
- [x] Replace URL pathname use at filesystem/process boundaries with `fileURLToPath()`.
- [x] Normalize CRLF/LF only for generated-file comparison; do not alter catalog data.
- [x] Run the five affected tests and confirm they pass.

### Task 2: CI acceptance semantics and browser diagnostics

**Files:**
- Modify: `.github/workflows/opportunities-full-acceptance.yml`
- Modify: `.github/workflows/opportunities-v08-browser.yml`
- Test: `tests/opportunities-ci-contract.test.mjs`

**Interfaces:**
- Consumes: fixed V3 baseline SHA `994505ccc9c2cbadcfd1c5d4217e7a85598c8f72` and the deployed static browser modules.
- Produces: an informational baseline comparison plus a blocking 692-test current-branch regression and diagnosable browser evidence.

- [x] Add a failing workflow-contract test for non-blocking legacy baseline comparison and browser module readiness diagnostics.
- [x] Run the contract test and verify it fails for the expected missing workflow behavior.
- [x] Make the legacy baseline comparison continue after recording its known failures while keeping current-branch regression blocking.
- [x] Wait for `window.BacklinkGapView` before exercising the legacy gap UI and dump page errors, status, label, and request calls on failure.
- [x] Run the contract test and workflow-related regression tests.

### Task 3: Permanent handover records

**Files:**
- Create: `AGENTS.md`
- Create: `PROJECT_STATUS.md`
- Create: `ROADMAP.md`
- Create: `CHANGELOG.md`
- Create: `HANDOVER.md`

**Interfaces:**
- Consumes: repository/PR topology, test logs, migration list, preview browser evidence, and verified limitations.
- Produces: durable instructions and phase-one status for future Codex chats.

- [x] Record branch and PR ancestry without implying either Draft PR is approved.
- [x] Record the 692/692 Linux result, Windows baseline failures, Python runtime blocker, and browser evidence failure separately.
- [x] Document production/preview safety boundaries and paid-request prohibition.
- [x] Record module completion as evidence-backed states rather than invented percentages.

### Task 4: Verification and commit

**Files:**
- Verify all modified files.

- [x] Run affected tests first.
- [x] Run the full Node suite with the no-network preload.
- [x] Parse all JavaScript modules.
- [x] Run Python tests if a local interpreter is available; otherwise cite the latest GitHub evidence and mark local execution blocked.
- [x] Review `git diff`, confirm no secrets or environment identifiers were added beyond existing public preview metadata, and commit on `codex/v3-audit-handover`.
