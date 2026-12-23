window.GameModules.register("i18n", () => {
  const LANG_KEY = "paws_patches_lang";
  const RU_LANGS = new Set(["ru", "be", "kk", "uk"]);

  const dict = {
    ru: {
      app_title: "Лапки и Грядки",
      app_sub: "Уютная ферма котиков",
      island_sub: "Десертный архипелаг и банкеты",
      nav_map: "Карта",
      nav_upgrades: "Улучш.",
      nav_market: "Рынок",
      nav_orders: "Заказы",
      nav_tech: "Техно",
      nav_fair: "Ярмарка",
      region_farm: "🌾 Ферма",
      region_island: "🏝️ Остров",
      back: "← Карта",
      auto_sell: "Автопродажа",
      stock: "Склад",
      lvl: "Ур.",
      unlock: "Открыть",
      buy_lvl: "Улучшить",
      waiting: "Ждёт сырьё",
      need_ing: "Не хватает сырья:",
      tap_boost: "Тапни по сцене: +20% к циклу!",
      onboard_1: "1/3 Тапни на Пшеничное поле и ускорь котика!",
      onboard_2: "2/3 Улучши Пшеничное поле во вкладке «Улучш.»",
      onboard_3: "3/3 Открывай новые зоны и мастерские!",
      done: "Понятно",
      sell_all: "Продать всё",
      sell_1: "Продать 1",
      reserve: "Резерв 3×",
      complete: "Сдать",
      refresh_ad: "Обновить (Реклама)",
      vip_order: "VIP ЗАКАЗ",
      claim: "Забрать",
      claimed: "Получено",
      fair_title: "Королевская ярмарка",
      fair_desc: "Сбрось ферму за Золотые лапки (постоянный множитель и таланты).",
      fair_btn: "Сбросить за",
      fair_need: "Нужно 150 000 дохода за забег",
      fair_confirm: "Точно сбросить зоны и монеты? Сохранятся: Золотые лапки, таланты, коллекция, декор и достижения.",
      cancel: "Отмена",
      yes_reset: "Да, на ярмарку!",
      auto_mgr: "Авто-менеджер сырья",
      on: "ВКЛ",
      off: "ВЫКЛ",
      calendar_title: "Календарь наград (7 дней)",
      day_label: "День",
      double_ad: "×2 за рекламу",
      lab_title: "Лаборатория исследований",
      lab_slot: "Слот",
      lab_start: "Запустить",
      lab_speedup: "-30 мин (Реклама)",
      lab_ready: "Готово!",
      col_title: "Коллекция",
      tab_helpers: "Котики",
      tab_decor: "Декор",
      tab_recipes: "Рецепты",
      tab_ach: "Цели",
      recruit_coin: "Нанять",
      recruit_ad: "Бесплатно (Реклама)",
      helper_target: "Куда назначить котика:",
      assign: "Назначить",
      assigned: "На посту",
      global_income: "весь доход",
      per_unit: "/ шт",
      per_min: "м",
      out_label: "Выпуск",
      use_label: "Расход",
      stats_btn: "Статистика производства и дохода",
      stats_title: "Статистика экономики",
      income_sec: "Доход / сек",
      income_min: "Доход / мин",
      shop_btn: "Магазин лапок",
      shop_title: "Магазин лапок (Stars)",
      shop_coming_soon: "Оплата Stars скоро будет подключена",
      shop_demo_note: "Тестовый режим (?debug=1): покупки начисляются бесплатно",
      shop_cancelled: "Покупка отменена",
      shop_unavailable: "Покупки сейчас недоступны",
      ads_removed: "Реклама отключена!",
      ad_unavailable: "Реклама сейчас недоступна",
      need_coins_short: "Нужно 1.5K",
      lb_title: "Рейтинг игроков",
      lb_top_cats: "Котики-рекордсмены фермы!",
      lb_paws: "Золотые лапки",
      lb_earned: "Всего дохода",
      lb_refresh: "Обновить",
      lb_guest: "Офлайн-таблица (локальный режим)",
      settings_title: "Настройки",
      lang: "Язык",
      sound: "Звук",
      save_now: "Сохранить сейчас",
      saved_ok: "Сохранено!",
      open_logs: "Открыть логи модулей",
      reset_save: "Сбросить всё сохранение",
      ad_watch: "Смотреть рекламу",
      offline_title: "С возвращением!",
      offline_earned: "За время отсутствия ферма заработала:",
      svg_raw_wait: "⏳ Сырьё!",
      ev_fish: "🐟 Золотая рыбка! Нажми!",
      ev_airship: "🎈 Дирижабль с бонусом! Нажми!",
      ev_patron: "🐱 Кот-меценат! Нажми!",
      ev_toast_income: "🎈 ×2 доход (60с)!",
      ev_toast_speed: "🐱 ×2 скорость (60с)!",
      coin_title: "Монеты",
      paw_title: "Золотые лапки",
      boot_log_title: "Логи модулей (Boot Log)",
      copy_btn: "Копировать",
      helper_rarity: { common: "обычный", rare: "редкий", legendary: "легендарный" },
      helper_bonus: { income: "доход", speed: "скорость", double: "двойной выход" },
      products: {
        paws_10: { title: "10 Золотых лапок", desc: "На постоянные таланты Ярмарки" },
        starter_pack: { title: "Стартовый набор", desc: "25K монет + 5 Золотых лапок" },
        paws_50: { title: "50 Золотых лапок", desc: "Большой запас на все таланты" },
        no_ads: { title: "Отключение рекламы", desc: "Награды без ожидания роликов" }
      },
      zones: {
        wheat: "Пшеничное поле",
        milk: "Молочная ферма",
        fish: "Рыбный причал",
        rice: "Рисовая терраса",
        nori: "Ферма нори",
        cheese: "Сыроварня",
        bun: "Пекарня",
        sushi: "Суши-бар",
        pizza: "Пиццерия",
        ramen: "Раменная",
        cake: "Кондитерская",
        matcha: "Плантация матча",
        cocoa: "Какао-сад",
        berry: "Ягодная оранжерея",
        gelato: "Джелатерия",
        bento: "Бенто-станция",
        banquet: "Банкетный стол"
      },
      events: {
        angler: "День рыбака: рыба ×2",
        bakery: "Ярмарка выпечки: булки и торты ×1.6",
        tea: "Фестиваль чая: остров ×1.5",
        rush: "Золотая лихорадка: весь доход ×1.5"
      }
    },
    en: {
      app_title: "Paws & Patches",
      app_sub: "Cozy cat farm village",
      island_sub: "Dessert archipelago & banquets",
      nav_map: "Map",
      nav_upgrades: "Upgrade",
      nav_market: "Market",
      nav_orders: "Orders",
      nav_tech: "Tech",
      nav_fair: "Fair",
      region_farm: "🌾 Farm",
      region_island: "🏝️ Island",
      back: "← Map",
      auto_sell: "Auto-sell",
      stock: "Stock",
      lvl: "Lv.",
      unlock: "Unlock",
      buy_lvl: "Upgrade",
      waiting: "Waiting",
      need_ing: "Missing ingredients:",
      tap_boost: "Tap scene: +20% cycle!",
      onboard_1: "1/3 Open the Wheat Field and tap the cat!",
      onboard_2: "2/3 Upgrade Wheat Field in the Upgrade tab",
      onboard_3: "3/3 Unlock new zones and workshops!",
      done: "Got it",
      sell_all: "Sell all",
      sell_1: "Sell 1",
      reserve: "Reserve 3×",
      complete: "Deliver",
      refresh_ad: "Refresh (Ad)",
      vip_order: "VIP ORDER",
      claim: "Claim",
      claimed: "Claimed",
      fair_title: "Royal Fair",
      fair_desc: "Reset your farm for Golden Paws (permanent income & talents).",
      fair_btn: "Reset for",
      fair_need: "Need 150,000 run earnings",
      fair_confirm: "Reset zones and coins? You keep: Golden Paws, talents, collection, decor and achievements.",
      cancel: "Cancel",
      yes_reset: "Yes, reset!",
      auto_mgr: "Tier 1 Auto-Manager",
      on: "ON",
      off: "OFF",
      calendar_title: "7-Day Login Rewards",
      day_label: "Day",
      double_ad: "×2 via Ad",
      lab_title: "Research Lab",
      lab_slot: "Slot",
      lab_start: "Start",
      lab_speedup: "-30 min (Ad)",
      lab_ready: "Ready!",
      col_title: "Collection",
      tab_helpers: "Helpers",
      tab_decor: "Decor",
      tab_recipes: "Recipes",
      tab_ach: "Goals",
      recruit_coin: "Recruit",
      recruit_ad: "Free (Ad)",
      helper_target: "Assign the cat to:",
      assign: "Assign",
      assigned: "Active",
      global_income: "global income",
      per_unit: "/ pc",
      per_min: "m",
      out_label: "Out",
      use_label: "Use",
      stats_btn: "Production & Income Stats",
      stats_title: "Economy Stats",
      income_sec: "Income / sec",
      income_min: "Income / min",
      shop_btn: "Paw Shop",
      shop_title: "Paw Shop (Stars)",
      shop_coming_soon: "Telegram Stars payment is coming soon",
      shop_demo_note: "Debug mode (?debug=1): purchases granted free",
      shop_cancelled: "Purchase cancelled",
      shop_unavailable: "Purchases are currently unavailable",
      ads_removed: "Ads removed!",
      ad_unavailable: "Ad is currently unavailable",
      need_coins_short: "Need 1.5K",
      lb_title: "Leaderboard",
      lb_top_cats: "Top farming cats!",
      lb_paws: "Golden Paws",
      lb_earned: "Total Earned",
      lb_refresh: "Refresh",
      lb_guest: "Offline board (local mode)",
      settings_title: "Settings",
      lang: "Language",
      sound: "Sound",
      save_now: "Save now",
      saved_ok: "Saved!",
      open_logs: "Open module logs",
      reset_save: "Wipe save",
      ad_watch: "Watch ad",
      offline_title: "Welcome back!",
      offline_earned: "While you were away, your farm earned:",
      svg_raw_wait: "⏳ Raw!",
      ev_fish: "🐟 Golden Fish! Tap!",
      ev_airship: "🎈 Bonus Airship! Tap!",
      ev_patron: "🐱 Patron Cat! Tap!",
      ev_toast_income: "🎈 ×2 income (60s)!",
      ev_toast_speed: "🐱 ×2 speed (60s)!",
      coin_title: "Coins",
      paw_title: "Golden Paws",
      boot_log_title: "Module Logs (Boot Log)",
      copy_btn: "Copy",
      helper_rarity: { common: "common", rare: "rare", legendary: "legendary" },
      helper_bonus: { income: "income", speed: "speed", double: "double drop" },
      products: {
        paws_10: { title: "10 Golden Paws", desc: "For permanent Fair talents" },
        starter_pack: { title: "Starter Pack", desc: "25K coins + 5 Golden Paws" },
        paws_50: { title: "50 Golden Paws", desc: "Best value for all talents" },
        no_ads: { title: "Remove Ads", desc: "Instant rewards with no video ads" }
      },
      zones: {
        wheat: "Wheat Field",
        milk: "Dairy Farm",
        fish: "Fishing Pier",
        rice: "Rice Terrace",
        nori: "Nori Farm",
        cheese: "Cheese Cellar",
        bun: "Bakery",
        sushi: "Sushi Bar",
        pizza: "Pizzeria",
        ramen: "Ramen Shop",
        cake: "Patisserie",
        matcha: "Matcha Plantation",
        cocoa: "Cocoa Garden",
        berry: "Berry Greenhouse",
        gelato: "Gelateria",
        bento: "Bento Station",
        banquet: "Banquet Table"
      },
      events: {
        angler: "Angler's Day: fish ×2",
        bakery: "Bakery Fair: buns & cakes ×1.6",
        tea: "Tea Festival: island ×1.5",
        rush: "Golden Rush: all income ×1.5"
      }
    }
  };

  function resolveLang(code) {
    if (!code || typeof code !== "string") return null;
    const short = code.toLowerCase().slice(0, 2);
    if (RU_LANGS.has(short)) return "ru";
    if (dict[short]) return short;
    return "en";
  }

  let currentLang = resolveLang(navigator.language || "en") || "en";

  function initLang(platformLang) {
    let saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (_) {}
    if (saved && dict[saved]) {
      currentLang = saved;
    } else {
      const fromPlatform = resolveLang(platformLang);
      currentLang = fromPlatform || resolveLang(navigator.language || "en") || "en";
    }
    try { document.documentElement.lang = currentLang; } catch (_) {}
    return currentLang;
  }

  function setLang(l) {
    currentLang = dict[l] ? l : "en";
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (_) {}
    try { document.documentElement.lang = currentLang; } catch (_) {}
  }

  function getLang() {
    return currentLang;
  }

  function t(key) {
    const parts = key.split(".");
    let cur = dict[currentLang];
    for (const p of parts) {
      if (cur && Object.prototype.hasOwnProperty.call(cur, p)) cur = cur[p];
      else return key;
    }
    return cur;
  }

  return { dict, initLang, setLang, getLang, t };
});
