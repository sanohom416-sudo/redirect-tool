import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const ADSCALE =
  'https://ih.adscale.de/sium/36911520b3e84c4aa5ee8c8bfe9f4ecc/1794054773088/0/img';

// Живой uid omnitag; если отвалится — задай SYNC_UID_OMNITAG в env.
const OMNITAG_UID = process.env.SYNC_UID_OMNITAG || 'a0737972f73f79cdd203f660e99ffc7a';

// Свои uid можно передать в запросе: { "uids": { "omnitag": "..." } }
const DEFAULT_UIDS = { omnitag: OMNITAG_UID };

// Эндпоинты, реально отдающие 302 без валидных pubId.
export const VERIFIED = new Set(['adnxs', 'smartadserver', 'vk', 'groovinads', 'postrelease']);

// Интерстишлы: отдают HTML-страницу-предупреждение, а не 302.
export const INTERSTITIAL = new Set([
  'google',
  'youtube',
  'steam',
  'facebook',
  'instagram',
  'hrefli',
]);

export const TEMPLATES = {
  // --- из исходного лога ---
  omnitag: 'https://visitor.omnitagjs.com/visitor/bsync?uid={omnitag_uid}&name=gen01&url={url}',
  esms: 'https://account.esms.vn/Shorten?phone=01212838979&smsId=57657182&shortenUrl={url}',
  ml314: 'https://ml314.com/utsync.ashx?eid=50077&et=0&fp={fp}&gdpr=0&gdpr_consent=&return={url}',
  ipredictive:
    'https://sync.ipredictive.com/d/sync/cookie/generic?partner=gumgum&cspid=9&append=1&cb={bust}&gdpr=0&redirect={url}',
  groovinads: 'https://adx01.groovinads.com/grv/track/cm.os?p=openx&u={uuid}&redir={url}',
  postrelease: 'https://jadserve.postrelease.com/suid/101787?gdpr=&us_privacy=&ntv_r={url}',
  smartadserver:
    'https://ssbsync-global.smartadserver.com/api/sync?callerId=5&gdpr=&us_privacy=1---&redirectUri={url}',
  onetag:
    'https://onetag-sys.com/usync/?pubId=8304db6d896a4fa&tag=img&uid={hash}&tpid=149&cburl={cburl}&gdpr=0&redir={url}',
  cognitivlabs:
    'https://beacon.lynx.cognitivlabs.com/resume?partner=experian&ssp=17&ta_id={uuid}&redir={url}',
  smartytech: 'https://server.smartytech.io/match?redirect={url}',
  // --- биржи / SSP ---
  adnxs: 'https://ib.adnxs.com/getuid?{url}',
  vk: 'https://vk.com/away.php?to={url}',
  adgrx: 'https://cm.adgrx.com/bridge?AG_PID=1&redirect={url}',
  yahoo:
    'https://ups.analytics.yahoo.com/ups/55940/occ?gdpr=0&gdpr_consent=&us_privacy=&redirect={url}',
  ttd: 'https://match.adsrvr.org/track/cmf/generic?ttd_pid=8bj5r2m&ttd_tpi=1&ttd_rip={url}',
  openx:
    'https://u.openx.net/w/1.0/cm?id=6f2c8c30-6f34-4d0c-9b1e-3c6a1f6f4f4e&r={url}',
  pubmatic:
    'https://image8.pubmatic.com/AdServer/ImgSync?p=159706&gdpr=0&gdpr_consent=&us_privacy=&pu={url}',
  rubicon:
    'https://token.rubiconproject.com/token?pid=22400&pt=n&gdpr=0&gdpr_consent=&us_privacy=&redirect={url}',
  bidswitch: 'https://x.bidswitch.net/sync?ssp=venice&redirect={url}',
  sovrn: 'https://ap.lijit.com/rtb/sync?partner=venice&redir={url}',
  triplelift: 'https://eb2.3lift.com/sync?redir={url}',
  stackadapt: 'https://sync.srv.stackadapt.com/sync?nid=1&redirect={url}',
  tapad:
    'https://pixel.tapad.com/idsync/ex/receive?partner_id=1&partner_device_id={uuid}&partner_url={url}',
  criteo: 'https://dis.criteo.com/dis/usersync.aspx?r=1&p=1&cp=1&cu=1&url={url}',
  sharethrough: 'https://match.sharethrough.com/universal/v1?redirect={url}',
  '1rx': 'https://sync.1rx.io/usersync2/rmpssp?sub=venice&redir={url}',
  yieldmo: 'https://ads.yieldmo.com/sync?redirect={url}',
  gumgum: 'https://rtb.gumgum.com/usync/1?r={url}',
  stickyads:
    'https://ads.stickyadstv.com/user-registering?dataProviderId=1&userId={uuid}&redirect={url}',
  liveramp: 'https://idsync.rlcdn.com/1.gif?partner_uid={uuid}&redirect={url}',
  quantcast: 'https://pixel.quantcast.com/pixel?redirect={url}',
  adkernel: 'https://sync.adkernel.com/user-sync?zone=1&r={url}',
  ingage: 'https://usync.ingage.tech/?ssp=venice&redir={url}',
  bidr: 'https://match.prod.bidr.io/cookie-sync/venice?redirect={url}',
  admanmedia: 'https://cs.admanmedia.com/sync?redirect={url}',
  lotame: 'https://sync.crwdcntrl.net/map/c=12345/tp=VENICE?redirect={url}',
  // --- интерстишлы (страница-предупреждение, не 302) ---
  google: 'https://www.google.com/url?q={url}',
  youtube: 'https://www.youtube.com/redirect?q={url}',
  steam: 'https://steamcommunity.com/linkfilter/?u={url}',
  facebook: 'https://l.facebook.com/l.php?u={url}',
  instagram: 'https://l.instagram.com/?u={url}',
  hrefli: 'https://href.li/?{url}',
};

export const MAX_TEMPLATE_LENGTH = 2048;
const UID_RE = /^[A-Za-z0-9._~-]{1,128}$/;

export function allowCustom() {
  return process.env.SYNC_ALLOW_CUSTOM === '1';
}

export function listTemplates() {
  return Object.entries(TEMPLATES).map(([name, template]) => ({
    name,
    template,
    verified: VERIFIED.has(name),
    interstitial: INTERSTITIAL.has(name),
  }));
}

// share.google: id — запись в базе Google, из произвольного URL не выводится.
// Принимаем обе формы и всегда отдаём две: share.google и www.google.com.
const SHARE_RE = /(?:share\.google\/|google\.com\/share\.google\?q=)([A-Za-z0-9_-]{6,32})/;

export function shareVariants(raw) {
  if (typeof raw !== 'string') return [];
  const value = raw.trim();
  if (!value || value.length > MAX_TEMPLATE_LENGTH) return [];
  const match = SHARE_RE.exec(value);
  if (!match) return [];
  const id = match[1];
  return [
    `https://share.google/${id}`,
    `https://www.google.com/share.google?q=${id}`,
  ];
}

function randomHex(n) {
  return randomBytes(Math.ceil(n / 2))
    .toString('hex')
    .slice(0, n);
}

export function fillTemplate(template, target, uids = {}) {
  const values = {
    url: encodeURIComponent(target),
    bust: String(Math.floor(1e12 + Math.random() * 9e12)),
    uuid: randomUUID(),
    hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
    fp: `${randomUUID()}-tuct${randomHex(8)}`,
    cburl: encodeURIComponent(ADSCALE),
    omnitag_uid: uids.omnitag || DEFAULT_UIDS.omnitag,
    b64url: Buffer.from(target, 'utf8').toString('base64url'),
  };

  return template.replace(/\{([a-z0-9_]+)\}/g, (match, key) => {
    if (key in values) return values[key];
    if (uids[key]) return uids[key];
    return match;
  });
}

export function fillSync(name, target, uids = {}) {
  const template = TEMPLATES[name];
  if (!template) throw new Error('unknown_template');
  return fillTemplate(template, target, uids);
}

const TEMPLATE_NAME_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/i;

export function sanitizeTemplates(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  for (const [name, value] of Object.entries(raw)) {
    if (!TEMPLATE_NAME_RE.test(name)) continue;
    if (typeof value !== 'string') continue;
    const template = value.trim();
    if (template.length > MAX_TEMPLATE_LENGTH) continue;
    if (!template.includes('{url}')) continue;

    try {
      const probeUrl = new URL(template.replace(/\{[a-z0-9_]+\}/gi, 'x'));
      if (probeUrl.protocol !== 'https:') continue;
      if (probeUrl.username || probeUrl.password) continue;
    } catch {
      continue;
    }

    if (name in TEMPLATES) continue;
    out[name] = template;
  }

  return out;
}

export function sanitizeUids(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') continue;
    const clean = value.trim();
    if (UID_RE.test(clean)) out[key] = clean;
  }
  return out;
}

export function normalizeTarget(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 2048) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
