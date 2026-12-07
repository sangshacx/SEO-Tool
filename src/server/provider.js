import { ApiError, json, readJson, readText } from './http.js';
import { requireUser, requireDatabase } from './access.js';
import { costPolicy, normalizeTasks } from './policy.js';
import { findRun, rateLimit, requestKey, reserve, settle } from './ledger.js';

function completed(run) {
  if (run?.response_json) return providerResponse(JSON.parse(run.response_json), run.id, run.requested_at, true);
  if (run) throw new ApiError(409, 'DUPLICATE_REQUEST',
    '相同请求正在处理、仍待核对费用，或结果过大无法缓存');
  return null;
}

function providerResponse(data, id, requestedAt, cached) {
  return json({
    ...data,
    seo_pro: { source: 'DataForSEO', run_id: id, queried_at: new Date(requestedAt).toISOString(), cached }
  });
}

function authHeader(env) {
  const bytes = new TextEncoder().encode(env.DATAFORSEO_LOGIN + ':' + env.DATAFORSEO_PASSWORD);
  return 'Basic ' + btoa(String.fromCharCode(...bytes));
}

export async function handleProvider({ request, params, env }, authenticate = requireUser, send = fetch) {
  const owner = await authenticate(request, env);
  const db = requireDatabase(env);
  const now = Date.now();
  await rateLimit(db, owner, env, now);
  const endpoint = params.path?.join('/') ?? '';
  const tasks = normalizeTasks(endpoint, await readJson(request));
  const hash = await requestKey(endpoint, tasks);
  const hit = completed(await findRun(db, owner, hash, now));
  if (hit) return hit;
  const { reservation, budget } = costPolicy(env, endpoint, tasks);
  const id = await reserve(db, { owner, endpoint, hash, now, reservation, budget });
  if (!id) {
    const raced = completed(await findRun(db, owner, hash, now));
    if (raced) return raced;
    throw new ApiError(429, 'BUDGET_EXHAUSTED', '今日 DataForSEO 预算不足');
  }

  let raw;
  let data;
  let upstream;
  try {
    upstream = await send('https://api.dataforseo.com/v3/' + endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
      headers: { authorization: authHeader(env), 'content-type': 'application/json' },
      body: JSON.stringify(tasks)
    });
    raw = await readText(upstream, 4 * 1024 * 1024);
    data = JSON.parse(raw);
  } catch {
    await settle(db, id, { state: 'uncertain', reported: null, payload: null, now });
    throw new ApiError(502, 'PROVIDER_UNCERTAIN', '供应商响应不可用，费用仍待核对');
  }

  const cost = data?.cost;
  const reported = typeof cost === 'number' && cost >= 0 && Number.isSafeInteger(Math.round(cost * 1e6))
    ? Math.ceil(cost * 1e6) : null;
  const validTasks = Array.isArray(data?.tasks) && data.tasks.length > 0 &&
    data.tasks.every(task => task?.status_code === 20000);
  const accepted = upstream.ok && data?.status_code === 20000 && validTasks;
  const state = reported === null ? 'uncertain' : accepted && reported <= reservation ? 'success' : 'rejected';
  await settle(db, id, { state, reported, payload: raw, now });
  if (reported !== null && reported > reservation) {
    throw new ApiError(503, 'PRICE_CEILING_EXCEEDED', '供应商费用超过配置上限，请管理员核对');
  }
  if (!accepted || reported === null) throw new ApiError(502, 'PROVIDER_REJECTED', 'DataForSEO 未返回完整的分析和计费结果');
  return providerResponse(data, id, now, false);
}
