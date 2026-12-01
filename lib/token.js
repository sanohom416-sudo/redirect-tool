import crypto from 'node:crypto';
import zlib from 'node:zlib';

/**
 * Токен:
 *   - по умолчанию — base64url(JSON) [+ "." + HMAC-SHA256, если задан REDIRECT_SECRET]
 *   - обфускация light  — "o1." + base64url(XOR(JSON))
 *   - обфускация medium — "o2." + base64url(XOR(deflate(JSON)))
 *   - обфускация max    — "s1." + iv + tag + AES-256-GCM(JSON)
 */

const OBF_KEY = crypto.createHash('sha256').update('unc:obfuscation:v1').digest();
const SEALED_FALLBACK = 'unc:sealed:v1';
const MAX_PAYLOAD = 16 * 1024;

export const OBFUSCATION_LEVELS = ['light', 'medium', 'max'];

function xor(buf) {
  const out = Buffer.allocUnsafe(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = buf[i] ^ OBF_KEY[i % OBF_KEY.length];
  return out;
}

function sealedKey() {
  return crypto
    .createHash('sha256')
    .update(process.env.REDIRECT_SECRET || SEALED_FALLBACK)
    .digest();
}

function pack(data, level) {
  let raw = Buffer.from(JSON.stringify(data), 'utf8');
  if (level === 'medium') raw = zlib.deflateRawSync(raw);
  const body = xor(raw).toString('base64url');
  return (level === 'medium' ? 'o2.' : 'o1.') + body;
}

function unpack(body, level) {
  let raw = Buffer.from(body, 'base64url');
  if (!raw.length) return null;
  raw = xor(raw);
  if (level === 'medium') raw = zlib.inflateRawSync(raw, { maxOutputLength: MAX_PAYLOAD });
  if (raw.length > MAX_PAYLOAD) return null;
  return JSON.parse(raw.toString('utf8'));
}

function seal(data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sealedKey(), iv);
  const payload = Buffer.from(JSON.stringify(data), 'utf8');
  const ct = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    's1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    ct.toString('base64url'),
  ].join('.');
}

function unseal(parts) {
  const [iv, tag, ct] = parts;
  if (!iv || !tag || !ct) return null;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    sealedKey(),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const raw = Buffer.concat([
    decipher.update(Buffer.from(ct, 'base64url')),
    decipher.final(),
  ]);
  if (raw.length > MAX_PAYLOAD) return null;
  return JSON.parse(raw.toString('utf8'));
}

function toTarget(payload) {
  if (!payload || typeof payload.u !== 'string') return null;
  if (payload.e && Date.now() > payload.e) return null;
  try {
    const target = new URL(payload.u);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (target.username || target.password) return null;
    return target;
  } catch {
    return null;
  }
}

export function encode(payload, ttlMs, level = 'none') {
  const data = ttlMs ? { ...payload, e: Date.now() + ttlMs } : payload;
  if (level === 'light' || level === 'medium') return pack(data, level);
  if (level === 'max') return seal(data);
  return legacyEncode(data);
}

function legacyEncode(data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const secret = process.env.REDIRECT_SECRET;
  if (!secret) return body;
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function decode(token) {
  const value = String(token || '');
  if (!value) return null;

  if (value.startsWith('o1.') || value.startsWith('o2.')) {
    try {
      return toTarget(unpack(value.slice(3), value.startsWith('o2.') ? 'medium' : 'light'));
    } catch {
      return null;
    }
  }

  if (value.startsWith('s1.')) {
    try {
      return toTarget(unseal(value.split('.').slice(1)));
    } catch {
      return null;
    }
  }

  return legacyDecode(value);
}

function legacyDecode(value) {
  const [body, sig] = value.split('.');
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
    return toTarget(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
  } catch {
    return null;
  }
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
