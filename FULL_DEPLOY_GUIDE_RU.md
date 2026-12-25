# Полное руководство по релизу «Лапки и Грядки» (Paws & Patches)

Релизная сборка включает все доработки этапов **№1–№13** и **H1–H5 (№15)**: QA-фиксы, CI, серверный лидерборд, шеринг/рефералы, команды поддержки Stars (`/start`, `/paysupport`, `/refund`), аналитику и `/dashboard`, лимиты Adsgram, ежедневные квесты, мобильный UX/a11y, локализацию `RU / EN / TR`, экспорт/импорт `PP8:...`, бэкап повреждённых сейвов, защиту XSS/CSP/rate limit/`Origin` и улучшения витрины магазина (`starter_pack` `25K + 20 🐾`, `no_ads_hint`, бейдж `paws_50`, подсветка `#dot-shop`).

---

## 1. GitHub Pages и CI

1. Распакуйте содержимое архива `paws_and_patches_final_build.zip` в корень репозитория `giiblla/66180102` (файлы `index.html`, `js/`, `css/`, `assets/` должны лежать в корне).
2. Запушьте изменения в ветку `main`.
3. В репозитории откройте **Actions** и убедитесь, что workflow `.github/workflows/tests.yml` зелёный (проверка синтаксиса + все 7 тестовых наборов: `core`, `events`, `sdk`, `worker`, `i18n`, `migrate`, `ui-security`).
4. В **Settings → Pages** выберите Source: `Deploy from a branch`, ветка `main`, папка `/ (root)`. Зафиксируйте итоговый HTTPS-адрес игры (например, `https://giiblla.github.io/66180102/`).

---

## 2. Cloudflare Worker, KV и секреты

1. Создайте Cloudflare Worker и вставьте код из `backend_telegram_stars/worker.js` (ESM-формат).
2. Создайте два **KV Namespace** и привяжите их к Worker:
   - `PAYMENTS` — платежи Stars, гранты, `/claim`, лидерборд `leaderboard_top`, rate limit `/create-invoice`.
   - `ANALYTICS` — события аналитики, дневные агрегаты, `/stats` и `/dashboard`.
3. Задайте переменные окружения и секреты Worker (точные имена из кода):
   - **Secrets (секретные):**
     - `BOT_TOKEN` — токен бота от `@BotFather`.
     - `WEBHOOK_SECRET` — случайная строка для проверки заголовка `X-Telegram-Bot-Api-Secret-Token`.
     - `STATS_KEY` — секретный ключ доступа к `GET /stats` и `GET /dashboard` (передаётся только в заголовке `X-Stats-Key`; вариант `?key=...` отключён из соображений безопасности).
   - **Variables (обычные переменные):**
     - `WEBAPP_URL` — публичный HTTPS-адрес игры (для кнопки `web_app` в `/start`).
     - `ALLOWED_ORIGIN` — origin вашей игры, например `https://giiblla.github.io` (для CORS и проверки `Origin` на `POST /analytics`; можно перечислить несколько через запятую).
     - `ADMIN_TELEGRAM_ID` — числовой Telegram ID владельца (только ему разрешена команда `/refund <charge_id>`).
     - `SUPPORT_CONTACT` — контакт поддержки для `/paysupport` (например, `@your_support`).
     - `INIT_DATA_MAX_AGE_SEC` — (опционально) срок жизни `initData` в секундах (по умолчанию `86400`).
4. Выполните Deploy и запишите базовый URL Worker: `https://<worker>.workers.dev`.

---

## 3. Telegram Webhook и `@BotFather`

1. Установите webhook (подставьте свои значения):
   ```bash
   curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{
       "url": "https://<worker>.workers.dev/webhook",
       "secret_token": "<WEBHOOK_SECRET>",
       "allowed_updates": ["message", "pre_checkout_query"]
     }'
   ```
2. В `@BotFather` настройте:
   - `/setmenubutton` или Mini App URL → `https://giiblla.github.io/66180102/`.
   - `/setcommands`:
     ```text
     start - Открыть игру
     paysupport - Поддержка по оплате Stars
     ```
   - `/setdescription` и иконку игры.

---

## 4. Настройка `window.GAME_CONFIG` в `index.html`

Заполните поля в `index.html` (оставьте `debug: false` для продакшена!):

```js
window.GAME_CONFIG = {
  starsBackendUrl: "https://<worker>.workers.dev/create-invoice",
  analyticsUrl: "https://<worker>.workers.dev/analytics",
  botUsername: "YourBotNameWithoutAt",
  adsgramRewardedBlockId: "",
  adsgramInterstitialBlockId: "",
  debug: false
};
```

> **Реклама Adsgram (опционально):** когда получите реальные `blockId` в кабинете Adsgram, впишите их в `adsgramRewardedBlockId` и `adsgramInterstitialBlockId` и раскомментируйте `<script src="https://sad.adsgram.ai/js/sad.min.js"></script>` в `index.html`. В текущей сборке ID пусты, скрипт закомментирован.

---

## 5. Юридические документы (`PRIVACY.md` и `TERMS.md`)

- Перед запуском монетизации проверьте и дополните контакты в `PRIVACY.md` и `TERMS.md`.
- Убедитесь, что ссылки на них доступны из репозитория / описания бота / команды `/paysupport`.

---

## 6. Чек-лист smoke-теста в продакшене

1. Открытие игры в Telegram Mini App: шапка, 6 вкладок нижней навигации, переключение языка `RU / EN / TR` обновляет весь UI и `document.documentElement.lang`.
2. Команды бота: `/start` возвращает кнопку `web_app`, `/paysupport` возвращает контакт поддержки, `/refund` от чужого аккаунта отклоняется.
3. Ежедневные квесты в «Ярмарке»: прогресс считается, награда забирается 1 раз, бонус 7-го дня даёт `+2 🐾`.
4. Экспорт/импорт `PP8:...` в «Настройках»: экспорт копирует код без личных данных, импорт валидирует и просит подтверждение.
5. Рейтинг (`GET /leaderboard`) и кнопка «Поделиться фермой» (`openTelegramLink`).
6. Магазин Stars: проверьте порядок (`starter_pack` `25K + 20 🐾`, `no_ads`, `paws_10`, `paws_50` с бейджем `−33%`), проведите **1 реальную тестовую покупку на 15 ★** и проверьте доставку через `/claim`. При необходимости проверьте `/refund <charge_id>` с аккаунта `ADMIN_TELEGRAM_ID`.
7. Дашборд аналитики: откройте `https://<worker>.workers.dev/dashboard`, введите `STATS_KEY` в поле на странице и убедитесь, что события `open`, `first_tap`, `zone_unlock`, `quest_complete`, `shop_open` и `iap_grant` поступают.
8. Безопасность: проверьте, что без `?debug=1` нет кнопок demo-покупки, сброса сейва и панели логов, а `POST /analytics` с чужим `Origin` возвращает `403`.

---

## 7. Опционально: публикация на itch.io

1. Для сборки на `itch.io` (HTML5) используйте тот же архив (загрузите ZIP с `index.html` в корне).
2. Вне Telegram игра автоматически работает в standalone-режиме: Telegram CloudStorage не вызывается, магазин Stars скрыт, сохранения идут в `localStorage` (`paws_patches_save_v8`) с возможностью переноса через экспорт/импорт `PP8:...`.
3. На странице игры укажите поддерживаемые языки (`RU`, `EN`, `TR`) и размеры окна (portrait/responsive mobile-first).
