import { encode, OBFUSCATION_LEVELS } from '../lib/token.js';
import { kvSet, storeReady } from '../lib/store.js';
import { shorten, shortenerReady, shortenerLabel } from '../lib/shorten.js';

const MAX_URLS = 200;
const MAX_URL_LENGTH = 2048;
const MAX_TTL_SECONDS = 60 * 60 * 24 * 90;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/i;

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

function bad(res, code, error, message) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(code).json({ error, message });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return bad(res, 405, 'method_not_allowed', 'Только POST');
  }

  const body = readBody(req);
  const input = Array.isArray(body.urls) ? body.urls : body.url ? [body.url] : [];

  if (!input.length) {
    return bad(res, 400, 'no_urls', 'Передай { "urls": ["https://..."] }');
  }
  if (input.length > MAX_URLS) {
    return bad(res, 413, 'too_many_urls', `Максимум ${MAX_URLS} ссылок за раз`);
  }

  const mode = ['page', 'short'].includes(body.mode) ? body.mode : 'redirect';
  const prefix = mode === 'page' ? 'go' : 'r';
  const ttl = Number.isFinite(Number(body.ttl))
    ? Math.min(Math.max(Math.trunc(Number(body.ttl)), 0), MAX_TTL_SECONDS)
    : 0;
  const obfuscation = body.obfuscate === true
    ? (OBFUSCATION_LEVELS.includes(body.obfuscationLevel) ? body.obfuscationLevel : 'max')
    : 'none';

  if (mode === 'short' && !shortenerReady()) {
    return bad(
      res,
      503,
      'shortener_not_configured',
      'Задай SHORTENER_PROVIDER=dub и DUB_TOKEN в переменных окружения Vercel',
    );
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
  if (slug) {
    if (input.length > 1) {
      return bad(res, 400, 'slug_needs_single_url', 'Свой слаг — только для одной ссылки за раз');
    }
    if (!SLUG_RE.test(slug)) {
      return bad(res, 400, 'bad_slug', 'Слаг: 3–64 символа, латиница, цифры, "-" и "_"');
    }
    if (!storeReady()) {
      return bad(
        res,
        503,
        'store_not_configured',
        'Свои слаги нужны через хранилище: задай UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN',
      );
    }
  }

  const effectiveObfuscation = slug || mode === 'short' ? 'none' : obfuscation;

  const base = origin(req);
  const links = [];
  const invalid = [];

  for (const raw of input) {
    const target = normalize(raw);
    if (!target) {
      invalid.push(raw);
      continue;
    }

    if (mode === 'short') {
      try {
        const url = await shorten(target);
        links.push({ target, url, mode, ttl: 0, token: null, obfuscation: 'none' });
      } catch (err) {
        links.push({ target, url: null, mode, error: err.message });
      }
      continue;
    }

    if (slug) {
      const saved = await kvSet(
        'link:' + slug,
        { u: target, m: mode, t: Date.now() },
        ttl,
      );
      if (saved) {
        links.push({ target, token: slug, mode, ttl, url: `${base}/${prefix}/${slug}`, obfuscation: 'none' });
        continue;
      }
      return bad(res, 502, 'store_failed', 'Хранилище не приняло запись, попробуй ещё раз');
    }

    const token = encode({ u: target, t: Date.now() }, ttl ? ttl * 1000 : 0, effectiveObfuscation);
    links.push({ target, token, mode, ttl, url: `${base}/${prefix}/${token}`, obfuscation: effectiveObfuscation });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    links,
    invalid,
    count: links.filter((l) => l.url).length,
    mode,
    obfuscation: effectiveObfuscation,
    shortener: mode === 'short' ? shortenerLabel() : null,
  });
}
