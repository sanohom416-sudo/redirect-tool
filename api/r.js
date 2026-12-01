import { decode } from '../lib/token.js';

const MISSING = `<!doctype html><meta charset="utf-8"><title>Ссылка недействительна</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#12101a;color:#e8e4f2;display:grid;place-items:center;height:100vh;margin:0}
div{max-width:420px;text-align:center;padding:24px}a{color:#a78bfa}</style>
<div><h1>Ссылка недействительна</h1><p>Токен повреждён, истёк или подпись не совпала.</p><a href="/">← К генератору</a></div>`;

export default function handler(req, res) {
  const target = decode(req.query.token);

  if (!target) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(MISSING);
  }

  // Пробрасываем utm_* и прочие метки из входящего запроса, если их нет в адресе назначения.
  for (const [key, value] of Object.entries(req.query)) {
    if (key === 'token' || target.searchParams.has(key)) continue;
    if (typeof value === 'string') target.searchParams.set(key, value);
  }

  res.statusCode = 302;
  res.setHeader('Location', target.toString());
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end();
}
