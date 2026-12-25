# Сезонные ивенты (`js/events-config.js`)

Новый ивент добавляется за 2 минуты — **без правок логики, CSS и без `fetch`/CORS**:

1. Откройте `js/events-config.js` и добавьте объект в массив `GAME_EVENTS`:
   - `id`, `startDate`, `endDate` (`"YYYY-MM-DD"`), `enabled` (`true`/`false`), `icon`, `theme`.
   - `bonus`: `{ incomeMult: 1.25, speedMult: 1 }`.
   - `title` / `desc`: `{ ru, en, tr }`.
   - `rewards`: 3 мини-цели (`taps`, `orders`, `coins`) и `allCompleteBonus: { paws, boostIncomeSec }`.
   - Опционально: `permanentUnlock` и граф `winterBakery` (9 узлов, `hubRoutes`, `defaultWeights`, `topPresetWeights`, `bgImage: "assets/newyear_map_bg.jpg"`).
2. Проверьте локально через **`?event=newyear_2027`** (работает вне дат события и не ломает сейвы).
3. Чтобы заменить фон карты «Зимняя кондитерская», просто положите картинку в `assets/newyear_map_bg.jpg` — без правки кода.
4. Прогоните тесты: `node tests/events.test.cjs`.
