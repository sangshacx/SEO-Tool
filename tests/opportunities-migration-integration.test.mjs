import test from "node:test";
import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
test("All tracked migrations apply to a fresh database and preserve seeded legacy rows on upgrade",async()=>{
 const dir=new URL("../migrations/",import.meta.url),files=(await readdir(dir)).filter(x=>x.endsWith(".sql")).sort();
 const db=new DatabaseSync(":memory:");
 for(const f of files.filter(x=>x<"0024"))db.exec(await readFile(new URL(f,dir),"utf8"));
 db.prepare("INSERT INTO site_profiles(domain,label,location_code,location_name,country_iso_code,language_code,language_name,include_subdomains,competitors_json) VALUES(?,?,?,?,?,?,?,?,?)").run("example.com","example",2840,"United States","US","en","English",0,"[]");
 for(const f of files.filter(x=>x>="0024"))db.exec(await readFile(new URL(f,dir),"utf8"));
 assert.equal(db.prepare("SELECT domain FROM site_profiles").get().domain,"example.com");
 for(const name of ["gsc_query_page_market_daily","seo_opportunity_score_snapshots","seo_site_relevance_profiles","gsc_sync_leases","gsc_sync_request_attempts","backlink_prospect_research","translation_daily_usage","backlink_link_observations","backlink_outreach_events"])assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name).name,name);
 assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
 db.close();
});