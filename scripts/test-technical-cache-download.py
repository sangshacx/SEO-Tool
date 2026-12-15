"""Exercise the Technical SEO CSV download in headless Chromium using offline fixtures."""

import csv
import io
import json
from pathlib import Path
import re

from playwright.sync_api import sync_playwright

ORIGIN = "http://technical-report.test"
TARGET = "example.com"
ENDPOINT = "/api/v2/organic/technical-evidence"
CHECKED_AT = "2026-12-09T17:00:00Z"
PAGES = {state: f"https://{TARGET}/{state}" for state in ("observed", "missing", "unavailable")}
FIXTURE = """<!doctype html><meta charset="utf-8">
<button id="fixture-site-switch">Switch test site</button><main></main>
<script type="module">
import { createOrganicIntelligenceWorkspace, mountOrganicIntelligence } from "/v2-organic-intelligence.js";
import { createMarketContext } from "/v2-market-context.js";
const root = document.querySelector("main");
root.append(createOrganicIntelligenceWorkspace());
const context = createMarketContext({ domain: "example.com", location_code: 2840, language_code: "en" });
mountOrganicIntelligence({ root, context });
document.querySelector("#fixture-site-switch").addEventListener("click", () => {
  context.set({ ...context.get(), domain: "other.example" });
});
</script>"""


def verify_download(browser, width, height, *, all_missing=False):
    page = browser.new_page(viewport={"width": width, "height": height}, accept_downloads=True)
    requests = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def route_request(route):
        path = route.request.url.removeprefix(ORIGIN)
        if path == "/":
            route.fulfill(content_type="text/html; charset=utf-8", body=FIXTURE)
        elif re.fullmatch(r"/(?:v2-[a-zA-Z0-9_-]+|src/[a-zA-Z0-9_/-]+)\.js", path):
            module_path = Path(path[1:]) if path.startswith("/src/") else Path(f"public{path}")
            route.fulfill(content_type="text/javascript; charset=utf-8", path=module_path)
        elif path == ENDPOINT:
            body = route.request.post_data_json
            requests.append((route.request.method, body))
            if all_missing or body["page"] == PAGES["missing"]:
                route.fulfill(json={"ok": True, "data": {"available": False}, "meta": {"source": "cache_miss"}})
            elif body["page"] == PAGES["observed"]:
                route.fulfill(json={
                    "ok": True,
                    "data": {
                        "source": "google_url_inspection", "scope": "google_index_snapshot",
                        "requested_page": PAGES["observed"], "robots_txt_state": "DISALLOWED",
                        "page_fetch_state": "BLOCKED_ROBOTS_TXT",
                    },
                    "meta": {"source": "cache", "checked_at": CHECKED_AT, "provider_requests": 0},
                })
            else:
                route.fulfill(status=409, json={"ok": False, "error": {"code": "GSC_PROPERTY_MISMATCH"}})
        else:
            route.abort()

    try:
        page.route("**/*", route_request)
        page.goto(ORIGIN)
        page.get_by_role("tab", name="Opportunities", exact=True).click()
        page.get_by_text("Page & SERP Evidence · 页面诊断", exact=True).click()
        panel = page.locator("[data-v2-technical-cache-report]")
        panel.get_by_text("批量技术诊断 · 仅缓存", exact=True).click()
        export = panel.get_by_role("button", name="导出证据 CSV")
        urls_input = panel.get_by_role("textbox", name="待查 URL")
        read = panel.get_by_role("button", name="读取缓存报告 · $0")
        assert export.is_disabled()
        urls_input.fill("\n".join(PAGES.values()))
        read.click()
        counts = "有缓存证据 0 条 · 无新鲜缓存 3 条 · 读取不可用 0 条" if all_missing else "有缓存证据 1 条 · 无新鲜缓存 1 条 · 读取不可用 1 条"
        page.get_by_text("Google URL Inspection 缓存 · " + counts, exact=True).wait_for()
        assert page.get_by_text("过去 24 小时内没有可用的检查缓存。", exact=True).count() == (3 if all_missing else 1)
        assert page.get_by_text("该 URL 未匹配当前站点的 Search Console 属性。", exact=True).count() == (0 if all_missing else 1)
        with page.expect_download(timeout=10000) as download_event:
            export.click()
        download = download_event.value
        assert download.suggested_filename == "technical-evidence-example.com.csv"
        raw = download.path().read_bytes()
        assert raw.startswith(b"\xef\xbb\xbf")
        observed, missing, unavailable = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
        assert [row["URL"] for row in (observed, missing, unavailable)] == list(PAGES.values())
        assert (missing["Evidence State"], missing["Reason Code"]) == ("cache_miss", "NO_FRESH_CACHE")
        if all_missing:
            for row in (observed, unavailable):
                assert (row["Evidence State"], row["Reason Code"]) == ("cache_miss", "NO_FRESH_CACHE")
        else:
            assert observed["Evidence State"] == "observed"
            assert observed["Source"] == "Google URL Inspection cache"
            assert observed["Checked At"] == CHECKED_AT
            assert observed["Robots"] == "DISALLOWED"
            assert observed["Google Fetch State"] == "BLOCKED_ROBOTS_TXT"
            assert (unavailable["Evidence State"], unavailable["Reason Code"]) == ("unavailable", "GSC_PROPERTY_MISMATCH")
        empty_evidence_rows = (observed, missing, unavailable) if all_missing else (missing, unavailable)
        for row in empty_evidence_rows:
            assert all(row[field] == "" for field in ("Source", "Checked At", "Robots", "Indexing State", "Google Fetch State"))
        before_reset = len(requests)
        urls_input.fill("")
        assert export.is_disabled()
        assert panel.locator("tbody tr").count() == 0
        assert panel.get_by_role("status").text_content() == ""
        assert len(requests) == before_reset

        urls_input.fill("\n".join(PAGES.values()))
        read.click()
        panel.get_by_text("Google URL Inspection 缓存 · " + counts, exact=True).wait_for()
        assert export.is_enabled()
        page.get_by_role("button", name="Switch test site", exact=True).click()
        assert page.locator("[data-v2-organic-target]").input_value() == "other.example"
        assert export.is_disabled()
        assert panel.locator("tbody tr").count() == 0
        assert panel.get_by_role("status").text_content() == ""

        expected_batch = [
            ("POST", {"target": TARGET, "page": url, "kind": "inspection", "allow_google_request": False})
            for url in PAGES.values()
        ]
        assert requests == expected_batch * 2
        assert not errors, errors
        print("TECHNICAL_CSV", json.dumps({
            "viewport": [width, height],
            "scenario": "all_cache_misses" if all_missing else "mixed",
            "rows": 3,
            "google_requests": 0,
        }))
    finally:
        page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            for viewport in ((1440, 900), (390, 844)):
                verify_download(browser, *viewport)
                verify_download(browser, *viewport, all_missing=True)
        finally:
            browser.close()
