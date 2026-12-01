/**
 * Общие HTTP-утилиты для Vercel serverless-обработчиков.
 */

export function readBody(req) {
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  return body || {};
}

export function requestOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!host) return '';
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const proto = fwdProto || (isLocal ? 'http' : 'https');
  return `${proto}://${host}`;
}

export function bad(res, code, error, message) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(code).json({ error, message });
}
