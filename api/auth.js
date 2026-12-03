import { readBody, requestOrigin, bad } from '../lib/http.js';
import {
  roleFor,
  createSession,
  readSession,
  cookieHeader,
  clearCookieHeader,
  SESSION_TTL,
} from '../lib/auth.js';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 10;
const attempts = new Map();

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '')
    .split(',')[0]
    .trim();
}

function isSecure(req) {
  return requestOrigin(req).startsWith('https://');
}

function throttled(ip) {
  const rec = attempts.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.reset) {
    attempts.delete(ip);
    return false;
  }
  return rec.count >= MAX_FAILS;
}

function registerFail(ip) {
  const rec = attempts.get(ip);
  if (!rec || Date.now() > rec.reset) {
    attempts.set(ip, { count: 1, reset: Date.now() + WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const session = readSession(req);
    if (!session) return res.status(401).json({ ok: false, error: 'unauthorized' });
    return res.status(200).json({ ok: true, role: session.role, expires: session.expires });
  }

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearCookieHeader(isSecure(req)));
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return bad(res, 405, 'method_not_allowed', 'Только GET, POST или DELETE');
  }

  const ip = clientIp(req);
  if (throttled(ip)) {
    return bad(res, 429, 'too_many_attempts', 'Слишком много попыток, подожди 10 минут');
  }

  const key = String(readBody(req).key || '').trim();
  if (!key) return bad(res, 400, 'no_key', 'Передай { "key": "…" }');

  const role = roleFor(key);
  if (!role) {
    registerFail(ip);
    return bad(res, 401, 'bad_key', 'Неверный ключ');
  }

  attempts.delete(ip);
  res.setHeader('Set-Cookie', cookieHeader(createSession(role), SESSION_TTL, isSecure(req)));
  return res.status(200).json({ ok: true, role });
}
