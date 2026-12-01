import { escapeHtml } from '../lib/token.js';
import { resolveLink, countClick } from '../lib/link.js';

function page(target, show) {
  const href = escapeHtml(target.toString());
  const host = escapeHtml(target.hostname.replace(/^www\./, ''));
  const fullPath = escapeHtml(target.hostname + target.pathname + target.search);
  const icon = `https://www.google.com/s2/favicons?sz=256&domain=${encodeURIComponent(target.hostname)}`;
  const title = `Переход на ${host}`;
  const description = `Ссылка ведёт на ${fullPath}`;

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="${host}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${icon}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${icon}">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;
    background:radial-gradient(900px 500px at 50% -10%,#241b3a 0%,transparent 60%),#0e0c14;
    color:#eae6f5;font:15px/1.55 "Segoe UI",system-ui,sans-serif;padding:24px}
  .card{width:100%;max-width:440px;background:#17141f;border:1px solid #2a2438;border-radius:18px;
    padding:26px 24px 22px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
  .head{display:flex;align-items:center;gap:12px;margin-bottom:18px}
  .icon{width:40px;height:40px;border-radius:11px;background:linear-gradient(135deg,#8b5cf6,#4c1d95);
    display:grid;place-items:center;font-size:18px}
  .head h1{font-size:16px;margin:0;font-weight:650}
  .head p{margin:2px 0 0;color:#8d86a3;font-size:12.5px}
  .target{display:flex;align-items:center;gap:10px;background:#1d1928;border:1px solid #2a2438;
    border-radius:12px;padding:10px 12px;margin-bottom:16px}
  .target img{width:20px;height:20px;border-radius:4px;flex:none}
  .target span{font:12.5px/1.4 ui-monospace,Consolas,monospace;color:#c9b8ff;word-break:break-all}
  .go{display:block;text-align:center;text-decoration:none;font-weight:600;color:#fff;
    background:linear-gradient(135deg,#8b5cf6,#6d3ff0);border-radius:12px;padding:12px 18px;
    box-shadow:0 10px 26px rgba(109,63,240,.35)}
  .go:hover{filter:brightness(1.08)}
  .meta{margin-top:14px;color:#8d86a3;font-size:12.5px;text-align:center}
  .meta a{color:#a78bfa;text-decoration:none}
  .meta a:hover{text-decoration:underline}
  .bar{height:3px;background:#241f33;border-radius:3px;overflow:hidden;margin-top:16px}
  .bar i{display:block;height:100%;width:0;background:#8b5cf6;animation:fill ${show} linear forwards}
  @keyframes fill{to{width:100%}}
</style>
${show ? `<meta http-equiv="refresh" content="${show};url=${href}">` : ''}
</head>
<body>
  <div class="card">
    <div class="head">
      <div class="icon">↗</div>
      <div>
        <h1>Переход по ссылке</h1>
        <p>Сейчас откроется внешний сайт</p>
      </div>
    </div>

    <div class="target">
      <img src="${icon}" alt="" referrerpolicy="no-referrer">
      <span>${fullPath}</span>
    </div>

    <a class="go" href="${href}" rel="noopener noreferrer nofollow">Перейти на ${host}</a>

    <div class="meta">
      ${show ? `Автоматический переход через ${show} с.` : 'Проверь адрес перед переходом.'}
      &nbsp;·&nbsp; <a href="/">отменить</a>
    </div>
    ${show ? '<div class="bar"><i></i></div>' : ''}
  </div>
</body>
</html>`;
}

function invalid() {
  return `<!doctype html><meta charset="utf-8"><title>Ссылка недействительна</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#12101a;color:#e8e4f2;display:grid;place-items:center;height:100vh;margin:0}
div{max-width:420px;text-align:center;padding:24px}a{color:#a78bfa}</style>
<div><h1>Ссылка недействительна</h1><p>Токен повреждён, истёк или подпись не совпала.</p><a href="/">← К генератору</a></div>`;
}

export default async function handler(req, res) {
  const link = await resolveLink(req.query.token);

  if (!link) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(invalid());
  }

  const target = link.target;
  for (const [key, value] of Object.entries(req.query)) {
    if (key === 'token' || key === 'auto' || target.searchParams.has(key)) continue;
    if (typeof value === 'string') target.searchParams.set(key, value);
  }

  const auto = Math.min(Math.max(parseInt(req.query.auto, 10) || 0, 0), 15);

  await countClick(link.key);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; img-src https://www.google.com; base-uri 'none'; form-action 'none'",
  );
  res.end(page(target, auto));
}
