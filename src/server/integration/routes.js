import { requireDatabase } from '../access.js';
import { ApiError, json, readJson } from '../http.js';
import { rateLimit } from '../ledger.js';
import { authenticateIntegration, integrationConfig, integrationIdentity, SUPPORTED_SCOPES } from './auth.js';
import { availableTools, callTool, describeTool } from './tools.js';

const PROTOCOLS = new Set(['2025-03-26', '2025-06-18', '2025-11-25']);
const DEFAULT_PROTOCOL = '2025-11-25';
const MAX_BODY = 128 * 1024;
const MAX_OUTPUT = 128 * 1024;
export const METADATA_PATH = '/.well-known/oauth-protected-resource/api/mcp';

export function protectedResource({ request, env }) {
  if (request.method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Use GET', { allow: 'GET' });
  const config = integrationConfig(request, env);
  return json({
    resource: config.resource,
    authorization_servers: [config.issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: SUPPORTED_SCOPES,
    resource_name: 'SEO Pro'
  });
}

function originCheck(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw new ApiError(403, 'ORIGIN_DENIED', 'Browser requests must come from the same origin');
  }
}

async function execution(context, dependencies) {
  const { request, env } = context;
  originCheck(request);
  const authenticate = dependencies.authenticate ?? authenticateIntegration;
  const principal = await authenticate(request, env);
  const identity = await integrationIdentity(principal, env);
  await rateLimit(requireDatabase(env), 'integration:' + identity.owner,
    { SEO_RATE_PER_MINUTE: env.MCP_RATE_PER_MINUTE ?? 30 });
  return { ...dependencies, identity, env };
}

const rpcResult = (id, result) => json({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => json({ jsonrpc: '2.0', id, error: { code, message } });
const bounded = result => {
  const text = JSON.stringify(result);
  if (new TextEncoder().encode(text).length > MAX_OUTPUT) {
    throw new ApiError(413, 'RESULT_TOO_LARGE', 'The result exceeds the output limit; narrow your request');
  }
  return text;
};

function toolFailure(error) {
  const known = error instanceof ApiError;
  return { code: known ? error.code : 'TOOL_UNAVAILABLE',
    message: known ? error.message : 'Tool temporarily unavailable', status: known ? error.status : 503 };
}

export async function mcpRoute(context, dependencies = {}) {
  const { request } = context;
  originCheck(request);
  if (request.method !== 'POST') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Use POST with Streamable HTTP', { allow: 'POST' });
  const supplied = request.headers.get('mcp-protocol-version');
  if (supplied && !PROTOCOLS.has(supplied)) throw new ApiError(400, 'UNSUPPORTED_PROTOCOL_VERSION', 'Unsupported MCP protocol version');
  const run = await execution(context, dependencies);
  let packet;
  try { packet = await readJson(request, MAX_BODY); }
  catch (error) {
    if (error.code === 'INVALID_JSON') return rpcError(null, -32700, 'Parse error');
    throw error;
  }
  if (!packet || Array.isArray(packet) || packet.jsonrpc !== '2.0' || typeof packet.method !== 'string') {
    return rpcError(null, -32600, 'Invalid request');
  }
  if (!Object.hasOwn(packet, 'id')) return new Response(null, { status: 202, headers: { 'cache-control': 'no-store' } });
  const { id, params, method } = packet;
  if ((typeof id !== 'string' || id.length > 128) && !Number.isSafeInteger(id)) {
    return rpcError(null, -32600, 'Invalid request id');
  }
  if (method === 'initialize') {
    if (!params || typeof params.protocolVersion !== 'string') return rpcError(id, -32602, 'Protocol version is required');
    return rpcResult(id, {
      protocolVersion: PROTOCOLS.has(params.protocolVersion) ? params.protocolVersion : DEFAULT_PROTOCOL,
      capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'seo-pro', version: '1.0.0' }
    });
  }
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list') return rpcResult(id, { tools: availableTools(run.identity.scopes, run.env).map(describeTool) });
  if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
  if (!params || typeof params.name !== 'string' || params.name.length > 100) return rpcError(id, -32602, 'Tool name is required');
  try {
    const result = await callTool(params.name, params.arguments ?? {}, run);
    return rpcResult(id, { content: [{ type: 'text', text: bounded(result) }], structuredContent: result });
  } catch (error) {
    const failure = toolFailure(error);
    return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(failure) }], isError: true });
  }
}

export async function restRoute(context, dependencies = {}) {
  const tool = context.params?.name;
  const { request } = context;
  const method = tool ? 'POST' : 'GET';
  if (request.method !== method) throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Use ' + method, { allow: method });
  const run = await execution(context, dependencies);
  if (!tool) return json({ version: 1, tools: availableTools(run.identity.scopes, run.env).map(describeTool) });
  const input = await readJson(request, MAX_BODY);
  const result = await callTool(tool, input, run);
  bounded(result);
  return json({ version: 1, tool, result });
}
