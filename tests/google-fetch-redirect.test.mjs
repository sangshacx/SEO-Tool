import assert from "node:assert/strict";
import test from "node:test";
import { exchangeGoogleAuthorizationCode, refreshGoogleAccessToken, revokeGoogleToken } from "../src/v2/providers/google-oauth.js";
import { listGscProperties } from "../src/v2/providers/google-search-console.js";

test("Google OAuth and GSC requests reject redirects in the Pages runtime", async context => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push(url);
    if (options.redirect === "error") throw new TypeError("Invalid redirect value");
    assert.equal(options.redirect, "manual");
    return new Response(null, { status: 307, headers: { Location: "https://redirect.example/elsewhere" } });
  };
  const client = { clientId: "mock", clientSecret: "mock" };
  const redirect = { code: "GOOGLE_OAUTH_UNEXPECTED_REDIRECT", httpStatus: 502 };
  await assert.rejects(exchangeGoogleAuthorizationCode({
    ...client, code: "mock", redirectUri: "https://site.example/callback",
  }), redirect);
  await assert.rejects(refreshGoogleAccessToken({ ...client, refreshToken: "mock" }), redirect);
  await assert.rejects(revokeGoogleToken("mock"), redirect);
  await assert.rejects(listGscProperties({ accessToken: "mock" }), { code: "GSC_UNEXPECTED_REDIRECT", httpStatus: 502 });
  assert.equal(requests.length, 4);
  assert.ok(requests.every(url => new URL(url).hostname.endsWith(".googleapis.com")));
});
