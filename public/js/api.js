const pending = new Map();
const queue = [];
const concurrency = 8;
let active = 0;
let viewer = null;

function drain() {
  while (active < concurrency && queue.length) {
    const run = queue.shift();
    active++;
    run().finally(() => {
      active--;
      drain();
    });
  }
}

async function fetchJson(method, path, payload) {
  const response = await fetch(path, {
    method, body: payload, headers: payload ? { 'content-type': 'application/json' } : {},
    credentials: 'same-origin', redirect: 'manual', cache: 'no-store',
    signal: AbortSignal.timeout(32_000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error ||
      (response.type === 'opaqueredirect' ? '请重新加载页面并通过 Cloudflare Access 登录' : '无法取得服务响应'));
    error.code = data?.code ?? 'NETWORK_RESPONSE';
    error.status = response.status;
    throw error;
  }
  return data;
}

function attachProvenance(data) {
  return { ...data, tasks: Array.isArray(data.tasks) ? data.tasks.map(task => ({
    ...task, seo_pro: data.seo_pro
  })) : [] };
}

function runTask(path, task) {
  const payload = JSON.stringify([task]);
  const key = path + payload;
  if (pending.has(key)) return pending.get(key);

  const banner = document.getElementById('api-banner');
  if (!pending.size && banner) banner.hidden = true;
  const request = new Promise((resolve, reject) => {
    queue.push(async () => {
      try {
        resolve(attachProvenance(await fetchJson('POST', path, payload)));
      } catch (error) {
        if (banner) {
          banner.textContent = error.message;
          banner.hidden = false;
        }
        reject(error);
      }
    });
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  drain();
  return request;
}

export async function apiFetch(method, path, body) {
  if (method !== 'POST' || !path.startsWith('/api/dataforseo/')) {
    return fetchJson(method, path, body == null ? undefined : JSON.stringify(body));
  }
  if (body.length === 1) return runTask(path, body[0]);

  // DataForSEO Live accepts one task per request. Preserve legacy task/result indexes.
  const results = await Promise.allSettled(body.map(task => runTask(path, task)));
  const success = results.find(result => result.status === 'fulfilled');
  if (!success) throw results[0]?.reason ?? new Error('没有可查询的任务');
  return {
    status_code: success.value.status_code,
    tasks: results.map(result => result.status === 'fulfilled' ? result.value.tasks[0] : { result: [] })
  };
}

export async function getStatus() {
  try {
    viewer = await apiFetch('GET', '/api/test');
    return viewer;
  } catch (error) {
    viewer = null;
    throw error;
  }
}

export function providerAvailable() {
  return viewer?.provider_enabled === true;
}
