const DUB_DOMAIN = process.env.DUB_DOMAIN || '';

export function shortenerProvider() {
  return String(process.env.SHORTENER_PROVIDER || '').toLowerCase();
}

export function shortenerReady() {
  return shortenerProvider() === 'dub' && Boolean(process.env.DUB_TOKEN);
}

export function shortenerLabel() {
  return 'Dub';
}

export async function shorten(longUrl) {
  const provider = shortenerProvider();
  if (provider !== 'dub' || !process.env.DUB_TOKEN) {
    throw new Error('shortener_not_configured');
  }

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
  if (!data.shortLink) throw new Error('dub_empty_response');
  return data.shortLink;
}
