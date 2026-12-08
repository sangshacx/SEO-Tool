import { requireDatabase, requireUser } from '../../../src/server/access.js';
import { ApiError, json, readJson, safeHandler } from '../../../src/server/http.js';
import { rateLimit } from '../../../src/server/ledger.js';
import { extractPageContent, fetchPageHtml } from '../../../src/server/page-content.js';

export const onRequestPost = safeHandler(async ({ request, env }) => {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    throw new ApiError(403, 'ORIGIN', '请从关键词工作台提交页面网址');
  }
  const owner = await requireUser(request, env);
  await rateLimit(requireDatabase(env), owner + ':page-content', { SEO_RATE_PER_MINUTE: 12 });
  const input = await readJson(request, 8192);
  const { url, html } = await fetchPageHtml(input?.url);
  const fields = await extractPageContent(html);
  return json({ url, fields });
});
