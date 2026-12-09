"""Guard tracked additive preview migrations. Never print credentials or row contents."""
import json, os, pathlib, sys, urllib.request, urllib.error
phase=sys.argv[1]
assert phase in ("before","after")
token=os.environ["CLOUDFLARE_API_TOKEN"]
account=os.environ["CLOUDFLARE_ACCOUNT_ID"]
base=f"https://api.cloudflare.com/client/v4/accounts/{account}"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
opener=urllib.request.build_opener(NoRedirect())
def cf(path,sql=None):
    req=urllib.request.Request(base+path,headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},data=json.dumps({"sql":sql}).encode() if sql else None)
    with opener.open(req,timeout=30) as r: p=json.load(r)
    assert p.get("success") is True,"Cloudflare read failed"
    return p["result"]
p=cf("/pages/projects/seo-tool")
assert p["name"]=="seo-tool" and p["production_branch"]=="main" and p["subdomain"]=="seo-tool-dme.pages.dev"
cfg=p["deployment_configs"]
def bind(env,kind,name,field):
    v=cfg[env][kind][name]
    return v.get(field) or v.get("id") if isinstance(v,dict) else v
pd=bind("production","d1_databases","DB","database_id")
vd=bind("preview","d1_databases","DB","database_id")
pk=bind("production","kv_namespaces","CACHE","namespace_id")
vk=bind("preview","kv_namespaces","CACHE","namespace_id")
config=json.loads(pathlib.Path("wrangler.migrations.jsonc").read_text())["d1_databases"][0]
assert pd and vd and pd!=vd and vd==config["database_id"] and config["database_name"]=="seo-pro-v2-preview"
assert pk and vk and pk!=vk
assert cf("/d1/database/"+vd)["name"]==config["database_name"]
def rows(sql):
    r=cf("/d1/database/"+vd+"/query",sql)
    assert len(r)==1 and r[0]["success"] is True
    return r[0]["results"]
expected={x.name for x in pathlib.Path("migrations").glob("*.sql")}
pending_allowed={"0024_gsc_query_page_market_daily.sql","0025_seo_opportunity_score_snapshots.sql"}
assert len(expected)==25 and pending_allowed<=expected
actual={r["name"] for r in rows("SELECT name FROM d1_migrations ORDER BY name")}
assert not actual-expected and expected-pending_allowed<=actual
if phase=="before":
    # User confirmed successful authenticated browser access and wildcard email-only policy.
    # Recheck anonymous rejection on the active preview alias, not the production host.
    for path in ("/v2.html","/api/v2/sites"):
        try:
            with opener.open("https://audit-opportunities-v05.seo-tool-dme.pages.dev"+path,timeout=20) as r: status=r.status
        except urllib.error.HTTPError as e: status=e.code
        assert status in (401,403,302,303,307,308),f"Anonymous preview unexpectedly returned {status}"
    assert expected-actual<=pending_allowed
    for name in pending_allowed:
        sql=pathlib.Path("migrations",name).read_text()
        import re
        statements=[x.strip() for x in re.sub(r"--[^\n]*","",sql).split(";") if x.strip()]
        assert all(re.match(r"CREATE (?:TABLE|INDEX) IF NOT EXISTS\b",x,re.I) for x in statements)
    print("Verified preview-only D1/KV isolation; anonymous preview denied; pending: "+", ".join(sorted(expected-actual)))
else:
    assert actual==expected,"Migration ledger incomplete"
    tables={r["name"] for r in rows("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('gsc_query_page_market_daily','seo_opportunity_score_snapshots')")}
    assert tables=={"gsc_query_page_market_daily","seo_opportunity_score_snapshots"}
    print("PASS: 25/25 tracked migrations applied; both new tables present. Production database was not queried or migrated.")
