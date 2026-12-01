import { encode } from '../lib/token.js';

const MAX_URLS = 200;
const MAX_URL_LENGTH = 2048;
const MAX_TTL_SECONDS = 60 * 60 * 24 * 90;

function normalize(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function readBody(req) {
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

function origin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0];
  return host ? `${proto}://${host}` : '';
}

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const body = readBody(req);
  const input = Array.isArray(body.urls) ? body.urls : body.url ? [body.url] : [];

  if (!input.length) {
    return res.status(400).json({ error: 'no_urls', message: 'Передай { "urls": ["https://..."] }' });
  }
  if (input.length > MAX_URLS) {
    return res.status(413).json({ error: 'too_many_urls', message: `Максимум ${MAX_URLS} ссылок за раз` });
  }

  const mode = body.mode === 'page' ? 'page' : 'redirect';
  const prefix = mode === 'page' ? 'go' : 'r';
  const ttl = Number.isFinite(Number(body.ttl))
    ? Math.min(Math.max(Math.trunc(Number(body.ttl)), 0), MAX_TTL_SECONDS)
    : 0;

  const base = origin(req);
  const links = [];
  const invalid = [];

  for (const raw of input) {
    const target = normalize(raw);
    if (!target) {
      invalid.push(raw);
      continue;
    }
    const token = encode({ u: target, t: Date.now() }, ttl ? ttl * 1000 : 0);
    links.push({ target, token, mode, ttl, url: `${base}/${prefix}/${token}` });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ links, invalid, count: links.length });
}
