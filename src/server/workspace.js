import { ApiError, json, readJson } from './http.js';
import { requireDatabase, requireUser } from './access.js';
import { rateLimit } from './ledger.js';
import { domainName } from './policy.js';

export async function workspace({ request, env }, resource, authenticate = requireUser) {
  const owner = await authenticate(request, env);
  const db = requireDatabase(env);
  await rateLimit(db, owner, env);

  if (resource === 'projects') {
    if (request.method === 'POST') {
      const { domains } = await readJson(request) ?? {};
      if (!Array.isArray(domains) || domains.length < 1 || domains.length > 100) {
        throw new ApiError(400, 'PROJECT_COUNT', '每次可同步 1 到 100 个项目');
      }
      const names = [...new Set(domains.map(domainName))];
      if (names.includes(null)) throw new ApiError(400, 'INVALID_DOMAIN', '项目域名无效');
      const encoded = JSON.stringify(names);
      // Upsert the entire batch only when all missing domains fit the account limit.
      const added = await db.prepare(`
        WITH incoming AS (SELECT value AS domain FROM json_each(?))
        INSERT INTO projects (owner, domain, created_at)
        SELECT ?, domain, ? FROM incoming
        WHERE (SELECT COUNT(*) FROM projects WHERE owner = ?) +
          (SELECT COUNT(*) FROM incoming WHERE domain NOT IN
            (SELECT domain FROM projects WHERE owner = ?)) <= 500
        ON CONFLICT DO NOTHING
      `).bind(encoded, owner, Date.now(), owner, owner).run();
      if (!added.meta.changes) {
        const existing = await db.prepare(`SELECT COUNT(*) AS count FROM projects
          WHERE owner = ? AND domain IN (SELECT value FROM json_each(?))`).bind(owner, encoded).first();
        if (existing.count !== names.length) {
          throw new ApiError(409, 'PROJECT_LIMIT', '项目数量已达到 500 个上限');
        }
      }
    } else if (request.method === 'DELETE') {
      const domain = domainName((await readJson(request))?.domain);
      if (!domain) throw new ApiError(400, 'INVALID_DOMAIN', '项目域名无效');
      await db.prepare('DELETE FROM projects WHERE owner = ? AND domain = ?').bind(owner, domain).run();
    }
    const { results: projects } = await db.prepare(`SELECT domain, created_at FROM projects
      WHERE owner = ? ORDER BY created_at, domain LIMIT 500`).bind(owner).all();
    return json({ projects });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (id) {
    const run = await db.prepare(`SELECT endpoint, requested_at, response_json FROM analysis_runs
      WHERE owner = ? AND id = ? AND state = 'success' AND response_json IS NOT NULL`).bind(owner, id).first();
    if (!run) throw new ApiError(404, 'RESULT_NOT_FOUND', '没有可查看的历史结果');
    return json({ source: 'DataForSEO', endpoint: run.endpoint,
      queried_at: new Date(run.requested_at).toISOString(), result: JSON.parse(run.response_json) });
  }

  const { results: runs } = await db.prepare(`SELECT id, endpoint, requested_at, state,
    reported_micros, reserved_micros, response_json IS NOT NULL AS has_result
    FROM analysis_runs WHERE owner = ? ORDER BY requested_at DESC, id DESC LIMIT 50`).bind(owner).all();
  return json({ runs });
}
