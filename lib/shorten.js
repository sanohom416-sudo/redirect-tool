const BITLY_DOMAIN = process.env.BITLY_DOMAIN || '';
const DUB_DOMAIN = process.env.DUB_DOMAIN || '';

export function shortenerProvider() {
  return String(process.env.SHORTENER_PROVIDER || '').toLowerCase();
}

export function shortenerReady() {
  const p = shortenerProvider();
  if (p === 'bitly') return Boolean(process.env.BITLY_TOKEN);
  if (p === 'dub') return Boolean(process.env.DUB_TOKEN);
  return false;
}

export async function shorten(longUrl) {
  const provider = shortenerProvider();

  if (provider === 'bitly' && process.env.BITLY_TOKEN) {
    const body = { long_url: longUrl };
    if (BITLY_DOMAIN) body.domain = BITLY_DOMAIN;
    const res = await fetch('https://api-ssl.bitly.com/v4/shorten', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.BITLY_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.description || `bitly_http_${res.status}`);
    return data.link;
  }

  if (provider === 'dub' && process.env.DUB_TOKEN) {
    const body = { url: longUrl };
    if (DUB_DOMAIN) body.domain = DUB_DOMAIN;
    const res = await fetch('https://api.dub.co/links', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.DUB_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || `dub_http_${res.status}`);
    return data.shortLink;
  }

  throw new Error('shortener_not_configured');
}
