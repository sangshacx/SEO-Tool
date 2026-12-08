import { mcpRoute, restRoute } from '../src/server/integration/routes.js';
import { gscRoute } from '../src/server/gsc/routes.js';
import { GSC_SCOPE } from '../src/server/gsc/google.js';
import { getConnection } from '../src/server/gsc/oauth.js';
import { generateBase64EncryptionKey, decryptSecret } from '../src/server/gsc/crypto.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { requireUser } from '../src/server/access.js';
import { safeHandler } from '../src/server/http.js';
import { handleProvider } from '../src/server/provider.js';
import { normalizeTasks, endpoints } from '../src/server/policy.js';
import { usageSummary } from '../src/server/ledger.js';
import { workspace } from '../src/server/workspace.js';
import { csvCell } from '../public/js/ui.js';

const endpoint = 'backlinks/summary/live';
const auth = async request => request.headers.get('test-owner') || 'alice';
const callProvider = (context, send) => safeHandler(c => handleProvider(c, auth, send))(context);
const runWorkspace = (context, resource) => safeHandler(c => workspace(c, resource, auth))(context);

function fixture(t, overrides = {}) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../migrations/0001_foundation.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0002_search_console.sql', import.meta.url), 'utf8'));
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      function bind(...values) {
        return {
          run: async () => ({ meta: statement.run(...values) }),
          first: async () => statement.get(...values) ?? null,
          all: async () => ({ results: statement.all(...values) })
        };
      }
      return { bind };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
  const env = {
    SEO_DB: db,
    DATAFORSEO_ENABLED: 'true',
    DATAFORSEO_LOGIN: 'fixture-user',
    DATAFORSEO_PASSWORD: 'fixture-value',
    DATAFORSEO_MAX_TASK_MICROS: JSON.stringify({ [endpoint]: 1000 }),
    DATAFORSEO_DAILY_BUDGET_MICROS: '2000',
    ...overrides
  };
  return { db, env };
}

function context(env, { owner, method = 'POST', target = 'example.com', path = endpoint, body, search = '' } = {}) {
  const url = 'https://seo.example/api/' + path + search;
  return {
    env, params: { path: path.split('/') },
    request: new Request(url, {
      method,
      headers: { 'content-type': 'application/json', origin: 'https://seo.example', 'test-owner': owner ?? 'alice' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? [{ target }])
    })
  };
}

function provider(cost = 0.0005) {
  return Response.json({ status_code: 20000, cost, tasks: [{ status_code: 20000, result: [] }] });
}

test('Access validates signature, issuer, audience, expiry and same-origin writes', async t => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const key = { ...await exportJWK(publicKey), kid: 'local', alg: 'RS256' };
  const env = { ACCESS_ISSUER: 'https://fixture.cloudflareaccess.com', ACCESS_AUD: 'seo-demo' };
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(String(url));
    return Response.json({ keys: [key] });
  });
  const token = (audience, exp = '5m') => new SignJWT({ email: 'demo@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'local' }).setIssuedAt().setExpirationTime(exp)
    .setIssuer(env.ACCESS_ISSUER).setAudience(audience).setSubject('person-1').sign(privateKey);
  const request = (assertion, origin = 'https://seo.example') => new Request('https://seo.example/api/test', {
    method: 'POST', headers: { 'cf-access-jwt-assertion': assertion, origin }
  });
  const validToken = await token(env.ACCESS_AUD);
  assert.equal(await requireUser(request(validToken), env), 'person-1');
  assert.deepEqual(urls, [env.ACCESS_ISSUER + '/cdn-cgi/access/certs']);
  await assert.rejects(() => requireUser(request(validToken, 'https://other.example'), env), { code: 'CROSS_ORIGIN' });
  await assert.rejects(() => requireUser(request(''), env), { code: 'SIGN_IN_REQUIRED' });
  await assert.rejects(() => requireUser(request(validToken.replace(/^[^.]+\.[^.]+\./, '$&AA')), env), { code: 'INVALID_SESSION' });
  const wrongAud = await token('another-app');
  await assert.rejects(() => requireUser(request(wrongAud), env), { code: 'INVALID_SESSION' });
  const expired = await token(env.ACCESS_AUD, 1);
  await assert.rejects(() => requireUser(request(expired), env), { code: 'INVALID_SESSION' });
});

test('provider allowlist covers all legacy request paths and rejects unexpected fields', () => {
  const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const literals = [...app.matchAll(/(?:\/api\/dataforseo\/|['"])([a-z_]+\/[a-z_]+\/(?:[a-z_]+\/)?live(?:\/advanced)?)/g)]
    .map(match => match[1]);
  assert.deepEqual([...new Set(literals)].sort(), Object.keys(endpoints).sort());
  assert.throws(() => normalizeTasks(endpoint, [{ target: 'example.com', unknown: true }]), { code: 'INVALID_TASK_FIELD' });
  assert.throws(() => normalizeTasks('appendix/user_data', [{ target: 'example.com' }]), { code: 'ENDPOINT_FORBIDDEN' });
  const filters = ['how','what','why','which','when','where','who','can','does','is ']
    .flatMap((word, i) => [...(i ? ['or'] : []), 'keyword', 'like', '%' + word + '%']);
  assert.equal(normalizeTasks('dataforseo_labs/google/keyword_ideas/live', [{keywords:['test'], filters}])[0].filters.length, 39);
});

test('provider charges once across concurrent duplicates, canonicalizes fields, and scopes cache to owner', async t => {
  const { env, db } = fixture(t);
  let confirmDispatch;
  let complete;
  const dispatched = new Promise(resolve => { confirmDispatch = resolve; });
  const response = new Promise(resolve => { complete = resolve; });
  let calls = 0;
  const send = async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.dataforseo.com/v3/' + endpoint);
    assert.equal(options.headers.authorization, 'Basic ' + btoa('fixture-user:fixture-value'));
    assert.equal(options.redirect, 'manual');
    confirmDispatch();
    return response;
  };
  const first = callProvider(context(env, { body: [{ target: 'example.com', include_subdomains: true }] }), send);
  await dispatched;
  const second = await callProvider(context(env, { body: [{ include_subdomains: true, target: 'example.com' }] }), send);
  assert.equal(second.status, 409);
  complete(provider());
  const fresh = await (await first).json();
  const cached = await (await callProvider(context(env, { body: [{ include_subdomains: true, target: 'example.com' }] }), send)).json();
  assert.equal(cached.seo_pro.cached, true);
  assert.equal(cached.seo_pro.run_id, fresh.seo_pro.run_id);
  assert.equal(calls, 1);
  const alice = await usageSummary(db, 'alice');
  assert.equal(alice.reported_micros, 500);
  const bob = await callProvider(context(env, { owner: 'bob', body: [{ target: 'example.com', include_subdomains: true }] }), async () => provider());
  assert.equal((await bob.json()).seo_pro.cached, false);
});

test('atomic budget blocks concurrent overspend across users', async t => {
  const { env } = fixture(t, { DATAFORSEO_DAILY_BUDGET_MICROS: '1000' });
  let calls = 0;
  const send = async () => { calls++; return provider(0.001); };
  const results = await Promise.all([
    callProvider(context(env), send),
    callProvider(context(env, { owner: 'bob', target: 'example.org' }), send)
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 429]);
  assert.equal(calls, 1);
});

test('uncertain cost keeps reservation, rate limit caps requests, and disabled provider skips dispatch', async t => {
  const { env, db } = fixture(t, { SEO_RATE_PER_MINUTE: '2' });
  const send = async () => { throw new Error('private transport details'); };
  const failed = await callProvider(context(env), send);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /private transport details/);
  assert.equal((await callProvider(context(env), send)).status, 409);
  assert.equal((await callProvider(context(env, { target: 'other.example' }), send)).headers.has('retry-after'), true);
  assert.equal((await usageSummary(db, 'alice')).reserved_micros, 1000);
  const disabled = await callProvider(context({ ...env, DATAFORSEO_ENABLED: 'false' }, { owner: 'bob' }),
    async () => assert.fail('unexpected upstream request'));
  assert.equal(disabled.status, 503);
});

test('reported price outside configured ceiling opens the endpoint circuit for the UTC day', async t => {
  const { env } = fixture(t, { DATAFORSEO_DAILY_BUDGET_MICROS: '10000' });
  const expensive = await callProvider(context(env), async () => provider(0.002));
  assert.equal((await expensive.json()).code, 'PRICE_CEILING_EXCEEDED');
  const next = await callProvider(context(env, { target: 'other.example' }), async () => assert.fail('unexpected dispatch'));
  assert.equal(next.status, 429);
});

test('project migration is idempotent, owner-scoped, and history results are private', async t => {
  const { env } = fixture(t);
  const post = () => runWorkspace(context(env, { body: { domains: ['HTTPS://Example.COM/path', '例子.测试'] } }), 'projects');
  assert.equal((await (await post()).json()).projects.length, 2);
  assert.equal((await (await post()).json()).projects.length, 2);
  const other = await runWorkspace(context(env, { method: 'GET', owner: 'bob' }), 'projects');
  assert.deepEqual((await other.json()).projects, []);
  const removed = await runWorkspace(context(env, { method: 'DELETE', body: { domain: 'example.com' } }), 'projects');
  assert.equal((await removed.json()).projects.length, 1);
  const saved = await callProvider(context(env), async () => provider());
  const { seo_pro } = await saved.json();
  const options = { method: 'GET', search: '?id=' + seo_pro.run_id };
  assert.equal((await runWorkspace(context(env, options), 'history')).status, 200);
  assert.equal((await runWorkspace(context(env, { ...options, owner: 'bob' }), 'history')).status, 404);
});

test('CSV cell escaping preserves delimiters and neutralizes formulas', () => {
  assert.equal(csvCell('red, "blue"'), '"red, ""blue"""');
  assert.equal(csvCell('  =1+1'), '"\'  =1+1"');
  assert.equal(csvCell(-5), '"-5"');
});

test('GSC OAuth binds PKCE state to an owner, encrypts tokens, and rejects replay', async t => {
  const { env, db } = fixture(t, {
    GSC_ORIGIN: 'https://seo.example', GSC_CLIENT_ID: 'google-fixture', GSC_CLIENT_SECRET: 'fixture-secret',
    GSC_ENCRYPTION_KEY: generateBase64EncryptionKey()
  });
  const routes = (action, { owner = 'alice', method = 'GET', query = '', body } = {}) =>
    safeHandler(c => gscRoute(c, { authenticate: auth, send }))( {
      request: new Request('https://seo.example/api/gsc/' + action + query, {
        method, headers: { 'test-owner': owner, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {})
      }), params: { action }, env
    });
  let exchanged = 0;
  let revoked = 0;
  let challenge;
  const send = async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (url.endsWith('/revoke')) {
      assert.equal(options.body.get('token'), 'fixture-refresh');
      revoked++;
      return new Response(null);
    }
    if (url.endsWith('/token') && options.body.get('grant_type') === 'authorization_code') {
      const verifier = options.body.get('code_verifier');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      assert.equal(Buffer.from(digest).toString('base64url'), challenge);
      exchanged++;
      return Response.json({ refresh_token: 'fixture-refresh', scope: GSC_SCOPE });
    }
    if (url.endsWith('/token')) return Response.json({ access_token: 'fixture-access' });
    assert.equal(options.headers.authorization, 'Bearer fixture-access');
    if (url.endsWith('/sites')) return Response.json({ siteEntry: [{ siteUrl: 'sc-domain:example.com', permissionLevel: 'siteOwner' }] });
    if (url.endsWith('/sitemaps')) return Response.json({ sitemap: [{ path: 'https://example.com/sitemap.xml' }] });
    if (url.endsWith('/index:inspect')) {
      assert.equal(JSON.parse(options.body).inspectionUrl, 'https://example.com/page');
      return Response.json({ inspectionResult: { indexStatusResult: { verdict: 'PASS' } } });
    }
    assert.fail('Unexpected Google request');
  };
  const connect = await routes('connect', { method: 'POST' });
  const authorization = new URL((await connect.json()).url);
  challenge = authorization.searchParams.get('code_challenge');
  assert.equal(authorization.searchParams.get('scope'), GSC_SCOPE);
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorization.searchParams.has('client_secret'), false);
  const query = '?code=fixture&state=' + authorization.searchParams.get('state');
  assert.match((await routes('callback', { owner: 'bob', query })).headers.get('location'), /gsc=invalid/);
  assert.match((await routes('callback', { query })).headers.get('location'), /gsc=connected/);
  assert.match((await routes('callback', { query })).headers.get('location'), /gsc=invalid/);
  assert.equal(exchanged, 1);
  const stored = await getConnection(db, 'alice');
  assert.notEqual(stored.ciphertext, 'fixture-refresh');
  await assert.rejects(decryptSecret(stored, env.GSC_ENCRYPTION_KEY, 'bob'));
  assert.equal((await routes('properties', { owner: 'bob' })).status, 409);
  assert.equal((await routes('sitemaps', { query: '?property=sc-domain:another.example' })).status, 403);
  assert.equal((await routes('sitemaps', { query: '?property=sc-domain:example.com' })).status, 200);
  assert.equal((await routes('inspect', { method: 'POST', query: '?property=sc-domain:example.com', body: { url: 'https://example.com/page' } })).status, 200);
  assert.equal((await routes('inspect', { method: 'POST', query: '?property=sc-domain:example.com', body: { url: 'https://example.com.evil/page' } })).status, 400);
  assert.equal((await routes('disconnect', { method: 'POST' })).status, 200);
  assert.equal(revoked, 1);
  assert.equal(await getConnection(db, 'alice'), null);
});

test('MCP and REST expose scope-specific tools and enforce bounded tool inputs', async t => {
  const { env } = fixture(t);
  const identity = { sub: 'fixture', issuer: 'https://oauth.example', scopes: new Set(['seo:local']) };
  const dispatch = (payload, headers = {}) => safeHandler(context => mcpRoute(context, {
    authenticate: async () => identity
  }))({ env, request: new Request('https://mcp.example/api/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  }) });
  const request = (method, params) => ({ jsonrpc: '2.0', id: 7, method, ...(params && { params }) });
  const init = await (await dispatch(request('initialize', { protocolVersion: '2025-06-18' }))).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const list = await (await dispatch(request('tools/list'))).json();
  assert.equal(list.result.tools.length, 6);
  assert.ok(list.result.tools.every(tool => tool.annotations.readOnlyHint));
  const notification = await dispatch({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notification.status, 202);
  const ngrams = await (await dispatch(request('tools/call', {
    name: 'analyze_ngrams', arguments: { keywords: ['gear pump supplier','gear pump'], size: 2 }
  }))).json();
  assert.equal(ngrams.result.structuredContent.results[0].phrase, 'gear pump');
  const forbidden = await (await dispatch(request('tools/call', { name: 'analyze_domain', arguments: {} }))).json();
  assert.equal(JSON.parse(forbidden.result.content[0].text).code, 'INSUFFICIENT_SCOPE');
  assert.equal((await dispatch(request('tools/list'), { origin: 'https://different.example' })).status, 403);
  assert.equal((await dispatch(request('tools/list'), { 'mcp-protocol-version': 'obsolete' })).status, 400);
  const injection = await (await dispatch(request('tools/call', { name: 'analyze_word_frequency',
    arguments: { keywords: ['test'], owner: 'someone-else' } }))).json();
  assert.equal(JSON.parse(injection.result.content[0].text).code, 'INVALID_TOOL_ARGUMENTS');
  assert.equal((await (await dispatch('{')).json()).error.code, -32700);
  assert.equal((await (await dispatch(request('anything/other'))).json()).error.code, -32601);

  const rest = await safeHandler(context => restRoute(context, { authenticate: async () => identity }))({
    env, params: { name: 'cluster_keywords' }, request: new Request('https://mcp.example/api/v1/tools/cluster_keywords', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"keywords":["gear pump"]}'
    })
  });
  assert.equal(rest.status, 200);
  assert.equal((await rest.json()).result.rows[0].keyword, 'gear pump');
});

test('preview smoke test limits the keyword, expiry, budget and retries across users', async t => {
  const path = 'keywords_data/google_ads/search_volume/live';
  const body = [{ keywords: ['agricultural gearbox'], location_code: 2840, language_code: 'en' }];
  const { env } = fixture(t, {
    DATAFORSEO_TEST_UNTIL: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    DATAFORSEO_ENABLED: 'false',
    DATAFORSEO_TEST_LOGIN: 'test-login',
    DATAFORSEO_TEST_PASSWORD: 'test-password'
  });
  const send = t.mock.fn(async () => provider(0.09));
  assert.equal((await callProvider(context(env, { path, body: [{ ...body[0], keywords: ['other'] }] }), send)).status, 403);
  assert.equal((await callProvider(context({ ...env, DATAFORSEO_TEST_UNTIL: '2000-01-01' }, { path, body }), send)).status, 503);
  assert.equal((await callProvider(context({ ...env, DATAFORSEO_TEST_LOGIN: '' }, { path, body }), send)).status, 503);
  assert.equal((await callProvider(context(env, { path, body }), send)).status, 200);
  assert.equal((await callProvider(context(env, { owner: 'bob', path, body }), send)).status, 429);
  assert.equal((await (await callProvider(context(env, { path, body }), send)).json()).seo_pro.cached, true);
  assert.equal(send.mock.callCount(), 1);
});
