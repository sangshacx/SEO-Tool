"""Guard tracked additive preview migrations. Never print credentials or row contents."""
import json, os, pathlib, sys, urllib.request, urllib.error
phase=sys.argv[1]
assert phase in ("before","after","coverage")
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
assert "global_fetch_strictly_public" in (cfg["preview"].get("compatibility_flags") or [])
assert cf("/d1/database/"+vd)["name"]==config["database_name"]
def rows(sql):
    r=cf("/d1/database/"+vd+"/query",sql)
    assert len(r)==1 and r[0]["success"] is True
    return r[0]["results"]
expected={x.name for x in pathlib.Path("migrations").glob("*.sql")}
pending_allowed={"0029_translation_daily_usage.sql","0030_backlink_link_observations.sql","0031_backlink_outreach_events.sql"}
assert len(expected)==31 and pending_allowed<=expected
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
elif phase=="after":
    assert actual==expected,"Migration ledger incomplete"
    tables={r["name"] for r in rows("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('seo_site_relevance_profiles','gsc_sync_leases','gsc_sync_request_attempts','gsc_query_page_market_daily','seo_opportunity_score_snapshots','backlink_prospect_research','translation_daily_usage','backlink_link_observations','backlink_outreach_events')")}
    assert tables=={"seo_site_relevance_profiles","gsc_sync_leases","gsc_sync_request_attempts","gsc_query_page_market_daily","seo_opportunity_score_snapshots","backlink_prospect_research","translation_daily_usage","backlink_link_observations","backlink_outreach_events"}
    print("PASS: 31/31 tracked migrations applied; all nine required tables present. Production database was not queried or migrated.")
    report=rows("""SELECT COUNT(*) AS saved_domains, COALESCE(SUM(CASE WHEN r.prospect_id IS NOT NULL THEN 1 ELSE 0 END),0) AS researched_domains FROM backlink_opportunities p LEFT JOIN backlink_prospect_research r ON r.prospect_id=p.id WHERE p.own_domain='great-ocean-waterproof.com'""")[0]
    report["observations"]=rows("""SELECT COUNT(*) AS n FROM backlink_link_observations o JOIN backlink_opportunities p ON p.id=o.prospect_id WHERE p.own_domain='great-ocean-waterproof.com'""")[0]["n"]
    report["outreach_events"]=rows("""SELECT COUNT(*) AS n FROM backlink_outreach_events e JOIN backlink_opportunities p ON p.id=e.prospect_id WHERE p.own_domain='great-ocean-waterproof.com'""")[0]["n"]
    print("BACKLINK_READINESS_JSON "+json.dumps(report))

else:
    # Read-only aggregates for the selected public site; never query tokens or raw keywords.
    from datetime import datetime, timezone, timedelta
    assert actual==expected,"Migration ledger incomplete"
    now=datetime.now(timezone.utc)
    end=(now.date()-timedelta(days=3))
    start=end-timedelta(days=89)
    site=rows("SELECT sp.id, m.property FROM site_profiles sp LEFT JOIN gsc_site_mappings m ON m.site_profile_id=sp.id WHERE sp.domain='great-ocean-waterproof.com'")
    if len(site)!=1 or not site[0].get("property"):
        print("COVERAGE_JSON "+json.dumps({"mapped":False}))
        sys.exit(0)
    sid=int(site[0]["id"])
    prop=site[0]["property"].replace("'","''")
    sets=["query","page","query_page","query_page_country_device"]
    ledger=rows(f"""SELECT target_date,dimension_sets_json,truncated_sets_json,status,row_limit_per_set FROM gsc_sync_runs WHERE site_profile_id={sid} AND property='{prop}' AND target_date BETWEEN '{start}' AND '{end}' ORDER BY id DESC""")
    latest={}
    for r in ledger:
        try:
            dims=json.loads(r["dimension_sets_json"])
            capped=json.loads(r["truncated_sets_json"])
            if not isinstance(dims,list) or not isinstance(capped,list): continue
        except (ValueError,TypeError): continue
        for dim in dims:
            if dim in sets:
                latest.setdefault((r["target_date"],dim), "retry" if r["status"]!="success" else "capped" if dim in capped else "synced")
    result={}
    for n in (28,56,90):
        counts={}
        for dim in sets:
            states=[latest.get(((end-timedelta(days=i)).isoformat(),dim),"missing") for i in range(n)]
            counts[dim]={k:states.count(k) for k in ("synced","capped","retry","missing")}
        result[str(n)]=counts
    today=now.date().isoformat()
    budget=rows(f"""SELECT COUNT(*) AS global_used,COALESCE(SUM(CASE WHEN property='{prop}' THEN 1 ELSE 0 END),0) AS property_used FROM gsc_sync_request_attempts WHERE utc_day='{today}'""")[0]
    report={"mapped":True,"end":str(end),"windows":result,"budget":{"global_used":budget["global_used"],"property_used":budget["property_used"],"remaining":max(0,min(120-budget["global_used"],60-budget["property_used"]))},"site_profile_saved":bool(rows(f"SELECT revision FROM seo_site_relevance_profiles WHERE site_profile_id={sid}")),"joint_rows_last_28_days":rows(f"SELECT COUNT(*) AS n FROM gsc_query_page_market_daily WHERE site_profile_id={sid} AND property='{prop}' AND date BETWEEN '{end-timedelta(days=27)}' AND '{end}'")[0]["n"]}
    print("COVERAGE_JSON "+json.dumps(report))
