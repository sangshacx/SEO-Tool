import { dataForSeoDisabledResponse, requireDataForSeoConsent } from "../../../src/v2/providers/dataforseo-switch.js";

const HEADERS = { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" };

export async function onRequestPost(context) {
  const { request, params, env } = context;
  const disabled = dataForSeoDisabledResponse(env);
  if (disabled) return disabled;

  const login = request.headers.get('login');
  const password = request.headers.get('password');

  if (!login || !password) {
    return new Response(JSON.stringify({ error: '缺少 API 登录信息' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: { code: "INVALID_JSON", message: "请求正文必须是有效的 JSON。" } },
      { status: 400, headers: HEADERS });
  }

  const tasks = Array.isArray(body) ? body : body?.tasks;
  if (!Array.isArray(tasks) || !tasks.length ||
      tasks.some(task => !task || typeof task !== "object" || Array.isArray(task))) {
    return Response.json({ error: { code: "INVALID_TASKS", message: "请提供非空的 DataForSEO 任务列表。" } },
      { status: 400, headers: HEADERS });
  }
  const confirmation = requireDataForSeoConsent(body, crypto.randomUUID(), tasks.length);
  if (confirmation) return confirmation;

  const apiPath = params.path ? params.path.join('/') : '';
  const url = `https://api.dataforseo.com/v3/${apiPath}`;
  const auth = btoa(`${login}:${password}`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(tasks),
    });

    const data = await response.text();
    return new Response(data, {
      status: response.status,
      headers: HEADERS,
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
