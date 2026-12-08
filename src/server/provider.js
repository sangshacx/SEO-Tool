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

const smokeCeilings = {
  'keywords_data/google_ads/search_volume/live': 100_000,
  'dataforseo_labs/google/bulk_keyword_difficulty/live': 50_000
};

function validTestWindow(env, now) {
  const expires = Date.parse(env.DATAFORSEO_TEST_UNTIL);
  return expires > now && expires - now <= 60 * 60 * 1000;
}

export function providerTestAvailable(env, now = Date.now()) {
  return validTestWindow(env, now) && Boolean(env.DATAFORSEO_TEST_LOGIN && env.DATAFORSEO_TEST_PASSWORD);
}

function testOnly(env, endpoint, tasks, now) {
  if (env.DATAFORSEO_TEST_UNTIL === undefined) return false;
  if (!validTestWindow(env, now)) {
    throw new ApiError(503, 'TEST_WINDOW_CLOSED', 'DataForSEO 预览测试窗口已关闭');
  }
  const task = tasks[0];
  if (!Object.hasOwn(smokeCeilings, endpoint) || tasks.length !== 1 || task.location_code !== 2840 ||
      task.language_code !== 'en' || task.keywords?.length !== 1 ||
      task.keywords[0] !== 'agricultural gearbox') {
    throw new ApiError(403, 'TEST_SCOPE', '预览测试只允许查询美国 Google 的 agricultural gearbox 批量指标');
  }
  return true;
}

export async function handleProvider({ request, params, env }, authenticate = requireUser, send = fetch) {
  const owner = await authenticate(request, env);
  const db = requireDatabase(env);
  const now = Date.now();
  await rateLimit(db, owner, env, now);
  const endpoint = params.path?.join('/') ?? '';
  const tasks = normalizeTasks(endpoint, await readJson(request));
  const smokeTest = testOnly(env, endpoint, tasks, now);
  const hash = await requestKey(endpoint, tasks);
  const hit = completed(await findRun(db, owner, hash, now));
  if (hit) return hit;
  const providerEnv = smokeTest ? {
    DATAFORSEO_ENABLED: 'true',
    DATAFORSEO_LOGIN: env.DATAFORSEO_TEST_LOGIN,
    DATAFORSEO_PASSWORD: env.DATAFORSEO_TEST_PASSWORD,
    DATAFORSEO_MAX_TASK_MICROS: JSON.stringify(smokeCeilings),
    DATAFORSEO_DAILY_BUDGET_MICROS: '2000000'
  } : env;
  const { reservation, budget } = costPolicy(providerEnv, endpoint, tasks);
  const id = await reserve(db, { owner, endpoint, hash, now, reservation, budget, smokeTest });
  if (!id) {
    const raced = completed(await findRun(db, owner, hash, now));
    if (raced) return raced;
    if (smokeTest) throw new ApiError(429, 'TEST_LIMIT', '该预览测试已提交或测试预算不足');
    throw new ApiError(429, 'BUDGET_EXHAUSTED', '今日 DataForSEO 预算不足');
  }

  let raw;
  let data;
  let upstream;
  try {
    upstream = await send('https://api.dataforseo.com/v3/' + endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(25_000),
      headers: { authorization: authHeader(providerEnv), 'content-type': 'application/json' },
      body: JSON.stringify(tasks)
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      throw new Error('Unexpected provider redirect');
    }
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
