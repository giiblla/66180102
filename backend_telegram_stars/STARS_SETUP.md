# Настройка Telegram Stars (Cloudflare Worker)

`worker.js` — минимальный сервер без внешних зависимостей для продажи **Telegram Stars (`XTR`)** в «Лапках и Грядках». Выдача наград серверная: Telegram присылает webhook `successful_payment`, Worker записывает право на товар, игра забирает его через `/claim`.

## Что продаётся

| `productId` | Товар | Цена | Что делает |
|---|---|---:|---|
| `paws_10` | 10 Golden Paws | 15 ★ | +10 🐾 |
| `starter_pack` | Стартовый набор | 25 ★ | +25 000 монет и +20 🐾 |
| `paws_50` | 50 Golden Paws | 50 ★ | +50 🐾 |
| `no_ads` | Отключение рекламы | 75 ★ | награды за рекламу сразу, без роликов |

Цены и состав товаров хранятся только в Worker. Цифры на клиенте — только для отображения.

## Шаги запуска

1. **Создайте Worker в Cloudflare**
   - Cloudflare Dashboard → **Workers & Pages** → **Create Worker**.
   - Вставьте содержимое `backend_telegram_stars/worker.js` и нажмите **Deploy**.
   - Скопируйте URL вида `https://paws-stars.<subdomain>.workers.dev`.

2. **Создайте KV namespace для покупок (обязательно для реальных продаж)**
   - Workers & Pages → **KV** → создайте namespace, например `PAWS_PAYMENTS`.
   - В настройках Worker добавьте binding **Variables and Secrets → KV namespace** с именем `PAYMENTS`.
   - Без этого binding `/claim` отвечает 503, а `successful_payment` возвращает 500 и не теряет платёж молча.
   - Необязательно: создайте ещё один namespace `PAWS_ANALYTICS` и добавьте binding **ANALYTICS**, чтобы события аналитики сохранялись в KV 90 дней. Без него Worker просто пишет события в логи (`wrangler tail`).

3. **Добавьте секреты**
   - `BOT_TOKEN` — токен бота из `@BotFather` (тип **Secret**).
   - `WEBHOOK_SECRET` — длинная случайная строка (тип **Secret**).
   - Необязательно: `ALLOWED_ORIGIN` — домен Mini App, например `https://giiblla.github.io` (по умолчанию `*`).
   - Необязательно: `INIT_DATA_MAX_AGE_SEC` — максимальный возраст `initData` в секундах (по умолчанию `86400`).

4. **Привяжите Webhook с секретом**
   ```bash
   curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
     -d "url=https://paws-stars.<subdomain>.workers.dev/webhook" \
     -d "secret_token=<WEBHOOK_SECRET>"
   ```
   Проверка: `getWebhookInfo` должен показать `"pending_update_count": 0`.

5. **Подключите Worker в игре (`index.html`)**
   ```js
   window.GAME_CONFIG = {
     starsBackendUrl: "https://paws-stars.<subdomain>.workers.dev/create-invoice",
     analyticsUrl: "",
     adsgramRewardedBlockId: "",
     adsgramInterstitialBlockId: "",
     debug: false
   };
   ```
   `sdk.js` сам отбросит суффикс `/create-invoice` и будет ходить на `/create-invoice` и `/claim` на том же Worker.

6. **Проверьте на тестовой покупке**
   - Откройте бота → Mini App → магазин. Должна появиться строка «Проверяем покупки…», затем «Покупки синхронизированы».
   - Купите `paws_10` за 15 ★. После `paid` игра запросит `/claim`; в KV появятся ключи `charge:<id>` и `grant:<userId>:<id>`.
   - Убедитесь, что при повторном входе награда не начисляется второй раз и что на другом устройстве она подхватывается.

## Маршруты

- `POST /create-invoice` — проверяет подпись `initData`, её возраст и пользователя, сверяет `productId` с серверным каталогом и вызывает `createInvoiceLink` с валютой `XTR`. Возвращает `{ invoiceUrl }`.
- `POST /webhook` — только с корректным `X-Telegram-Bot-Api-Secret-Token`:
  - `pre_checkout_query` → `ok: true` только если товар существует, пользователь совпадает, валюта `XTR`, сумма равна серверной цене;
  - `successful_payment` → повторно проверяет payload, пользователя, валюту и сумму, пишет `charge:<chargeId>` и `grant:<userId>:<chargeId>` в `PAYMENTS`. Обе записи идемпотентны.
- `POST /claim` — проверяет `initData` и возвращает только гранты этого пользователя: `{ ok: true, grants: [{ chargeId, productId, ts }] }`. Список строится по ключам `grant:<userId>:*` (источник истины); `pending:<userId>` — кэш, который дополняется легаси-записями.
- `POST /claim-ack` — подтверждает выдачу: удаляет ключи `grant:<userId>:<chargeId>` и чистит `pending:<userId>`. Клиент вызывает его только после успешной записи облачного сейва.
- `POST /analytics` — принимает батч событий из `js/analytics.js` (`{ v: 1, events: [...] }`), чистит поля, отбрасывает неизвестные события и сохраняет в KV `ANALYTICS` на 90 дней (или пишет в лог, если binding не задан).

## Как начисляется товар

1. Игра вызывает `/create-invoice` и открывает счёт через `Telegram.WebApp.openInvoice`.
2. После оплаты Telegram присылает `successful_payment` на `/webhook`; Worker пишет грант в KV.
3. Игра получает статус `paid`, запрашивает `/claim` (до трёх попыток, если вебхук ещё не успел прийти) и применяет только новые `chargeId`.
4. Клиент не может выдать товар без оплаты: награду начисляет лишь грант из KV, а `/claim` подписан `initData`.
5. При каждом входе и открытии магазина игра снова вызывает `/claim`: покупки восстанавливаются на другом устройстве, а повторные гранты игнорируются по `chargeId`. Если вебхук не успел прийти, при следующем входе награда всё равно подхватится.

## Что проверить перед реальным запуском

- Лимит запросов Telegram Bot API и скорость доставки вебхука.
- Если сервер Telegram не смог доставить вебхук, он повторит его; ключи идемпотентны, дублей наград не будет.
- Обновление клиента: старые версии, где начисление шло на клиенте, лучше не использовать при включённом Worker, иначе товар может начислиться дважды. Листингуются только сборки с `claimGrants`.
- Политика возвратов и поддержка (`/paysupport` в боте) — требование Telegram для Stars.

## Команды бота и дополнительные переменные окружения

- `ADMIN_TELEGRAM_ID` — числовой Telegram ID администратора (обязательно для `/refund`; без него команда никому не доступна).
- `WEBAPP_URL` — HTTPS-адрес игры для inline-кнопки в `/start` (по умолчанию `https://giiblla.github.io/66180102/`).
- `SUPPORT_CONTACT` — необязательный контакт поддержки (например `@your_support` или e-mail) для ответа в `/paysupport`.

Пример возврата (только от аккаунта с `ADMIN_TELEGRAM_ID`):
```
/refund stx_1234567890abcdef
```
Worker проверит запись `charge:<id>` в KV `PAYMENTS`, вызовет `refundStarPayment`, пометит платёж как `refunded: true` и удалит ещё не выданный грант из `grant:<userId>:<id>` и `pending:<userId>`.
