# Редирект-сервис для Vercel

Генератор ссылок на своём домене: 302-редирект, страница перехода с OG-превью,
свои слаги (`/go/youtube-1`), счётчик кликов и режим внешнего шортенера (Bitly / Dub).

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
| `SHORTENER_PROVIDER` | `bitly` или `dub` — включает режим «Короткая ссылка». |
| `BITLY_TOKEN` | Access token Bitly (Generic Access Token). |
| `BITLY_DOMAIN` | Опционально: свой домен, подключённый в Bitly. |
| `DUB_TOKEN` | API-ключ Dub.co. |
| `DUB_DOMAIN` | Опционально: свой домен в Dub. |

## Режимы

| Режим | Ссылка | Что делает |
|---|---|---|
| `redirect` | `/r/<token>` | 302 на цель, `no-referrer`, `noindex`, проброс utm-меток |
| `page` | `/go/<token>` | Страница-переход: хост, кнопка, OG-превью, `?auto=5` → автопереход |
| `short` | внешний | Bitly/Dub создаёт короткую ссылку через API |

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

Клики пишутся в `clicks:<token>` при каждом переходе через `/r/` и `/go/`.
Для режима `short` статистика — в панели Bitly/Dub.

## Что не сделано намеренно

Нет обёртки ссылок в чужие open-redirect эндпоинты (трекеры, AMP, доверенные домены)
для маскировки адреса. Такие цепочки нарушают ToS чужих сервисов, ломаются при закрытии
редиректа и ловятся фильтрами платформ. Вместо этого — свой домен, свои слаги, OG-превью
и честная страница перехода.
