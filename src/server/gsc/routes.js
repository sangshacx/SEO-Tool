import { requireDatabase, requireUser } from '../access.js';
import { ApiError, json, readJson } from '../http.js';
import { rateLimit } from '../ledger.js';
import { googleClient } from './google.js';
import { disconnect, finishOAuth, getConnection, oauthConfig, startOAuth, tokenFor } from './oauth.js';
import { getReport, inspectionInProperty, reportOptions } from './report.js';

const methods = {
  status: 'GET', connect: 'POST', callback: 'GET', disconnect: 'POST',
  properties: 'GET', report: 'GET', sitemaps: 'GET', inspect: 'POST'
};

export async function gscRoute({ request, params, env }, { authenticate = requireUser, send = fetch } = {}) {
  const action = params.action;
  if (!Object.hasOwn(methods, action)) throw new ApiError(404, 'GSC_ROUTE', '接口不存在');
  if (request.method !== methods[action]) throw new ApiError(405, 'GSC_METHOD', '请求方法不支持', { allow: methods[action] });
  const owner = await authenticate(request, env, { allowCrossSiteNavigation: action === 'callback' });
  const db = requireDatabase(env);
  await rateLimit(db, 'gsc:' + owner, { SEO_RATE_PER_MINUTE: env.GSC_RATE_PER_MINUTE ?? 20 });
  const url = new URL(request.url);
  if (action === 'status') {
    let configured;
    try { oauthConfig(env, request); configured = true; }
    catch { configured = false; }
    return json({ configured, connected: Boolean(await getConnection(db, owner)) });
  }
  const config = oauthConfig(env, request);
  if (action === 'connect') return json({ url: await startOAuth(db, owner, config) });
  if (action === 'callback') {
    let result;
    try { result = await finishOAuth(db, owner, config, env, url, send); }
    catch (error) {
      result = error instanceof ApiError && error.code === 'OAUTH_STATE' ? 'invalid' : 'failed';
    }
    return new Response(null, { status: 303, headers: {
      location: '/?gsc=' + result + '#search-console', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer'
    }});
  }
  if (action === 'disconnect') {
    await disconnect(db, owner, env, send);
    return json({ connected: false });
  }
  const property = url.searchParams.get('property');
  if (action !== 'properties' && (!property || property.length > 2048)) {
    throw new ApiError(400, 'GSC_PROPERTY', '请选择 Search Console 站点');
  }
  const options = action === 'report' ? reportOptions(url.searchParams) : null;
  const input = action === 'inspect' ? await readJson(request, 4096) : null;
  if (action === 'inspect' && !inspectionInProperty(property, input?.url)) {
    throw new ApiError(400, 'GSC_URL_SCOPE', '请输入所选站点范围内的完整 URL');
  }
  const client = googleClient(await tokenFor(db, owner, config, env, send), send);
  const properties = await client.properties();
  if (action === 'properties') return json({ properties });
  if (!properties.some(site => site.siteUrl === property)) {
    throw new ApiError(403, 'GSC_PROPERTY_DENIED', '当前 Google 账号无权读取该站点');
  }
  if (action === 'report') return json(await getReport(client, property, options));
  if (action === 'sitemaps') return json({ source: 'Google Search Console', sitemaps: (await client.sitemaps(property)).sitemap ?? [] });
  if (action === 'inspect') {
    const result = (await client.inspect(property, input.url)).inspectionResult;
    return json({ source: 'Google Search Console', inspection: result ?? null });
  }
}
