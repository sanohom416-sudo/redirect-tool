# Редирект-сервис для Vercel

Генератор ссылок на своём домене: 302-редирект, страница перехода с OG-превью,
свои слаги (`/go/youtube-1`), счётчик кликов, режим внешнего шортенера (Bitly / Dub)
и панель cookie-sync / usersync-редиректов на произвольный адрес.

Без зависимостей. Если Upstash не настроен, всё работает на self-contained токенах.

## Деплой

1. Залей папку на GitHub (веб-загрузка или `git push`).
2. `vercel.com/new` → Import Git Repository → Framework Preset: **Other**,
   Build Command и Output Directory — пустые → **Deploy**.
3. Открой домен — генератор уже там.

## Переменные окружения

| Переменная | Зачем |
|---|---|
| `REDIRECT_SECRET` | HMAC-подпись токенов. Меняет формат ссылок — старые перестанут работать. |
| `UPSTASH_REDIS_REST_URL` | Хранилище для своих слагов и статистики (Upstash Redis / Vercel KV). |
| `UPSTASH_REDIS_REST_TOKEN` | Токен того же хранилища. |
| `SHORTENER_PROVIDER` | `dub` — включает режим «Короткая ссылка». |
| `DUB_TOKEN` | API-ключ Dub.co. |
| `DUB_DOMAIN` | Опционально: свой домен в Dub. |
| `SYNC_UID_OMNITAG` | Свой живой uid для `omnitag`-синка (иначе берётся встроенный). |
| `SYNC_ALLOW_CUSTOM` | `1` — разрешить свои шаблоны в `POST /api/sync` через `templates`. |

## Режимы

| Режим | Ссылка | Что делает |
|---|---|---|
| `redirect` | `/r/<token>` | 302 на цель, `no-referrer`, `noindex`, проброс utm-меток |
| `page` | `/go/<token>` | Страница-переход: хост, кнопка, OG-превью, `?auto=5` → автопереход |
| `short` | внешний | Dub.co создаёт короткую ссылку через API |

Свой слаг работает для `redirect` и `page`: `/go/youtube-1` вместо длинного токена.
Требует хранилище. Слаг: 3–64 символа, латиница, цифры, `-`, `_`.

## API

```http
POST /api/make
{ "urls": ["https://example.com"], "mode": "page", "slug": "promo", "ttl": 86400 }
→ { "links": [{ "url": "...", "target": "...", "token": "promo", "mode": "page" }], "invalid": [], "count": 1 }
```

- `mode`: `redirect` | `page` | `short`, по умолчанию `redirect`
- `slug`: только для одной ссылки, нужен Upstash
- `ttl`: секунды, до 90 дней, `0` — без срока
- максимум 200 ссылок за запрос, каждая до 2048 символов, только `http/https`

```http
GET /api/stats?token=promo
GET /api/stats?tokens=promo,AbC123
→ { "stats": [{ "token": "promo", "clicks": 12 }], "total": 12 }
```

```http
GET /api/config
→ { "modes": ["redirect","page","short"], "store": true, "shortener": true, "shortenerLabel": "Dub", "secret": false, "sync": {"templates": 42, "custom": false}, "limits": {...} }
```

Интерфейс на старте дергает `/api/config`: недоступные режимы гаснут, поле слага
блокируется, если хранилище не настроено.

Клики пишутся в `clicks:<token>` при каждом переходе через `/r/` и `/go/`.
Для режима `short` статистика — в панели Dub.

## Cookie-sync (usersync)

Отдельная панель «Cookie-sync» на главной: берёт один целевой адрес и собирает
ссылки на usersync-эндпоинты SSP/DSP, которые ставят куку партнёра и возвращают
пользователя на цель. Там же поле для своих `share.google`-ссылок — отдаёт обе
формы (`share.google/<id>` и `www.google.com/share.google?q=<id>`).

```http
GET /api/sync
→ { "templates": [{ "name": "adnxs", "template": "https://ib.adnxs.com/getuid?{url}", "verified": true, "interstitial": false }], "count": 42, "verified": ["adnxs","smartadserver","vk","groovinads","postrelease"], "custom": false, "share": true, "limits": {...} }

POST /api/sync
{ "url": "https://example.com", "limit": 10, "only": "adnxs,openx", "exclude": "lotame", "shuffle": true, "verified": true, "check": false, "uids": { "omnitag": "…" }, "shares": ["https://share.google/XXXX"] }
→ { "target": "https://example.com/", "count": 12, "items": [{ "name": "share1", "url": "…", "verified": false, "shared": true }], "check": false, "checked": null, "custom": 0, "shares": 2, "invalidShares": 0 }
```

- `limit`: 1–60, остальные фильтры — подстроки имён без учёта регистра
- `shares`: до 20 ссылок `share.google/<id>` или `google.com/share.google?q=<id>`;
  каждая даёт две формы — `share.google/<id>` и `www.google.com/share.google?q=<id>`
  (вторая идёт с домена Google и проходит лучше). Идут перед шаблонами, дедуплицируются.
- `check: true` — сервер опрашивает до 24 ссылок (`redirect: manual`, 3.5 с, 12 параллельно)
  и добавляет `status` (`302` / `pix` / `ok` / `--`), `code`, `location`
- `uids` — свои идентификаторы, например `{"omnitag":"<32 hex>"}`
- `templates` — свои шаблоны `{name: "https://…?redirect={url}"}`, только при `SYNC_ALLOW_CUSTOM=1`
- `interstitial: true` у `google`, `youtube`, `steam`, `facebook`, `instagram`, `hrefli`:
  это HTML-страница-предупреждение, а не 302

Ограничения, чтобы не обманывать себя:

- часть эндпоинтов отвечает картинкой-пикселем, а не 302 — во вкладке это пустая страница,
  статус видно только через `check`;
- `pubId` / `pid` / `zone` в шаблонах сэмпловые: мёртвый ответ обычно значит «нужен
  валидный id», а не «эндпоинт сломан»;
- `omnitag` принимает только живой uid из своей базы — бери свежий и передавай
  через `SYNC_UID_OMNITAG` или `uids`.


