import { createRemoteJWKSet, jwtVerify } from '../vendor/jose.js';
import { ApiError } from '../http.js';

export const SUPPORTED_SCOPES = ['seo:local', 'seo:provider', 'seo:gsc'];
const jwks = new Map();

function https(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      !parsed.search && !parsed.hash ? parsed : null;
  } catch { return null; }
}

export function integrationConfig(request, env) {
  const resource = https(env.MCP_RESOURCE);
  const issuer = https(env.MCP_ISSUER);
  const keys = https(env.MCP_JWKS_URL);
  if (env.MCP_ENABLED !== 'true' || !resource || !issuer || !keys || resource.pathname !== '/api/mcp' ||
      resource.origin !== new URL(request.url).origin || issuer.origin !== keys.origin) {
    throw new ApiError(503, 'INTEGRATION_DISABLED', 'SEO Pro integration is not configured');
  }
  return { resource: resource.href, issuer: env.MCP_ISSUER, keys: keys.href,
    metadata: resource.origin + '/.well-known/oauth-protected-resource/api/mcp' };
}

export async function authenticateIntegration(request, env) {
  const config = integrationConfig(request, env);
  const header = request.headers.get('authorization') ?? '';
  const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(header)?.[1];
  const challenge = 'Bearer resource_metadata="' + config.metadata + '"';
  const invalid = () => new ApiError(401, 'INVALID_ACCESS_TOKEN', 'A valid SEO Pro OAuth access token is required',
    { 'www-authenticate': challenge + (bearer ? ', error="invalid_token"' : '') });
  if (!bearer || bearer.length > 8192) throw invalid();
  let keys = jwks.get(config.keys);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(config.keys));
    jwks.set(config.keys, keys);
  }
  let payload;
  try {
    ({ payload } = await jwtVerify(bearer, keys, {
      algorithms: ['RS256'], issuer: config.issuer, audience: config.resource,
      requiredClaims: ['sub', 'exp', 'iat'], maxTokenAge: '1h', clockTolerance: 5
    }));
  } catch { throw invalid(); }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 200 ||
      typeof payload.scope !== 'string' || payload.scope.length > 1024) throw invalid();
  const scopes = new Set(payload.scope.split(/\s+/u).filter(scope => SUPPORTED_SCOPES.includes(scope)));
  if (!scopes.size) {
    throw new ApiError(403, 'INSUFFICIENT_SCOPE', 'The access token grants no supported SEO Pro scopes',
      { 'www-authenticate': challenge + ', error="insufficient_scope"' });
  }
  return { sub: payload.sub, issuer: config.issuer, scopes };
}

export async function integrationIdentity(principal, env) {
  // Operator-provided mapping binds trusted authorization-server subjects to existing Access identities.
  let mapped;
  if (env.MCP_ACCESS_SUBJECT_MAP) {
    try {
      const map = JSON.parse(env.MCP_ACCESS_SUBJECT_MAP);
      if (map && !Array.isArray(map) && Object.hasOwn(map, principal.sub)) mapped = map[principal.sub];
    } catch { throw new ApiError(503, 'SUBJECT_MAP_INVALID', 'OAuth subject mapping is invalid'); }
  }
  const accessOwner = typeof mapped === 'string' && /^[A-Za-z0-9_-]{1,200}$/u.test(mapped) ? mapped : null;
  const bytes = new TextEncoder().encode(JSON.stringify([principal.issuer, principal.sub]));
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  return { ...principal, accessOwner, owner: 'mcp:' + hash };
}
