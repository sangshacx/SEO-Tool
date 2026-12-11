"""Read-only cloud preflight; never log API credentials, raw responses, or site records."""
import json, os, pathlib, re, sys, urllib.request, urllib.error, urllib.parse
token=os.environ.get("CLOUDFLARE_API_TOKEN","")
account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","")
if not token or not account:
    sys.exit("BLOCKED: missing Cloudflare credentials")
base="https://api.cloudflare.com/client/v4/accounts/"+urllib.parse.quote(account,safe="")
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
opener=urllib.request.build_opener(NoRedirect())
def request(url,headers=None,body=None):
    try:
        with opener.open(urllib.request.Request(url,headers=headers or {},data=body),timeout=20) as r:
            return r.status,dict(r.headers),r.read(2_000_000)
    except urllib.error.HTTPError as e:
        return e.code,dict(e.headers),b""
    except Exception:
        return 0,{},b""
def cf(path,query=None):
    # The only POST is a literal read-only SELECT against the verified preview DB.
    data=json.dumps({"sql":query}).encode() if query else None
    status,_,raw=request(base+path,{"Authorization":"Bearer "+token,"Content-Type":"application/json"},data)
    try:
        p=json.loads(raw)
        if status==200 and p.get("success") is True: return p["result"],p.get("result_info",{})
    except (ValueError,KeyError,TypeError): pass
    return None,{"http_status":status}
project,_=cf("/pages/projects/seo-tool")
if not isinstance(project,dict) or project.get("name")!="seo-tool": sys.exit("BLOCKED: project unavailable")
host=project.get("subdomain","")
if not re.fullmatch(r"[a-z0-9-]+\.pages\.dev",host): sys.exit("BLOCKED: unverified project hostname")
target_branch=os.environ.get("PREVIEW_BRANCH") or "audit/opportunities-v05"
cfg=project.get("deployment_configs",{})
def binding(env,kind,name,field):
    val=(cfg.get(env,{}).get(kind) or {}).get(name)
    return (val.get(field) or val.get("id")) if isinstance(val,dict) else val
pd=binding("production","d1_databases","DB","database_id")
vd=binding("preview","d1_databases","DB","database_id")
pk=binding("production","kv_namespaces","CACHE","namespace_id")
vk=binding("preview","kv_namespaces","CACHE","namespace_id")
expected=json.loads(pathlib.Path("wrangler.migrations.jsonc").read_text())["d1_databases"][0]["database_id"]
isolated=bool(pd and vd and pd!=vd and vd==expected and pk and vk and pk!=vk and project.get("production_branch")=="main")
report={"resource_isolation":isolated,"production_branch":project.get("production_branch"),"project_hostname":host,"requested_preview_branch":target_branch}
def provider_switch(env_vars):
    switch=(env_vars or {}).get("DATAFORSEO_ENABLED")
    if switch is None: return "unset"
    if not isinstance(switch,dict) or switch.get("type")!="plain_text": return "unverifiable"
    value=switch.get("value")
    if not isinstance(value,str): return "unverifiable"
    value=value.strip().lower()
    if value=="false": return "disabled"
    if value=="true": return "enabled"
    return "invalid"
report["preview_dataforseo_switch"]=provider_switch(cfg.get("preview",{}).get("env_vars"))
source=project.get("source") or {}
source_cfg=source.get("config") or {}
report["git_source_type"]=source.get("type") or "not_configured"
report["preview_deployment_setting"]=source_cfg.get("preview_deployment_setting")
report["preview_branch_includes"]=source_cfg.get("preview_branch_includes")
report["preview_branch_excludes"]=source_cfg.get("preview_branch_excludes")
if not isolated:
    print(json.dumps(report,indent=2));sys.exit("BLOCKED: resource isolation")
deps,info=cf("/pages/projects/seo-tool/deployments?env=preview")
def known_url(value):
    try:
        u=urllib.parse.urlsplit(value)
        if u.scheme=="https" and u.hostname and u.hostname.endswith("."+host) and u.hostname.count(".")==host.count(".")+1 and not u.port and not u.username and not u.password:
            return "https://"+u.hostname
    except (ValueError,TypeError): pass
    return None
latest=None
if isinstance(deps,list):
    candidates=[d for d in deps if d.get("environment")=="preview" and (d.get("latest_stage") or {}).get("status")=="success"]
    matching_deployments=[d for d in candidates if (d.get("deployment_trigger") or {}).get("metadata",{}).get("branch")==target_branch]
    matching_deployments.sort(key=lambda d:d.get("created_on",""),reverse=True)
    latest=matching_deployments[0] if matching_deployments else None
    report["preview_deployments_listed"]=len(deps)
    report["preview_branches_sample"]=sorted({str((d.get("deployment_trigger") or {}).get("metadata",{}).get("branch") or "unknown") for d in candidates})[:20]
    report["latest_preview_branch"]=(latest.get("deployment_trigger") or {}).get("metadata",{}).get("branch") if latest else None
    report["latest_preview_commit"]=(latest.get("deployment_trigger") or {}).get("metadata",{}).get("commit_hash") if latest else None
    report["deployed_preview_dataforseo_switch"]=provider_switch(latest.get("env_vars")) if latest else None
    checked_commit=os.environ.get("GITHUB_SHA")
    report["latest_preview_matches_checked_commit"]=bool(latest and checked_commit and report["latest_preview_commit"]==checked_commit)
else: report["deployment_list_unavailable"]=info.get("http_status")
# Read Access metadata; permissions can be missing. A wildcard alone is not proof of effective policies.
apps=[]
apps_read=True
for page in range(1,11):
    batch,info=cf("/access/apps?per_page=100&page="+str(page))
    if not isinstance(batch,list):
        apps_read=False;report["access_metadata_http_status"]=info.get("http_status");break
    apps.extend(batch)
    if len(batch)<100 or (info.get("total_pages") and page>=info["total_pages"]): break
else: apps_read=False
wildcard="*."+host
matching=[]
for a in apps:
    domains=[a.get("domain"),*(a.get("self_hosted_domains") or [])]
    for dest in a.get("destinations") or []:
        if isinstance(dest,dict): domains.extend([dest.get("uri"),dest.get("hostname"),dest.get("domain")])
    def full_domain(value):
        if not isinstance(value,str): return None
        return re.sub(r"^https?://","",value.strip(),flags=re.I).rstrip("/").lower()
    if any(full_domain(d)==wildcard for d in domains):
        matching.append(a)
report["access_metadata_available"]=apps_read
report["full_host_wildcard_app_present"]=bool(matching) if apps_read else None
report["access_service_token_configured"]=bool(os.environ.get("CF_ACCESS_CLIENT_ID") and os.environ.get("CF_ACCESS_CLIENT_SECRET"))
# Do not log application names, IDs, policy expressions or credentials.
report["wildcard_policy_check"]="unverified"
if matching and apps_read:
    policy_check=True
    for a in matching:
        pol,_=cf("/access/apps/"+urllib.parse.quote(str(a.get("id","")),safe="")+"/policies?per_page=100")
        if not isinstance(pol,list) or not pol or len(pol)>=100 or any(str(p.get("decision","")).lower() in ("bypass","non_identity") for p in pol):
            policy_check=False
    report["wildcard_policy_check"]="no_bypass_seen" if policy_check else "requires_review"
# Probe only already deployed, verified pages.dev hosts; don't follow redirects.
urls=[]
if latest:
    urls=[known_url(latest.get("url")),*[known_url(v) for v in latest.get("aliases") or []]]
urls=list(dict.fromkeys(u for u in urls if u))[:4]
def access_reject(status,headers):
    loc=next((v for k,v in headers.items() if k.lower()=="location"),"")
    try: h=urllib.parse.urlsplit(loc).hostname or ""
    except ValueError: h=""
    # A generic 401/403 may be application middleware, not Access edge. For anonymous
    # UI and API, require an actual Access login redirect or explicit Access response header.
    return (status in (301,302,303,307,308) and h.endswith(".cloudflareaccess.com")) or (status in (401,403) and any(k.lower()=="cf-access-authenticated-user-email" or k.lower()=="cf-access-denied" for k in headers))
probes=[]
for url in urls:
    s,h,_=request(url+"/api/v2/sites")
    root_s,root_h,_=request(url+"/v2.html")
    result={"host":urllib.parse.urlsplit(url).hostname,"api_anonymous_status":s,"api_anonymous_rejected":access_reject(s,h),"ui_anonymous_status":root_s,"ui_anonymous_rejected":access_reject(root_s,root_h)}
    cid=os.environ.get("CF_ACCESS_CLIENT_ID",""); secret=os.environ.get("CF_ACCESS_CLIENT_SECRET","")
    if cid and secret and result["api_anonymous_rejected"]:
        auth_status,_,raw=request(url+"/api/v2/sites",{"CF-Access-Client-Id":cid,"CF-Access-Client-Secret":secret})
        try: data=json.loads(raw); result["authorized_cache_route_ok"]=auth_status==200 and data.get("ok") is True and isinstance(data.get("data"),list) and data.get("meta",{}).get("actual_cost_usd")==0
        except (ValueError,TypeError): result["authorized_cache_route_ok"]=False
        result["authorized_http_status"]=auth_status
    else: result["authorized_cache_route_ok"]=None
    probes.append(result)
report["existing_preview_probes"]=probes
# D1 API query is POST by protocol, but SQL here is fixed SELECT; no migration or write.
ledger,info=cf("/d1/database/"+urllib.parse.quote(vd,safe="")+"/query","SELECT name FROM d1_migrations ORDER BY name;")
if isinstance(ledger,list) and len(ledger)==1 and ledger[0].get("success") is True:
    actual={r["name"] for r in ledger[0].get("results",[]) if isinstance(r.get("name"),str)}
    wanted={p.name for p in pathlib.Path("migrations").glob("*.sql")}
    report["migration_ledger_available"]=True
    report["migrations_applied_count"]=len(actual)
    report["pending_migrations"]=sorted(wanted-actual)
    report["unexpected_migrations"]=sorted(actual-wanted)
else:
    report["migration_ledger_available"]=False
    report["migration_ledger_http_status"]=info.get("http_status")
report["existing_preview_edge_protected"]=bool(probes) and all(p["api_anonymous_rejected"] and p["ui_anonymous_rejected"] for p in probes)
report["existing_preview_authenticated_verified"]=bool(probes) and all(p["authorized_cache_route_ok"] is True for p in probes)
report["ready_for_manual_preview_review"]=bool(
    latest and report["existing_preview_edge_protected"]
    and report["migration_ledger_available"]
    and not report.get("pending_migrations") and not report.get("unexpected_migrations")
    and report["wildcard_policy_check"]=="no_bypass_seen"
)
# Service credentials may not be configured because the policy intentionally only allows a person.
# Human authenticated smoke tests are still required; never weaken the existing policy.
print(json.dumps(report,indent=2))
if not report["ready_for_manual_preview_review"]:
    sys.exit("BLOCKED: one or more preview readiness checks need review")
print("Read-only preflight complete. No migration, deployment, Access changes or provider requests executed.")
