import { createRemoteJWKSet, jwtVerify } from './vendor/jose.js';
import { ApiError } from './http.js';

const keySets = new Map();

export async function requireUser(request, env, { allowCrossSiteNavigation = false } = {}) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if ((origin && origin !== new URL(request.url).origin) ||
      (site && site !== 'same-origin' && site !== 'none' && !(allowCrossSiteNavigation && request.method === 'GET' && request.headers.get('sec-fetch-mode') === 'navigate'))) {
    throw new ApiError(403, 'CROSS_ORIGIN', '请从本站发起请求');
  }
  // Browser POST/DELETE requests must carry a same-origin Origin header.
  if (request.method !== 'GET' && origin !== new URL(request.url).origin) {
    throw new ApiError(403, 'ORIGIN_REQUIRED', '缺少本站来源信息');
  }
  const issuer = env.ACCESS_ISSUER;
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer ?? '') || !env.ACCESS_AUD) {
    throw new ApiError(503, 'ACCESS_UNCONFIGURED', '管理员尚未配置登录服务');
  }
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || token.length > 8192) {
    throw new ApiError(401, 'SIGN_IN_REQUIRED', '请通过 Cloudflare Access 登录');
  }
  let keys = keySets.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    keySets.set(issuer, keys);
  }
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'],
      requiredClaims: ['sub', 'email', 'exp', 'iat']
    });
    if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 200 ||
        typeof payload.email !== 'string' || !payload.email.includes('@')) throw new Error();
    return payload.sub;
  } catch {
    throw new ApiError(401, 'INVALID_SESSION', '登录会话无效，请重新登录');
  }
}

export function requireDatabase(env) {
  if (!env.SEO_DB) throw new ApiError(503, 'STORAGE_UNCONFIGURED', '管理员尚未配置 D1 数据库');
  return env.SEO_DB;
}
