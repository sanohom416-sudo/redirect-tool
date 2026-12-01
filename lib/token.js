import crypto from 'node:crypto';

/**
 * Токен = base64url(JSON) [+ "." + HMAC-SHA256, если задан REDIRECT_SECRET]
 */
export function encode(payload, ttlMs) {
  const data = ttlMs ? { ...payload, e: Date.now() + ttlMs } : payload;
  const body = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const secret = process.env.REDIRECT_SECRET;
  if (!secret) return body;
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function decode(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body) return null;

  const secret = process.env.REDIRECT_SECRET;
  if (secret) {
    if (!sig) return null;
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.e && Date.now() > payload.e) return null;
    const target = new URL(payload.u);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (target.username || target.password) return null;
    return target;
  } catch {
    return null;
  }
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
