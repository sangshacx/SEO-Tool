"""Read-only MCP-specific release checks. Never disclose provider credentials or resource IDs."""
import datetime
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

token = os.environ.get("CLOUDFLARE_API_TOKEN")
account = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
branch = os.environ.get("GITHUB_REF_NAME")
sha = os.environ.get("GITHUB_SHA")
if not token or not account or branch not in ("main", "codex/sunny-seo-mcp-labs") or not re.fullmatch(r"[a-f0-9]{40}", sha or ""):
    sys.exit("BLOCKED: release context unavailable")
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None
opener = urllib.request.build_opener(NoRedirect())
base = "https://api.cloudflare.com/client/v4/accounts/" + urllib.parse.quote(account, safe="")
def cf(path, sql=None):
    # Only POST allowed here is the typed, literal aggregate SELECT below.
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
    body = json.dumps({"sql": sql}).encode() if sql else None
    try:
        with opener.open(urllib.request.Request(base + path, headers=headers, data=body), timeout=15) as response:
            result = json.loads(response.read(2_000_000))
        if result.get("success") is True:
            return result.get("result")
    except (urllib.error.URLError, ValueError, TimeoutError):
        pass
    return None
p = cf("/pages/projects/seo-tool")
if not isinstance(p, dict) or p.get("name") != "seo-tool" or p.get("subdomain") != "seo-tool-dme.pages.dev":
    sys.exit("BLOCKED: expected Pages project unavailable")
cfg = p.get("deployment_configs", {})
prod, prev = cfg.get("production", {}), cfg.get("preview", {})
def binding(c, kind, name, field):
    v = (c.get(kind) or {}).get(name)
    return (v.get(field) or v.get("id")) if isinstance(v, dict) else v
def value(c, name):
    v = (c.get("env_vars") or {}).get(name)
    return v.get("value") if isinstance(v, dict) and v.get("type") == "plain_text" else None
pd, vd = (binding(c, "d1_databases", "DB", "database_id") for c in (prod, prev))
pk, vk = (binding(c, "kv_namespaces", "CACHE", "namespace_id") for c in (prod, prev))
expected = json.loads(pathlib.Path("wrangler.migrations.jsonc").read_text())["d1_databases"][0]["database_id"]
mcp_names = ("SEO_MCP_TEAM", "SEO_MCP_AUD", "SEO_MCP_EMAIL", "SEO_MCP_HOST")
report = {
    "production_branch_is_main": p.get("production_branch") == "main",
    "isolated_d1_kv": bool(pd and vd and pd != vd and vd == expected and pk and vk and pk != vk),
    "preview_provider_disabled": value(prev, "DATAFORSEO_ENABLED") == "false",
    "production_provider_enabled": value(prod, "DATAFORSEO_ENABLED") == "true",
    "production_mcp_config_present": all(k in (prod.get("env_vars") or {}) for k in mcp_names),
    # This release does not expose a live OAuth-enabled MCP in preview.
    # No production Access credentials may be copied into the preview configuration.
    "preview_mcp_auth_not_configured": not any(k in (prev.get("env_vars") or {}) for k in mcp_names),
}
if not all(report.values()):
    print(json.dumps(report, indent=2))
    sys.exit("BLOCKED: binding or provider/OAuth isolation not verified")
env = "production" if branch == "main" else "preview"
latest = None
for _ in range(18):
    deployments = cf("/pages/projects/seo-tool/deployments?env=" + env)
    candidates = [d for d in (deployments or []) if d.get("environment") == env and ((d.get("deployment_trigger") or {}).get("metadata") or {}).get("branch") == branch and ((d.get("deployment_trigger") or {}).get("metadata") or {}).get("commit_hash") == sha]
    latest = next((d for d in candidates if (d.get("latest_stage") or {}).get("status") == "success"), None)
    if latest:
        break
    time.sleep(5)
report["deployment_matches_commit"] = bool(latest)
report["commit"] = sha
report["environment"] = env
if not latest:
    print(json.dumps(report, indent=2))
    sys.exit("BLOCKED: expected commit not deployed successfully")
if env == "preview":
    report["deployed_preview_provider_disabled"] = value(latest, "DATAFORSEO_ENABLED") == "false"
    report["deployed_preview_mcp_auth_not_configured"] = not any(k in (latest.get("env_vars") or {}) for k in mcp_names)
    url = latest.get("url", "")
    host = urllib.parse.urlsplit(url).hostname or ""
    if not re.fullmatch(r"[a-z0-9-]+\.seo-tool-dme\.pages\.dev", host):
        sys.exit("BLOCKED: unexpected preview host")
else:
    host = "seo-tool-dme.pages.dev"
report["host"] = host
body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "no-auth-release-check", "version": "1"}}}).encode()
status = None
try:
    with opener.open(urllib.request.Request("https://" + host + "/mcp", data=body, headers={"Content-Type":"application/json","Accept":"application/json, text/event-stream"}), timeout=20) as response:
        status = response.status
except urllib.error.HTTPError as e:
    status = e.code
except (urllib.error.URLError, TimeoutError):
    pass
report["anonymous_mcp_http_status"] = status
report["anonymous_mcp_rejected"] = status in (401, 403)
# Report only aggregate month spend/reservations, never rows, credentials or IDs.
month = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y-%m")
assert re.fullmatch(r"\d{4}-\d{2}", month)
sql = "SELECT COALESCE(SUM(micros),0) AS total_micros, COUNT(*) AS entries, COALESCE(SUM(CASE WHEN settled=0 THEN micros ELSE 0 END),0) AS reserved_micros FROM seo_mcp_charges_v1 WHERE month='" + month + "';"
ledger = cf("/d1/database/" + urllib.parse.quote(pd, safe="") + "/query", sql)
report["ledger_month"] = month
if isinstance(ledger, list) and len(ledger) == 1 and ledger[0].get("success") is True and len(ledger[0].get("results", [])) == 1:
    row = ledger[0]["results"][0]
    if all(isinstance(row.get(k), int) and row[k] >= 0 for k in ("total_micros", "entries", "reserved_micros")):
        report["ledger_total_usd"] = row["total_micros"] / 1_000_000
        report["ledger_reservations_usd"] = row["reserved_micros"] / 1_000_000
        report["ledger_entries"] = row["entries"]
        report["ledger_under_limit"] = row["total_micros"] <= 10_000_000
report["ledger_readable"] = "ledger_under_limit" in report
print(json.dumps(report, indent=2))
if not all(report[k] for k in ("deployment_matches_commit", "anonymous_mcp_rejected", "ledger_readable", "ledger_under_limit")) or (env == "preview" and not all(report[k] for k in ("deployed_preview_provider_disabled", "deployed_preview_mcp_auth_not_configured"))):
    sys.exit("BLOCKED: deployed route or shared ledger checks need review")
