import { ApiError } from '../http.js';
import { encryptSecret, decryptSecret } from './crypto.js';
import { formRequest, GSC_SCOPE } from './google.js';

const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const CALLBACK = '/api/gsc/callback';
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export function oauthConfig(env, request) {
  const origin = new URL(request.url).origin;
  if (!env.GSC_CLIENT_ID || !env.GSC_CLIENT_SECRET || !env.GSC_ENCRYPTION_KEY ||
      env.GSC_ORIGIN !== origin || !origin.startsWith('https://')) {
    throw new ApiError(503, 'GSC_UNCONFIGURED', '管理员尚未配置 Search Console OAuth');
  }
  return { client_id: env.GSC_CLIENT_ID, client_secret: env.GSC_CLIENT_SECRET, redirect_uri: origin + CALLBACK };
}

export async function startOAuth(db, owner, config, now = Date.now()) {
  const state = random();
  const verifier = random();
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  await db.prepare('DELETE FROM gsc_oauth_states WHERE expires_at < ?').bind(now).run();
  await db.prepare(`INSERT INTO gsc_oauth_states (owner,state,verifier,created_at,expires_at) VALUES (?,?,?,?,?)
    ON CONFLICT(owner) DO UPDATE SET state=excluded.state, verifier=excluded.verifier,
      created_at=excluded.created_at, expires_at=excluded.expires_at`)
    .bind(owner, state, verifier, now, now + 600000).run();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.client_id, redirect_uri: config.redirect_uri, response_type: 'code', scope: GSC_SCOPE,
    access_type: 'offline', prompt: 'consent select_account', state, code_challenge: challenge, code_challenge_method: 'S256'
  });
  return url.href;
}

export async function finishOAuth(db, owner, config, env, url, send = fetch, now = Date.now()) {
  const state = url.searchParams.get('state');
  if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ApiError(400, 'OAUTH_STATE', 'Google 授权状态无效或已过期');
  const row = await db.prepare(`DELETE FROM gsc_oauth_states WHERE owner=? AND state=? AND expires_at>=?
    RETURNING verifier, created_at`).bind(owner, state, now).first();
  if (!row) throw new ApiError(400, 'OAUTH_STATE', 'Google 授权状态无效或已过期');
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error') || !code || code.length > 4096) return 'declined';
  const token = await formRequest(TOKEN, { ...config, code, code_verifier: row.verifier, grant_type: 'authorization_code' }, send);
  if (!token.refresh_token || !String(token.scope ?? '').split(/\s+/).includes(GSC_SCOPE)) {
    throw new ApiError(400, 'MISSING_GOOGLE_SCOPE', 'Google 未授予 Search Console 只读权限或离线访问');
  }
  const secret = await encryptSecret(token.refresh_token, env.GSC_ENCRYPTION_KEY, owner);
  await db.prepare(`INSERT INTO gsc_connections (owner,ciphertext,iv,version,connected_at) VALUES (?,?,?,?,?)
    ON CONFLICT(owner) DO UPDATE SET ciphertext=excluded.ciphertext, iv=excluded.iv,
      version=excluded.version, connected_at=excluded.connected_at
    WHERE gsc_connections.connected_at <= excluded.connected_at`)
    .bind(owner, secret.ciphertext, secret.iv, secret.version, row.created_at).run();
  return 'connected';
}

const getConnection = (db, owner) => db.prepare('SELECT * FROM gsc_connections WHERE owner=?').bind(owner).first();
export { getConnection };

export async function tokenFor(db, owner, config, env, send = fetch) {
  const record = await getConnection(db, owner);
  if (!record) throw new ApiError(409, 'GSC_NOT_CONNECTED', '请先连接 Google Search Console');
  const refresh_token = await decryptSecret(record, env.GSC_ENCRYPTION_KEY, owner);
  const token = await formRequest(TOKEN, { client_id: config.client_id, client_secret: config.client_secret,
    refresh_token, grant_type: 'refresh_token' }, send);
  if (!token.access_token) throw new ApiError(502, 'GOOGLE_INVALID_RESPONSE', 'Google 未返回访问令牌');
  return token.access_token;
}

export async function disconnect(db, owner, env, send = fetch) {
  const record = await getConnection(db, owner);
  if (!record) return;
  const token = await decryptSecret(record, env.GSC_ENCRYPTION_KEY, owner);
  await formRequest(REVOKE, { token }, send);
  await db.prepare('DELETE FROM gsc_connections WHERE owner=? AND ciphertext=?').bind(owner, record.ciphertext).run();
  await db.prepare('DELETE FROM gsc_oauth_states WHERE owner=? AND created_at<=?').bind(owner, record.connected_at).run();
}
