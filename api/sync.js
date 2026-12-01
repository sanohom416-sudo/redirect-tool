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
  shareVariants,
} from '../lib/syncs.js';

const MAX_ITEMS = 60;
const MAX_SHARES = 20;
const MAX_CHECK = 24;
const PROBE_TIMEOUT = 3500;
const PROBE_WORKERS = 12;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

function bad(res, code, error, message) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(code).json({ error, message });
}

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
      results[index] = await probe(items[index].url);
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      templates: listTemplates(),
      count: Object.keys(TEMPLATES).length,
      verified: [...VERIFIED],
      custom: allowCustom(),
      share: true,
      limits: { items: MAX_ITEMS, shares: MAX_SHARES, check: MAX_CHECK, urlLength: 2048 },
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return bad(res, 405, 'method_not_allowed', 'GET — список шаблонов, POST — генерация');
  }

  const body = readBody(req);
  const target = normalizeTarget(body.url ?? body.target);
  if (!target) {
    return bad(res, 400, 'bad_url', 'Нужен http/https-адрес до 2048 символов: { "url": "https://..." }');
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

  const shareInput = Array.isArray(body.shares) ? body.shares.slice(0, MAX_SHARES) : [];
  const shareItems = [];
  let invalidShares = 0;
  shareInput.forEach((raw, i) => {
    const variants = shareVariants(raw);
    if (!variants.length) {
      invalidShares += 1;
      return;
    }
    variants.forEach((url, j) => {
      shareItems.push({
        name: j === 0 ? `share${i + 1}` : `share${i + 1}b`,
        url,
        verified: false,
        interstitial: false,
        shared: true,
      });
    });
  });

  if (!selected.length && !shareItems.length) {
    return bad(res, 400, 'no_templates', 'Ничего не выбрано — проверь only/exclude/verified/shares');
  }

  const uids = sanitizeUids(body.uids);

  let items = selected.map((name) => ({
    name,
    url: fillTemplate(pool[name], target, uids),
    verified: VERIFIED.has(name),
    interstitial: INTERSTITIAL.has(name),
    shared: false,
  }));

  items = shareItems.concat(items);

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
    check: body.check === true,
    checked,
    custom,
    shares: shareItems.length,
    invalidShares,
  });
}
