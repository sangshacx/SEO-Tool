import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { authenticateIntegration, integrationIdentity } from '../src/server/integration/auth.js';
import { protectedResource } from '../src/server/integration/routes.js';
import { availableTools, callTool, tools } from '../src/server/integration/tools.js';
import { safeHandler } from '../src/server/http.js';

const env = {
  MCP_ENABLED: 'true', MCP_RESOURCE: 'https://mcp.example/api/mcp',
  MCP_ISSUER: 'https://oauth.example/', MCP_JWKS_URL: 'https://oauth.example/jwks'
};

test('MCP OAuth discovery and tokens validate issuer, signature, expiry, audience and scope', async t => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'auth', alg: 'RS256' };
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), env.MCP_JWKS_URL);
    return Response.json({ keys: [jwk] });
  });
  const metadataPath = 'https://mcp.example/.well-known/oauth-protected-resource/api/mcp';
  const details = await protectedResource({ request: new Request(metadataPath), env }).json();
  assert.deepEqual(details.authorization_servers, [env.MCP_ISSUER]);
  assert.equal(details.resource, env.MCP_RESOURCE);
  const request = token => new Request(env.MCP_RESOURCE,
    token ? { headers: { authorization: 'Bearer ' + token } } : undefined);
  const token = ({ aud = env.MCP_RESOURCE, iss = env.MCP_ISSUER, expiration = '5m', scope = 'seo:local' } = {}) =>
    new SignJWT({ scope }).setProtectedHeader({ alg: 'RS256', kid: 'auth' }).setIssuer(iss)
      .setAudience(aud).setSubject('user-42').setIssuedAt().setExpirationTime(expiration).sign(privateKey);
  const valid = await token();
  assert.deepEqual([...(await authenticateIntegration(request(valid), env)).scopes], ['seo:local']);
  const invalids = [await token({ aud: 'https://different.example/' }),
    await token({ iss: 'https://another.example/' }), await token({ expiration: 1 }),
    valid.replace(/^[^.]+\.[^.]+\./u, '$&AA')];
  for (const value of invalids) await assert.rejects(authenticateIntegration(request(value), env), { status: 401 });
  await assert.rejects(authenticateIntegration(request(await token({ scope: 'openid' })), env), { status: 403 });
  const unauthorized = await safeHandler(() => authenticateIntegration(request(), env))({});
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers.get('www-authenticate'), /resource_metadata="https:/);
  await assert.rejects(authenticateIntegration(request(valid), { ...env, MCP_ENABLED: 'false' }), { status: 503 });
});

test('paid tools require opt-in, confirmation and reuse the existing metered provider boundary', async () => {
  const identity = { owner: 'fixture-identity', scopes: new Set(['seo:provider']) };
  const input = { domain: 'example.com', country: 'US', language: 'en', confirm_cost: true };
  const disabled = { identity, env: {}, providerHandler: () => assert.fail('Paid request was dispatched') };
  assert.deepEqual(availableTools(identity.scopes, {}), []);
  await assert.rejects(() => callTool('analyze_domain', input, disabled), { code: 'MCP_PAID_DISABLED' });
  const enabled = { ...disabled, env: { MCP_PAID_ENABLED: 'true', DATAFORSEO_ENABLED: 'true' } };
  await assert.rejects(() => callTool('analyze_domain', { ...input, confirm_cost: false }, enabled), { code: 'INVALID_TOOL_ARGUMENTS' });
  const metered = { ...enabled, providerHandler: async (context, authenticate) => {
    assert.equal(await authenticate(), identity.owner);
    assert.deepEqual(context.params.path, ['dataforseo_labs','google','domain_rank_overview','live']);
    assert.equal((await context.request.json())[0].location_code, 2840);
    return Response.json({ cost: 1.23, seo_pro: { queried_at: '2026-01-01T00:00:00Z', cached: true },
      tasks: [{ result: [{ items: [{ target: 'example.com', metrics: { organic: { count: 12, etv: 42 } } }] }] }] });
  } };
  const result = await callTool('analyze_domain', input, metered);
  assert.equal(result.reported_cost_usd, 0);
  assert.equal(result.country, 'US');
  assert.deepEqual(result.result[0].organic, { count: 12, etv: 42 });
});

test('Search Console tool identity cannot be selected from inputs', async () => {
  const principal = { sub: 'google-oauth-42', issuer: env.MCP_ISSUER, scopes: new Set(['seo:gsc']) };
  const unlinked = await integrationIdentity(principal, {});
  const input = { property: 'sc-domain:example.com', start: '2026-01-01', end: '2026-01-05' };
  await assert.rejects(() => callTool('get_gsc_performance', input, { identity: unlinked, env }), { code: 'GSC_SUBJECT_UNLINKED' });
  const linked = await integrationIdentity(principal, { MCP_ACCESS_SUBJECT_MAP: '{"google-oauth-42":"access-owner"}' });
  const mock = async ({ request }, dependencies) => {
    assert.equal(await dependencies.authenticate(), 'access-owner');
    assert.equal(new URL(request.url).searchParams.get('property'), input.property);
    return Response.json({ source: 'Google Search Console', queries: [], pages: [], trend: [] });
  };
  const result = await callTool('get_gsc_performance', input,
    { identity: linked, env: { ...env, GSC_ORIGIN: 'https://seo.example' }, gscHandler: mock });
  assert.equal(result.source, 'Google Search Console');
  await assert.rejects(() => callTool('get_gsc_performance', { ...input, owner: 'other' }, { identity: linked, env }),
    { code: 'INVALID_TOOL_ARGUMENTS' });
  assert.equal(tools.length, 13);
});
