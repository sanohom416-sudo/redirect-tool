# Редирект-сервис для Vercel

Генератор ссылок на своём домене: 302-редирект, страница перехода с OG-превью,
свои слаги (`/go/youtube-1`), счётчик кликов, режим внешнего шортенера (Bitly / Dub)
и режим cookie-sync / usersync-редиректов на произвольный адрес с общей историей.

Без зависимостей. Если Upstash не настроен, всё работает на self-contained токенах.

## Деплой

1. Залей папку на GitHub (веб-загрузка или `git push`).
2. `vercel.com/new` → Import Git Repository → Framework Preset: **Other**,
   Build Command и Output Directory — пустые → **Deploy**.
3. Открой домен — генератор уже там.

## Переменные окружения

| Переменная | Зачем |
|---|---|
| `ADMIN_KEY` | Ключ(и) админа через запятую. Заменяет встроенный ключ из `lib/auth.js`. |
| `ACCESS_KEYS` | Обычные ключи через запятую (роль `guest`). |
| `AUTH_SECRET` | Секрет подписи сессий. Без него — `REDIRECT_SECRET` или встроенный. |
| `REDIRECT_SECRET` | HMAC-подпись токенов. Меняет формат ссылок — старые перестанут работать. |
| `UPSTASH_REDIS_REST_URL` | Хранилище для своих слагов и статистики (Upstash Redis / Vercel KV). |
| `UPSTASH_REDIS_REST_TOKEN` | Токен того же хранилища. |
| `SHORTENER_PROVIDER` | `dub` — включает режим «Короткая ссылка». |
| `DUB_TOKEN` | API-ключ Dub.co. |
| `DUB_DOMAIN` | Опционально: свой домен в Dub. |
| `SYNC_ALLOW_CUSTOM` | `1` — разрешить свои шаблоны в `POST /api/sync` через `templates`. |

## Доступ

Сайт и API генерации закрыты ключом: без входа `/api/make`, `POST /api/sync`
и `/api/stats` отвечают `401`. Публичны только переходы `/r/…`, `/go/…`,
`/api/config` и список шаблонов `GET /api/sync`.

Вход — ключ в поле на стартовом экране. Сессия живёт 7 дней в HttpOnly-cookie,
выход — кнопка «выйти» в шапке.

Встроенный ключ админа:

```
unc_a_17-etocpncB0on9R0wIwwt9FBzecyO90
```

Его стоит заменить через `ADMIN_KEY` в переменных окружения Vercel. Дополнительные
ключи для людей — `ACCESS_KEYS` (роль `guest`, права те же, только бейдж другой).

## Режимы

| Режим | Ссылка | Что делает |
|---|---|---|
| `redirect` | `/r/<token>` | 302 на цель, `no-referrer`, `noindex`, проброс utm-меток |
| `page` | `/go/<token>` | Страница-переход: хост, кнопка, OG-превью, `?auto=5` → автопереход |
| `short` | внешний | Dub.co создаёт короткую ссылку через API |

Свой слаг работает для `redirect` и `page`: `/go/youtube-1` вместо длинного токена.
Требует хранилище. Слаг: 3–64 символа, латиница, цифры, `-`, `_`.

## Первый хоп для письма

В генераторе есть выбор первого хопа — ссылка начинается с доверенного домена:

| Значение | Поведение |
|---|---|
| `none` | Свой домен, чистый 302 |
| `twitter` | `twitter.com/logout?redirect_after_logout=…`, 302 без экрана; Telegram/Slack превью не покажет |
| `vk` | `away.vk.com/away.php?to=…`, 302 + куки VK, для RU |
| `amp` | `cdn.ampproject.org/c/s/<домен>/<путь>`, 200 + soft-redirect, без OG |
| `href` | `href.li/?…`, 200 + meta, режет Referer |
| `translate` | `<домен-with-dashes>.translate.goog`, Google-прокси; нужен домен без дефисов |
| `google` | `google.com/url?q=…`, экран «Redirect Notice» |
| `youtube` | `youtube.com/redirect?q=…`, экран «вы уходите» |

Хоп — клиентская обёртка: `POST /api/make` и `/api/sync` получают обычную нашу ссылку,
а в историю и в буфер попадает уже обёрнутая. Выбор хранится в `localStorage`.
Чем длиннее цепочка, тем важнее держать её ≤ 2 хопов; `google`/`youtube` добавляют экран и клик.

## API

Все запросы ниже требуют вход (HttpOnly-cookie сессии), кроме `GET /api/config`
и `GET /api/sync`. Без сессии — `401 { "error": "unauthorized" }`.

```http
POST /api/make
{ "urls": ["https://example.com"], "mode": "page", "slug": "promo", "ttl": 86400,
  "obfuscate": true, "obfuscationLevel": "max" }
→ { "links": [{ "url": "...", "target": "...", "token": "...", "mode": "page", "obfuscation": "max" }], "invalid": [], "count": 1, "obfuscation": "max" }
```

- `mode`: `redirect` | `page` | `short`, по умолчанию `redirect`
- `slug`: только для одной ссылки, нужен Upstash
- `ttl`: секунды, до 90 дней, `0` — без срока
- `obfuscate`: `true`, чтобы скрыть целевой адрес внутри токена
- `obfuscationLevel`: `light` (XOR + base64url), `medium` (deflate + XOR),
  `max` (AES-256-GCM, ключ из `REDIRECT_SECRET`, без него — встроенный).
  Слаг и режим `short` не обфусцируются: адрес и так лежит на сервере/у провайдера
- максимум 200 ссылок за запрос, каждая до 2048 символов, только `http/https`

Токены обфускации имеют префиксы: `o1.` — light, `o2.` — medium, `s1.` — max.
Старые токены без префикса продолжают работать.

```http
GET /api/stats?token=promo
GET /api/stats?tokens=promo,AbC123
→ { "stats": [{ "token": "promo", "clicks": 12 }], "total": 12 }
```

```http
GET /api/config
→ { "modes": ["redirect","page","short"], "store": true, "shortener": true, "shortenerLabel": "Dub", "secret": false, "obfuscation": {"levels": ["light","medium","max"], "defaultLevel": "max"}, "sync": {"templates": 41, "custom": false}, "limits": {...} }
```

Интерфейс на старте дергает `/api/config`, чтобы понять, доступно ли хранилище:
если нет, поле слага блокируется.

Клики пишутся в `clicks:<token>` при каждом переходе через `/r/` и `/go/`,
но в интерфейсе статистики больше нет. Режимы `page` и `short` остаются в API,
в интерфейсе их нет.

## Cookie-sync (usersync)

Режим «Cookie-sync» в генераторе: берёт один целевой адрес и собирает ссылки на
usersync-эндпоинты SSP/DSP, которые ставят куку партнёра и возвращают пользователя
на цель. Результат попадает в общую «Историю» — так же, как обычные редиректы:
сохраняется в `localStorage`, копируется и очищается вместе с ними.

```http
GET /api/sync
→ { "templates": [{ "name": "adnxs", "template": "https://ib.adnxs.com/getuid?{url}", "verified": true, "interstitial": false }], "count": 41, "verified": ["adnxs","smartadserver","vk","groovinads","postrelease"], "custom": false, "limits": {...} }

POST /api/sync
{ "url": "https://example.com", "limit": 10, "only": "adnxs,openx", "exclude": "lotame", "shuffle": true, "verified": true, "check": false, "obfuscate": true, "obfuscationLevel": "max", "obfuscationMode": "target", "uids": { "myid": "…" } }
→ { "target": "https://example.com/", "count": 12, "items": [{ "name": "adnxs", "url": "…", "verified": true, "interstitial": false, "token": "…", "obfuscation": "max", "obfuscationMode": "target" }], "obfuscation": "max", "obfuscationMode": "target", "check": false, "checked": null, "custom": 0 }
```

- `limit`: 1–60, остальные фильтры — подстроки имён без учёта регистра
- `obfuscate`: `true` — шифрует адрес через `/r/<token>` с уровнем `obfuscationLevel` (`light` / `medium` / `max`) и опциональным `ttl`
- `obfuscationMode`: `target` (по умолчанию: прячет цель внутри sync-ссылки, `partner → /r/<token> → цель`), `wrap` (оборачивает саму sync-ссылку, `/r/<token> → partner → цель`), `both` (оба этапа)
- `check: true` — сервер опрашивает до 24 ссылок (`redirect: manual`, 3.5 с, 12 параллельно)
  и добавляет `status` (`302` / `pix` / `ok` / `--`), `code`, `location`
- `uids` — свои идентификаторы для плейсхолдеров, например `{"myid":"abc123"}`
- `templates` — свои шаблоны `{name: "https://…?redirect={url}"}`, только при `SYNC_ALLOW_CUSTOM=1`
- `interstitial: true` у `google`, `youtube`, `steam`, `facebook`, `instagram`, `hrefli`:
  это HTML-страница-предупреждение, а не 302

Ограничения, чтобы не обманывать себя:

- часть эндпоинтов отвечает картинкой-пикселем, а не 302 — во вкладке это пустая страница,
  статус видно только через `check`;
- `pubId` / `pid` / `zone` в шаблонах сэмпловые: мёртвый ответ обычно значит «нужен
  валидный id», а не «эндпоинт сломан».


