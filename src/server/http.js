export class ApiError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    Object.assign(this, { status, code, headers });
  }
}

export function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
  });
}

export function safeHandler(handler) {
  return async context => {
    try {
      return await handler(context);
    } catch (error) {
      if (error instanceof ApiError) {
        return json({ error: error.message, code: error.code }, error.status, error.headers);
      }
      return json({ error: '服务暂不可用，请稍后重试', code: 'SERVICE_UNAVAILABLE' }, 503);
    }
  };
}

export async function readJson(request, maxBytes = 64 * 1024) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new ApiError(415, 'CONTENT_TYPE', '请求必须使用 JSON');
  }
  try {
    const raw = await readText(request, maxBytes);
    return JSON.parse(raw);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'INVALID_JSON', '请求 JSON 无效');
  }
}

export async function readText(message, maxBytes) {
  if (Number(message.headers.get('content-length')) > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '数据超过大小限制');
  }
  if (!message.body) return '';
  const reader = message.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let result = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return result + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '数据超过大小限制');
      result += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
