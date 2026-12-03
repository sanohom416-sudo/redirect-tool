import { kvMGet, storeReady } from '../lib/store.js';
import { requireAuth } from '../lib/auth.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  if (!storeReady()) {
    return res.status(503).json({
      error: 'store_not_configured',
      message: 'Статистика требует UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN',
    });
  }

  const raw = req.query.tokens || req.query.token || '';
  const tokens = String(raw)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 100);

  if (!tokens.length) {
    return res.status(400).json({ error: 'no_tokens', message: 'Передай ?token=xxx или ?tokens=a,b' });
  }

  const values = await kvMGet(tokens.map((t) => 'clicks:' + t));
  const stats = tokens.map((token, i) => ({
    token,
    clicks: Number(values[i]) || 0,
  }));

  const total = stats.reduce((sum, item) => sum + item.clicks, 0);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ stats, total });
}
