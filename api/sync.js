import {
  INTERSTITIAL,
  TEMPLATES,
  VERIFIED,
  allowCustom,
  fillTemplate,
  listTemplates,
  normalizeTarget,
  sanitizeTemplates,
  sanitizeUids,
} from '../lib/syncs.js';
import { encode, OBFUSCATION_LEVELS } from '../lib/token.js';
import { readBody, requestOrigin, bad } from '../lib/http.js';
import { requireAuth } from '../lib/auth.js';

const MAX_ITEMS = 60;
const MAX_CHECK = 24;
const MAX_TTL_SECONDS = 60 * 60 * 24 * 90;
const OBFUSCATION_MODES = ['target', 'wrap', 'both'];
const PROBE_TIMEOUT = 3500;
const PROBE_WORKERS = 12;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function splitList(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

async function probe(url, timeout = PROBE_TIMEOUT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const r = await fetch(url, {
      redirect: 'manual',
      signal: controller.signal,
      headers: { 'user-agent': UA, accept: '*/*' },
    });
    const location = r.headers.get('location') || '';
    const contentType = r.headers.get('content-type') || '';
    if (r.body) r.body.cancel().catch(() => {});
    return { code: r.status, location, contentType };
  } catch (err) {
    return { code: 0, location: err.name === 'AbortError' ? 'timeout' : err.message, contentType: '' };
  } finally {
    clearTimeout(timer);
  }
}

function mark(code, contentType) {
  if (code >= 300 && code < 400) return '302';
  if (code >= 200 && code < 400 && /image/i.test(contentType)) return 'pix';
  if (code >= 200 && code < 400) return 'ok';
  return '--';
}

async function probeAll(items, workers = PROBE_WORKERS) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      const item = items[index];
      results[index] = await probe(item.syncUrl || item.url);
    }
  }

  const size = Math.min(workers, items.length);
  await Promise.all(Array.from({ length: size }, worker));

  return items.map((item, i) => {
    const r = results[i];
    return {
      ...item,
      status: mark(r.code, r.contentType),
      code: r.code,
      location: r.location ? r.location.slice(0, 160) : '',
      contentType: r.contentType,
    };
  });
}

function buildSyncItem(name, template, target, uids, opts) {
  const { obfuscation, obfuscationMode, base, ttlMs } = opts;
  const needInner = obfuscation !== 'none' && (obfuscationMode === 'target' || obfuscationMode === 'both');
  const needOuter = obfuscation !== 'none' && (obfuscationMode === 'wrap' || obfuscationMode === 'both');

  const innerToken = needInner ? encode({ u: target, t: Date.now() }, ttlMs, obfuscation) : null;
  const effectiveTarget = innerToken ? `${base}/r/${innerToken}` : target;
  const syncUrl = fillTemplate(template, effectiveTarget, uids);

  const outerToken = needOuter ? encode({ u: syncUrl, t: Date.now() }, ttlMs, obfuscation) : null;
  const url = outerToken ? `${base}/r/${outerToken}` : syncUrl;

  const item = {
    name,
    url,
    verified: VERIFIED.has(name),
    interstitial: INTERSTITIAL.has(name),
  };

  if (obfuscation !== 'none') {
    item.obfuscation = obfuscation;
    item.obfuscationMode = obfuscationMode;
    item.token = outerToken || innerToken;
    if (needOuter) item.syncUrl = syncUrl;
    if (needInner && needOuter) item.innerToken = innerToken;
  }

  return item;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      templates: listTemplates(),
      count: Object.keys(TEMPLATES).length,
      verified: [...VERIFIED],
      custom: allowCustom(),
      obfuscation: { levels: OBFUSCATION_LEVELS, modes: OBFUSCATION_MODES, defaultMode: 'target' },
      limits: { items: MAX_ITEMS, check: MAX_CHECK, urlLength: 2048 },
    });
  }

  if (!requireAuth(req, res)) return;

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return bad(res, 405, 'method_not_allowed', 'GET — список шаблонов, POST — генерация');
  }

  const body = readBody(req);
  const target = normalizeTarget(body.url ?? body.target);
  if (!target) {
    return bad(res, 400, 'bad_url', 'Нужен http/https-адрес до 2048 символов: { "url": "https://..." }');
  }

  const obfuscation = body.obfuscate === true
    ? (OBFUSCATION_LEVELS.includes(body.obfuscationLevel) ? body.obfuscationLevel : 'max')
    : 'none';
  const obfuscationMode = OBFUSCATION_MODES.includes(body.obfuscationMode)
    ? body.obfuscationMode
    : 'target';
  const ttl = Number.isFinite(Number(body.ttl))
    ? Math.min(Math.max(Math.trunc(Number(body.ttl)), 0), MAX_TTL_SECONDS)
    : 0;
  const base = requestOrigin(req);

  if (obfuscation !== 'none' && !base) {
    return bad(res, 400, 'bad_origin', 'Не удалось определить домен для токена обфускации');
  }

  const pool = { ...TEMPLATES };
  let custom = 0;
  if (allowCustom()) {
    const extra = sanitizeTemplates(body.templates);
    Object.assign(pool, extra);
    custom = Object.keys(extra).length;
  }

  let selected = Object.keys(pool);
  if (body.verified === true) {
    selected = selected.filter((name) => VERIFIED.has(name));
  }

  const only = splitList(body.only);
  const exclude = splitList(body.exclude);

  selected = selected.filter((n) => {
    const name = n.toLowerCase();
    if (only.length && !only.some((k) => name.includes(k))) return false;
    if (exclude.length && exclude.some((k) => name.includes(k))) return false;
    return true;
  });

  if (body.shuffle === true) {
    for (let i = selected.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [selected[i], selected[j]] = [selected[j], selected[i]];
    }
  }

  const limit = Number(body.limit);
  if (Number.isFinite(limit) && limit > 0) {
    selected = selected.slice(0, Math.min(Math.trunc(limit), MAX_ITEMS));
  } else {
    selected = selected.slice(0, MAX_ITEMS);
  }

  if (!selected.length) {
    return bad(res, 400, 'no_templates', 'Ничего не выбрано — проверь only/exclude/verified');
  }

  const uids = sanitizeUids(body.uids);
  const ttlMs = ttl ? ttl * 1000 : 0;

  let items = selected.map((name) =>
    buildSyncItem(name, pool[name], target, uids, { obfuscation, obfuscationMode, base, ttlMs }),
  );

  const seen = new Set();
  items = items.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });

  let checked = null;
  if (body.check === true) {
    const probeList = items.slice(0, MAX_CHECK);
    const probed = await probeAll(probeList);
    items = probed.concat(items.slice(MAX_CHECK));
    checked = {
      checked: probeList.length,
      total: items.length,
      skipped: Math.max(0, items.length - MAX_CHECK),
    };
  }

  return res.status(200).json({
    target,
    count: items.length,
    items,
    obfuscation,
    obfuscationMode: obfuscation !== 'none' ? obfuscationMode : null,
    check: body.check === true,
    checked,
    custom,
  });
}
