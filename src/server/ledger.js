import { ApiError } from './http.js';

export const DAY = 86_400_000;
const CACHE_TTL = 3 * DAY;
const MAX_RESPONSE_BYTES = 750_000;

export async function rateLimit(db, owner, env, now = Date.now()) {
  const limit = Number(env.SEO_RATE_PER_MINUTE ?? 120);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new ApiError(503, 'RATE_UNCONFIGURED', '请求限额配置无效');
  }
  const minute = Math.floor(now / 60_000);
  const result = await db.prepare(`
    INSERT INTO api_rate_windows (owner, minute, hits) VALUES (?, ?, 1)
    ON CONFLICT (owner, minute) DO UPDATE SET hits = hits + 1 WHERE hits < ?
  `).bind(owner, minute, limit).run();
  if (!result.meta.changes) {
    throw new ApiError(429, 'RATE_LIMIT', '请求过于频繁，请稍后重试', {
      'retry-after': String(60 - Math.floor(now / 1000) % 60)
    });
  }
  // Amortize cleanup across active principals.
  await db.prepare('DELETE FROM api_rate_windows WHERE owner = ? AND minute < ?').bind(owner, minute - 1).run();
}

export async function requestKey(endpoint, tasks) {
  const bytes = new TextEncoder().encode(JSON.stringify([endpoint, tasks]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

const duplicate = `owner = ? AND request_hash = ? AND expires_at > ?
  AND state IN ('success', 'pending', 'uncertain')`;

export async function findRun(db, owner, hash, now) {
  return db.prepare(`SELECT id, state, response_json, reported_micros, requested_at FROM analysis_runs
    WHERE ${duplicate} ORDER BY requested_at DESC LIMIT 1`).bind(owner, hash, now).first();
}

export async function reserve(db, { owner, endpoint, hash, now, reservation, budget, smokeTest = false }) {
  const id = crypto.randomUUID();
  const day = Math.floor(now / DAY);
  // The duplicate and global budget predicates run within the same SQLite write statement.
  const result = await db.prepare(`
    INSERT INTO analysis_runs
      (id, owner, endpoint, request_hash, requested_at, budget_day, reserved_micros, state, expires_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, 'pending', ?
    WHERE NOT EXISTS (SELECT 1 FROM analysis_runs WHERE ${duplicate})
      AND (? = 0 OR NOT EXISTS (SELECT 1 FROM analysis_runs WHERE endpoint = ? AND request_hash = ?))
      AND NOT EXISTS (SELECT 1 FROM analysis_runs
                      WHERE endpoint = ? AND budget_day = ? AND reported_micros > reserved_micros)
      AND ? + COALESCE((SELECT SUM(MAX(COALESCE(reported_micros, reserved_micros), 0))
                       FROM analysis_runs WHERE budget_day = ?), 0) <= ?
  `).bind(id, owner, endpoint, hash, now, day, reservation, now + DAY,
    owner, hash, now, Number(smokeTest), endpoint, hash, endpoint, day, reservation, day, budget).run();
  return result.meta.changes ? id : null;
}

export async function settle(db, id, { state, reported, payload, now }) {
  const fits = typeof payload === 'string' && new TextEncoder().encode(payload).byteLength <= MAX_RESPONSE_BYTES;
  await db.prepare(`UPDATE analysis_runs SET state = ?, reported_micros = ?, response_json = ?, expires_at = ?
    WHERE id = ? AND state = 'pending'`)
    .bind(state, reported, fits && state === 'success' ? payload : null,
      now + (state === 'success' && fits ? CACHE_TTL : DAY), id).run();
}

export async function usageSummary(db, owner, now = Date.now()) {
  return db.prepare(`SELECT COUNT(*) AS requests,
    COALESCE(SUM(reported_micros), 0) AS reported_micros,
    COALESCE(SUM(CASE WHEN reported_micros IS NULL THEN reserved_micros ELSE 0 END), 0) AS reserved_micros,
    SUM(CASE WHEN state IN ('pending', 'uncertain') THEN 1 ELSE 0 END) AS unresolved
    FROM analysis_runs WHERE owner = ? AND budget_day = ?`).bind(owner, Math.floor(now / DAY)).first();
}
