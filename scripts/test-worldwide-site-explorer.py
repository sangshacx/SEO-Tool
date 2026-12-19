"""Offline Chromium smoke test. Serve repository assets locally and intercept all APIs."""
import csv
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = (Path(__file__).resolve().parents[1] / "public").resolve()
ORIGIN = "https://fixture.seo.invalid"
mimetypes.add_type("text/javascript", ".js")


def fixture(report, worldwide):
    rows = []
    for i in range(53):
        row = {"keyword": "test" if i < 2 else f"term {i}", "position": 53 - i}
        if worldwide and i != 52:
            if i % 2:
                row.update(location_code=2380, location_name="Italy", language_code="it")
            else:
                row.update(location_code=2036, location_name="Australia", language_code="en")
        if report == "pages":
            row = {"url": f"https://example.com/{i}", "organic_keywords": i + 1}
        rows.append(row)
    data = {"target": "example.com", "items": rows, "provider_total_count": 1234}
    if worldwide:
        data["scope"] = "worldwide"
    return {"ok": True, "data": data, "meta": {"cached": True, "cached_from_depth": 500,
            "cached_at": "2026-12-15T04:00:00Z", "actual_cost_usd": 0, "provider_requests": 0}}


def check(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height}, service_workers="block")
    errors, reports, delayed = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error"
            and not msg.text.startswith("Failed to load resource: the server responded with a status of 409") else None)
    hold = False

    def intercept(route):
        req = route.request
        url = urlsplit(req.url)
        if url.netloc != "fixture.seo.invalid":
            route.abort()
            return
        if not url.path.startswith("/api/"):
            file = (ROOT / url.path.lstrip("/")).resolve()
            if file.is_relative_to(ROOT) and file.is_file():
                route.fulfill(path=file, content_type=mimetypes.guess_type(file)[0] or "application/octet-stream")
            else:
                route.fulfill(status=404)
            return
        if url.path == "/api/v2/sites":
            sites = [{"domain": "example.com", "label": "Test", "location_code": 2036, "language_code": "en"}]
            route.fulfill(json={"ok": True, "data": sites})
            return
        if url.path == "/api/v2/organic/history" and req.method == "GET":
            if "location_code=2036" not in url.query or "language_code=en" not in url.query:
                errors.append("Wrong history market")
            route.fulfill(json={"ok": True, "data": {"items": []}})
            return
        if url.path.startswith("/api/v2/organic/"):
            body = req.post_data_json
            report = url.path.rsplit("/", 1)[1]
            reports.append((report, body))
            if hold:
                delayed.append(route)
                return
            route.fulfill(json=fixture(report, body.get("scope") == "worldwide"))
            return
        if url.path == "/api/v2/ai/visibility" and req.method == "POST":
            # The existing site context subscriber reads the AI cache on initial mount.
            if req.post_data_json.get("allow_live_request") or req.post_data_json.get("force_refresh"):
                errors.append("Unexpected AI provider consent")
        elif req.method != "GET":
            errors.append("Unexpected write " + url.path)
        route.fulfill(json={"ok": True, "data": {}})

    def csv_rows(selector):
        with page.expect_download() as download:
            page.locator(selector).click()
        with download.value.path().open(encoding="utf-8-sig", newline="") as output:
            return list(csv.DictReader(output))

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width

    page.route("**/*", intercept)
    page.goto(ORIGIN + "/v2.html#website", wait_until="domcontentloaded")
    page.set_default_timeout(5000)
    scope = page.locator("[data-v2-organic-scope]")
    country = page.locator("[data-v2-market-country]")
    run = page.locator("[data-v2-organic-run]")
    paid = page.locator("[data-v2-organic-allow-paid]")
    export = '[data-v2-organic-export="current_page"]'
    market_filter = page.locator('[data-v2-organic-filter="rowMarket"]')
    expect(country).to_be_enabled()
    expect(scope).to_be_visible()
    expect(scope).to_have_value("worldwide")
    expect(country).to_be_hidden()
    expect(page.locator("[data-v2-organic-target]")).to_have_value("example.com")
    assert not reports
    run.click()
    expect(market_filter).to_be_visible()
    expect(page.locator("[data-v2-organic-keywords-scope]")).to_contain_text("全球")
    expect(page.locator("[data-v2-organic-translate]")).to_be_disabled()
    expect(page.locator("[data-v2-organic-keywords-scope]")).to_contain_text("2026-12-15")
    expect(page.locator("[data-v2-organic-count]")).to_contain_text("1,234")
    expect(page.locator("[data-v2-organic-body]")).to_contain_text("Italy · it")
    fits()
    if os.getenv("EXPLORER_SCREENSHOTS"):
        page.evaluate("scrollTo(0,0)")
        page.screenshot(path=f"explorer-{width}.png")
    page.locator("[data-v2-organic-next]").click()
    exported = csv_rows(export)
    assert len(exported) == 3 and exported[-1]["Row Language Code"] == ""
    assert exported[-1]["Page"] == "2" and exported[-1]["Report Scope"] == "worldwide"
    market_filter.select_option("2380/it")
    exported = csv_rows('[data-v2-organic-export="all_loaded_matches"]')
    assert len(exported) == 26 and all(row["Row Language Code"] == "it" for row in exported)
    for tab in ("pages", "changes"):
        page.locator(f'[data-v2-organic-tab="{tab}"]').click()
        page.locator(f"[data-v2-organic-{tab}-run]").click()
        expect(page.locator(f"[data-v2-organic-{tab}-scope]")).to_contain_text("全球")
        if tab == "changes":
            page.locator('[data-v2-organic-changes-filter="rowMarket"]').select_option("2036/en")
            page.locator('[data-v2-organic-changes-filter="sort"]').select_option("position")
        rows = csv_rows(f'[data-v2-organic-report-export="{tab}"][data-export-scope="current_page"]')
        assert rows[0]["Report Scope"] == "worldwide"
        if tab == "changes":
            assert len(rows) == 26 and rows[0]["Organic Position"] == "3"
        fits()
    assert [r for r, _ in reports] == ["keywords", "pages", "changes"]
    assert all(body == {"target": "example.com", "scope": "worldwide", "depth": 500,
                        "allow_live_request": False} for _, body in reports), reports
    paid.check()
    scope.select_option("market")
    expect(paid).not_to_be_checked()
    expect(country).to_be_visible()
    expect(country).to_have_value("Australia")
    expect(page.locator(export)).to_be_disabled()
    expect(market_filter).to_be_hidden()
    run.click()
    expect(page.locator("[data-v2-organic-keywords-scope]")).to_contain_text("Australia")
    assert reports[-1][1] == {"target": "example.com", "depth": 500, "location_code": 2036,
                             "language_code": "en", "allow_live_request": False}
    expect(page.locator("[data-v2-organic-translate]")).to_be_enabled()
    assert "Report Scope" not in csv_rows(export)[0]
    fits()
    scope.select_option("worldwide")
    hold = True
    with page.expect_request("**/api/v2/organic/keywords"):
        run.click()
    expect(run).to_be_disabled()
    scope.select_option("market")
    delayed.pop().fulfill(json=fixture("keywords", True))
    expect(run).to_be_enabled()
    expect(page.locator(export)).to_be_disabled()
    expect(page.locator("[data-v2-organic-body]")).not_to_contain_text("term 1")
    scope.select_option("worldwide")
    hold = False
    for tab in ("competitors", "history"):
        page.locator(f'[data-v2-organic-tab="{tab}"]').click()
        expect(scope).to_be_hidden()
        expect(country).to_be_visible()
        if tab == "competitors":
            page.locator("[data-v2-organic-competitors-run]").click()
            expect(page.locator("[data-v2-organic-competitors-scope]")).to_contain_text("Australia")
            assert reports[-1] == ("competitors", {"target": "example.com", "location_code": 2036,
                                                    "language_code": "en", "allow_live_request": False})
    hold = True
    page.locator('[data-v2-organic-tab="overview"]').click()
    expect(scope).to_have_value("worldwide")
    expect(country).to_be_hidden()
    assert not errors, errors
    assert len(reports) == 6 and not delayed
    with page.expect_request("**/api/v2/organic/keywords"):
        run.click()
    expect(run).to_be_disabled()
    delayed.pop().fulfill(json=fixture("keywords", False))
    expect(page.locator("[data-v2-organic-status]")).to_contain_text("范围不匹配")
    expect(page.locator(export)).to_be_disabled()
    with page.expect_request("**/api/v2/organic/keywords"):
        run.click()
    expect(run).to_be_disabled()
    delayed.pop().fulfill(status=409, json={"ok": False, "error": {"code": "LIVE_REQUEST_CONFIRMATION_REQUIRED"}})
    expect(page.locator("[data-v2-organic-status]")).to_contain_text("Quick")
    expect(paid).not_to_be_checked()
    assert not errors and len(reports) == 8
    assert all(body["allow_live_request"] is False for _, body in reports)
    print(f"PASS {width}x{height} worldwide scope, filters, sorting, CSV, paging, stale results and consent")
    page.close()


with sync_playwright() as playwright:
    chromium = playwright.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    for dimensions in [(1440, 900), (1024, 768), (390, 844)]:
        check(chromium, *dimensions)
    chromium.close()
