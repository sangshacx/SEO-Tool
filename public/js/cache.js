// Browser cache is per page session. D1 owns the shared TTL and durable request history.
const entries = new Map();
const ttl = 3 * 24 * 60 * 60 * 1000;
export const cacheKey = (type, ...args) => JSON.stringify([type, ...args]);
export const cacheDelete = key => entries.delete(key);

export function cacheGet(key) {
  const entry = entries.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttl) {
    entries.delete(key);
    return null;
  }
  return entry.data;
}

export function cacheSet(key, data) {
  entries.delete(key);
  if (entries.size >= 100) entries.delete(entries.keys().next().value);
  entries.set(key, { ts: Date.now(), data });
}

export function cacheAge(key) {
  if (cacheGet(key) === null) return null;
  const minutes = Math.floor((Date.now() - entries.get(key).ts) / 60_000);
  if (minutes >= 1440) return Math.floor(minutes / 1440) + '天前缓存';
  if (minutes >= 60) return Math.floor(minutes / 60) + '小时前缓存';
  return minutes + '分钟前缓存';
}

export function cacheClear() {
  entries.clear();
  updateCacheStat();
}

export function updateCacheStat() {
  const count = [...entries.keys()].filter(key => cacheGet(key) !== null).length;
  const element = document.getElementById('cache-stat');
  if (element) element.textContent = '本页缓存 ' + count + ' 条';
}
