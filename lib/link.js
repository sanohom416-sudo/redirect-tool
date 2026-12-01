import { decode } from './token.js';
import { kvGet, kvIncr, storeReady } from './store.js';

const PREFIX = 'link:';

export async function resolveLink(value) {
  const clean = String(value || '');
  if (!clean) return null;

  if (storeReady()) {
    const rec = await kvGet(PREFIX + clean);
    if (rec && typeof rec.u === 'string') {
      try {
        const target = new URL(rec.u);
        if (target.protocol === 'http:' || target.protocol === 'https:') {
          return { target, mode: rec.m || 'redirect', key: 'clicks:' + clean };
        }
      } catch {
        /* битая запись — падаем на декодирование токена */
      }
    }
  }

  const tokenTarget = decode(clean);
  return tokenTarget ? { target: tokenTarget, mode: null, key: 'clicks:' + clean } : null;
}

export async function countClick(key) {
  try {
    await kvIncr(key);
  } catch {
    /* статистика не должна ломать редирект */
  }
}
