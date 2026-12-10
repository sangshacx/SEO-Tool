import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet } from "../functions/api/v2/gsc/sitemaps.js";
import { dashboardDatabase, seedProfile } from "./dashboard-test-helpers.mjs";
import { encryptSecret } from "../src/v2/security/secret-crypto.js";
import { saveGscConnection, saveGscMapping } from "../src/v2/storage/gsc-connections.js";

const key = Buffer.alloc(32, 9).toString("base64");
const access = { "cf-access-jwt-assertion": "test-access" };
const request = (query, headers = access) => new Request("https://preview.example/api/v2/gsc/sitemaps?" + query, { headers });

test("GSC sitemaps only reads the stored property and retains distinct errors, zeros and unknown dates", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const { d1 } = await dashboardDatabase();
  await seedProfile(d1, { domain: "own.example" });
  const encrypted = await encryptSecret("fixture-refresh", key);
  await saveGscConnection(d1, { ...encrypted, scope: "readonly", tokenType: "Bearer" });
  const property = "https://own.example/blog/";
  await saveGscMapping(d1, { siteDomain: "own.example", property, propertyType: "url_prefix", permissionLevel: "siteOwner" });
  const calls = [];
  const items = [{
    path: "https://own.example/blog/sitemap.xml",
    lastSubmitted: "2026-12-05T10:00:00Z",
    isSitemapsIndex: true, isPending: false, errors: "0", warnings: "2",
    contents: [{ type: "web", submitted: "0", indexed: "3" }, { type: "image", submitted: "invalid" }],
  }];
  globalThis.fetch = async (url, options) => {
    calls.push([String(url), options.method]);
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "fixture-access", expires_in: 3600, scope: "readonly", token_type: "Bearer" });
    }
    return Response.json({ sitemap: items });
  };
  const env = { DB: d1, GOOGLE_OAUTH_CLIENT_ID: "fixture-id", GOOGLE_OAUTH_CLIENT_SECRET: "fixture-secret", GSC_TOKEN_ENCRYPTION_KEY: key };
  assert.equal((await onRequestGet({ request: request("site_domain=own.example", {}), env })).status, 401);
  assert.equal((await onRequestGet({ request: request("site_domain=own.example", { ...access, origin: "https://other.example" }), env })).status, 403);
  assert.equal((await onRequestGet({ request: request("site_domain=unknown.example"), env })).status, 409);
  assert.equal(calls.length, 0);
  const response = await onRequestGet({ request: request("site_domain=own.example&property=sc-domain:unrelated.example"), env });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.data.property, property);
  assert.equal(payload.meta.provider_requests, 1);
  assert.equal(payload.meta.actual_cost_usd, 0);
  assert.deepEqual(calls.map(([url, method]) => [url, method]), [
    ["https://oauth2.googleapis.com/token", "POST"],
    ["https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(property) + "/sitemaps", "GET"],
  ]);
  assert.deepEqual(payload.data.rows[0], {
    path: items[0].path, type: null, is_index: true, pending: false,
    last_submitted: "2026-12-05T10:00:00.000Z", last_downloaded: null, errors: 0, warnings: 2,
    contents: [{ type: "web", submitted: 0 }, { type: "image", submitted: null }],
  });
  assert.doesNotMatch(JSON.stringify(payload), /fixture-access|fixture-refresh|indexed/);
});
