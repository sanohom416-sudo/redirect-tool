/**
 * Тонкая обёртка над Upstash Redis REST API (Vercel KV совместим).
 * Без зависимостей: обычный fetch. Если переменные не заданы — хранилище выключено.
 */
const base = () => (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const auth = () => process.env.UPSTASH_REDIS_REST_TOKEN || '';

export function storeReady() {
  return Boolean(base() && auth());
}

async function pipeline(commands) {
  if (!storeReady() || !commands.length) return null;
  try {
    const res = await fetch(`${base()}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(commands.map((cmd) => ({ cmd: cmd.map(String) }))),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data.map((row) => (row && 'result' in row ? row.result : null)) : null;
  } catch {
    return null;
  }
}

export async function kvGet(key) {
  const [raw] = (await pipeline([['GET', key]])) || [];
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function kvSet(key, value, ttlSeconds = 0) {
  const cmd = ['SET', key, JSON.stringify(value)];
  if (ttlSeconds > 0) cmd.push('EX', ttlSeconds);
  const [ok] = (await pipeline([cmd])) || [];
  return ok === 'OK';
}

export async function kvIncr(key) {
  const [value] = (await pipeline([['INCR', key]])) || [];
  return typeof value === 'number' ? value : null;
}

export async function kvMGet(keys) {
  const result = await pipeline([['MGET', ...keys]]);
  const row = result && result[0];
  return Array.isArray(row) ? row : keys.map(() => null);
}
