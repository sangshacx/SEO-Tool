import { ApiError, readText } from '../http.js';

export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const GSC = 'https://www.googleapis.com/webmasters/v3';
const INSPECTION = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';

export async function googleJson(url, options = {}, send = fetch) {
  let response;
  try {
    response = await send(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(9000) });
  } catch { throw new ApiError(502, 'GOOGLE_UNREACHABLE', '暂时无法连接 Google'); }
  if (!response.ok) {
    if (response.status === 429) throw new ApiError(429, 'GOOGLE_QUOTA', 'Google Search Console 配额暂时用尽');
    if (response.status === 403) throw new ApiError(403, 'GOOGLE_FORBIDDEN', 'Google 拒绝请求，请检查站点权限和 API 配额');
    if (response.status === 400 && url.endsWith('/token')) {
      throw new ApiError(400, 'GOOGLE_AUTH_EXPIRED', 'Google 授权无效，请重新连接');
    }
    throw new ApiError(502, 'GOOGLE_REQUEST_FAILED', 'Google 未能完成请求');
  }
  try {
    const content = await readText(response, 4 * 1024 * 1024);
    return content ? JSON.parse(content) : {};
  } catch { throw new ApiError(502, 'GOOGLE_INVALID_RESPONSE', 'Google 返回的数据无法读取'); }
}

export function formRequest(url, input, send) {
  return googleJson(url, { method: 'POST', body: new URLSearchParams(input) }, send);
}

export function googleClient(token, send = fetch) {
  async function request(url, body) {
    return googleJson(url, {
      headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
    }, send);
  }
  const propertyPath = property => GSC + '/sites/' + encodeURIComponent(property);
  return {
    async properties() {
      const result = await request(GSC + '/sites');
      return (result.siteEntry ?? []).filter(site =>
        ['siteOwner', 'siteFullUser', 'siteRestrictedUser'].includes(site.permissionLevel) && typeof site.siteUrl === 'string');
    },
    analytics: (property, body) => request(propertyPath(property) + '/searchAnalytics/query', body),
    sitemaps: property => request(propertyPath(property) + '/sitemaps'),
    inspect: (property, url) => request(INSPECTION, { siteUrl: property, inspectionUrl: url })
  };
}
