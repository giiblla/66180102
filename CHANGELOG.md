# Changelog — Лапки и Грядки (Paws & Patches)

## Хотфикс 2026-12-25 (по итогам ревью + KV-экономия)

- **`starter_pack`:** реальный серверный путь выдачи `applyGrants()` теперь начисляет **25 000 монет + 20 🐾**, как и обещают Worker, UI и `grantPurchase()`. `STARS_SETUP.md` синхронизирован.
- **`/claim` устойчив к гонке вебхуков:** источник истины — ключи `grant:<userId>:<chargeId>`, а `pending:<userId>` используется только как кэш и дополняется легаси-записями (обновляется только при расхождении).
- **Подтверждение грантов после облачного сейва:** `syncGrants()` и покупка в магазине вызывают `ackProcessedGrants()`, который ждёт успешной записи в Telegram CloudStorage.
- **`GET /stats`:** `STATS_KEY` принимается только в заголовке `X-Stats-Key`; вариант `?key=...` отключён.
- **Экономия Cloudflare KV и защита `/leaderboard/submit`:** `HEARTBEAT_MS = 600000` (10 мин), сырые `ev:*` пишутся только для критичных событий, добавлен `dirty`-флаг агрегата `stats_day:*`, `env.PAYMENTS.put()` обёрнут в `try/catch` (`503 JSON`), добавлена кнопка обновления топа + часовое автообновление, кэш-бастер `?v=8.5`.
- **CI и документация:** обновлён `.github/workflows/tests.yml` (Node 22, синтаксис + все 7 наборов), README и FULL_DEPLOY_GUIDE_RU актуализированы.

## Релиз 2026-12-24 (этапы №1–№13 + H1–H5 из №15)

### Надёжность, QA-фиксы и CI (№1–№2)
- Закрыты все P0/P1/P2 баги из QA-аудита (`BUG-01`–`BUG-23`): гонка облачного сейва, таймауты `loadScript` и `tgCloudGet`, сброс `labSlots`/бустов на престиже, единый `addCoins()`, миграция хелперов/техно/талантов, анти-откат для офлайн-дохода.
- Добавлен GitHub Actions CI (`.github/workflows/tests.yml`) для синтаксических проверок (включая ESM `worker.js`) и запуска всех 7 наборов тестов.

### Серверный лидерборд, шеринг и рефералы (№3–№4)
- Cloudflare Worker: `POST /leaderboard/submit` и `GET/POST /leaderboard` (единый ключ `leaderboard_top` в KV `PAYMENTS`, топ-50, хэшированный `uid`, санитизированный `first_name`, `isMe`, без утечки PII).
- На клиенте: кнопка «Поделиться фермой» (`openTelegramLink` + fallback), реферальная ссылка `t.me/<bot>?startapp=ref_<id>`, `processReferral()` (+3 🐾 приглашённому, защита от самореферала и дубликатов).

### Поддержка Stars, юридический минимум и аналитика (№5–№6)
- Команды бота в webhook: `/start` (inline-кнопка `web_app`), `/paysupport`, `/refund <charge_id>` (строго для `ADMIN_TELEGRAM_ID`).
- Документы: `PRIVACY.md`, `TERMS.md`, обновлён `backend_telegram_stars/STARS_SETUP.md` и `FULL_DEPLOY_GUIDE_RU.md`.
- Аналитика `js/analytics.js` (`cid`, `sid`, `session_heartbeat`, `session_end`) и закрытые эндпоинты `GET /stats`, `GET /dashboard` (защита `STATS_KEY`, `Referrer-Policy: no-referrer`).

### Реклама Adsgram и симуляция экономики (№7–№8)
- Строгая проверка `res && res.done === true`, `.finally()` снятие паузы, лимиты rewarded (кулдаун 20 с, 20/день), мягкий старт interstitial (после 1 престижа или 5 открытых зон), обход для `no_ads`.
- Детерминированный симулятор `tools/simulate.cjs` (без изменения баланса `js/data.js`).

### Удержание, мобильный UX и доступность (№9–№10)
- **Ежедневные квесты** (`js/core.js`, `js/ui.js`, `js/i18n.js`): 3 задания по `getTodayKey()` (монеты, тапы, заказы), защита от отката часов, бонус дня и **+2 🐾** за 7-й завершённый день серии.
- **UX и a11y (`css/styles.css`, `index.html`, `js/ui.js`)**: адаптация для 320–400px и landscape (`max-height: 500px`), `@media (prefers-reduced-motion: reduce)`, `:focus-visible` и `:active` состояния, контраст `--red` (`#c81e1e`, `6.47:1`) и `--muted` (`#6b4f3a`, `7.35:1`), `aria-label` для всех кнопок нижней навигации и шапки, замена эмодзи в разметке на PNG-иконки из `assets/ico_*.png`.

### Локализация RU / EN / TR (№11)
- Вычищен хардкод (`js/core.js`, `js/ui.js`), добавлены `nameTr`/`descTr` для всех 37 записей `js/data.js`.
- Добавлен полный турецкий словарь **`tr`** с **100% паритетом ключей** `ru`/`en`/`tr` (`tests/i18n.test.cjs`), автоопределение `navigator.language` и 3-кнопочный переключатель `RU / EN / TR` в настройках с обновлением `document.documentElement.lang`, шапки, навигации и открытой модалки.

### Надёжность сохранений и экспорт (№12)
- Экспорт/импорт прогресса в версионированном base64 UTF-8 формате (`PP8:...`) без личных данных (`exportSaveCode`, `parseSaveCode`, `importSaveCode`) с предварительной валидацией и подтверждением в настройках.
- Бэкап повреждённого сохранения в `paws_patches_save_corrupt_backup` с тостом восстановления (`save_corrupt_recovered`).
- Усилена `migrateState()` (отсев массивов, зажим отрицательных и нефинитных чисел), добавлен `tests/migrate.test.cjs`.

### Безопасность и антифрод (№13)
- **XSS:** экранирование `openModal()` заголовков, карточек и каталога магазина через `escapeHtml()` (`tests/ui-security.test.cjs`).
- **Worker:** rate limit на `POST /create-invoice` (`10 req / 60s` на хэш `userId` → `429`), проверка `Origin` на `POST /analytics` при заданном `ALLOWED_ORIGIN` (→ `403`).
- **CSP:** добавлен `<meta http-equiv="Content-Security-Policy">` в `index.html`.
- Проверены debug-гейты (`?debug=1` / `debug: false`) и чистота логов от секретов.

### Оптимизация монетизации H1–H5 (№15)
- **H1:** `starter_pack` (25★) усилен с `25K + 5 🐾` до **`25K + 20 🐾`** (синхронно в `worker.js`, `core.js`, `i18n.js`).
- **H2 & H5:** ненавязчивая подсветка `#dot-shop` при 1-м престиже (`post_prestige`), первом квесте (`quest`) и открытии зоны (`zone`); сбрасывается после открытия магазина с событием `shop_open`.
- **H3:** `no_ads` (75★) поднят на 2-ю позицию в магазине; при кулдауне/лимите рекламы и `!s.noAds` появляется компактный чип `no_ads_hint`.
- **H4:** бейдж экономии `−33% · Выгодно` (`shop_best_value`) на карточке `paws_50`.
