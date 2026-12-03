import crypto from 'node:crypto';

/**
 * Доступ по ключу.
 *   - встроенный админ-ключ работает сразу, без переменных окружения;
 *   - ADMIN_KEY (можно несколько через запятую) заменяет встроенный;
 *   - ACCESS_KEYS — обычные ключи через запятую, роль user;
 *   - сессия — HttpOnly-cookie с HMAC-подписью, 7 дней.
 */

export const SESSION_COOKIE = 'unc_session';
export const SESSION_TTL = 7 * 24 * 60 * 60;

const FALLBACK_ADMIN_KEY = 'unc_a_17-etocpncB0on9R0wIwwt9FBzecyO90';
const SESSION_FALLBACK = 'unc:session:v1';

function splitKeys(value) {
  return String(value || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function sessionKey() {
  return crypto
    .createHash('sha256')
    .update(SESSION_FALLBACK)
    .update(process.env.AUTH_SECRET || process.env.REDIRECT_SECRET || '')
    .digest();
}

function adminKeys() {
  const own = splitKeys(process.env.ADMIN_KEY);
  return own.length ? own : [FALLBACK_ADMIN_KEY];
}

export function roleFor(key) {
  const value = String(key || '').trim();
  if (!value) return null;
  const digest = hash(value);
  for (const k of adminKeys()) {
    if (crypto.timingSafeEqual(digest, hash(k))) return 'admin';
  }
  for (const k of splitKeys(process.env.ACCESS_KEYS)) {
    if (crypto.timingSafeEqual(digest, hash(k))) return 'user';
  }
  return null;
}

export function createSession(role) {
  const body = Buffer
    .from(JSON.stringify({ r: role, e: Date.now() + SESSION_TTL * 1000 }), 'utf8')
    .toString('base64url');
  const sig = crypto.createHmac('sha256', sessionKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function readCookie(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

export function readSession(req) {
  const value = readCookie(req, SESSION_COOKIE);
  const [body, sig] = value.split('.');
  if (!body || !sig) return null;

  const expected = crypto.createHmac('sha256', sessionKey()).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || typeof data.e !== 'number' || Date.now() > data.e) return null;
    return { role: data.r === 'admin' ? 'admin' : 'user', expires: data.e };
  } catch {
    return null;
  }
}

export function cookieHeader(value, maxAge, secure) {
  return [
    `${SESSION_COOKIE}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ') + (secure ? '; Secure' : '');
}

export function clearCookieHeader(secure) {
  return cookieHeader('', 0, secure);
}

export function requireAuth(req, res) {
  const session = readSession(req);
  if (!session) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({ error: 'unauthorized', message: 'Нужен ключ доступа' });
    return null;
  }
  return session;
}
