window.GameModules.register("data", () => {
  const ZONES = [
    { id: "wheat",  region: "farm",   tier: 1, icon: "🌾", color: "#fde68a", unlockCost: 0,       basePrice: 6,     baseTime: 3.0,  baseUpg: 20,     growth: 1.18, req: {} },
    { id: "milk",   region: "farm",   tier: 1, icon: "🥛", color: "#e0f2fe", unlockCost: 150,     basePrice: 15,    baseTime: 3.8,  baseUpg: 75,     growth: 1.18, req: {} },
    { id: "fish",   region: "farm",   tier: 1, icon: "🐟", color: "#bae6fd", unlockCost: 650,     basePrice: 32,    baseTime: 4.5,  baseUpg: 220,    growth: 1.18, req: {} },
    { id: "cheese", region: "farm",   tier: 2, icon: "🧀", color: "#fde047", unlockCost: 1400,    basePrice: 115,   baseTime: 6.0,  baseUpg: 650,    growth: 1.20, req: { milk: 2 } },
    { id: "rice",   region: "farm",   tier: 1, icon: "🍚", color: "#fef9c3", unlockCost: 1800,    basePrice: 58,    baseTime: 5.0,  baseUpg: 520,    growth: 1.18, req: {} },
    { id: "bun",    region: "farm",   tier: 2, icon: "🥐", color: "#fed7aa", unlockCost: 3800,    basePrice: 155,   baseTime: 6.5,  baseUpg: 1400,   growth: 1.20, req: { wheat: 2, milk: 1 } },
    { id: "nori",   region: "farm",   tier: 1, icon: "🌿", color: "#bbf7d0", unlockCost: 4200,    basePrice: 90,    baseTime: 5.5,  baseUpg: 1100,   growth: 1.18, req: {} },
    { id: "tomato", region: "farm", tier: 1, icon: "🍅", color: "#fca5a5", unlockCost: 5200, basePrice: 105, baseTime: 5.8, baseUpg: 1400, growth: 1.19, req: {} },
    { id: "flour", region: "farm", tier: 1, icon: "🌾", color: "#fde68a", unlockCost: 7600, basePrice: 130, baseTime: 6.1, baseUpg: 1900, growth: 1.19, req: { wheat: 1 } },
    { id: "sugar", region: "farm", tier: 1, icon: "🍯", color: "#fcd34d", unlockCost: 10500, basePrice: 165, baseTime: 6.3, baseUpg: 2500, growth: 1.19, req: {} },
    { id: "egg", region: "farm", tier: 1, icon: "🥚", color: "#fff7d6", unlockCost: 14500, basePrice: 190, baseTime: 6.6, baseUpg: 3200, growth: 1.19, req: {} },
    { id: "herb", region: "farm", tier: 1, icon: "🌱", color: "#bbf7d0", unlockCost: 8700, basePrice: 120, baseTime: 6.4, baseUpg: 3600, growth: 1.19, req: {} },
    { id: "sauce", region: "farm", tier: 2, icon: "🍅", color: "#ef4444", unlockCost: 20000, basePrice: 310, baseTime: 7.1, baseUpg: 4600, growth: 1.20, req: { tomato: 1, herb: 1 } },
    { id: "dough", region: "farm", tier: 2, icon: "🥣", color: "#fed7aa", unlockCost: 25000, basePrice: 355, baseTime: 7.5, baseUpg: 6500, growth: 1.20, req: { flour: 1, egg: 1, milk: 1 } },
    { id: "sushi",  region: "farm",   tier: 2, icon: "🍣", color: "#fecaca", unlockCost: 11000,   basePrice: 520,   baseTime: 7.2,  baseUpg: 3200,   growth: 1.20, req: { fish: 1, rice: 1, nori: 1 } },
    { id: "pizza",  region: "farm",   tier: 3, icon: "🍕", color: "#fdba74", unlockCost: 28000,   basePrice: 780,   baseTime: 8.2,  baseUpg: 7500,   growth: 1.22, req: { dough: 1, cheese: 1, sauce: 1 } },
    { id: "veggie", region: "farm", tier: 2, icon: "🥕", color: "#fdba74", unlockCost: 42000, basePrice: 510, baseTime: 7.8, baseUpg: 8500, growth: 1.20, req: { tomato: 1, herb: 1, wheat: 1 } },
    { id: "pasta", region: "farm", tier: 2, icon: "🍝", color: "#fbbf24", unlockCost: 60000, basePrice: 720, baseTime: 8.2, baseUpg: 12000, growth: 1.21, req: { flour: 1, egg: 1 } },
    { id: "ramen",  region: "farm",   tier: 3, icon: "🍜", color: "#fca5a5", unlockCost: 75000,   basePrice: 1850,  baseTime: 9.0,  baseUpg: 18000,  growth: 1.22, req: { pasta: 1, veggie: 1, nori: 1 } },
    { id: "pie", region: "farm", tier: 3, icon: "🥧", color: "#fdba74", unlockCost: 95000, basePrice: 1150, baseTime: 8.8, baseUpg: 19000, growth: 1.21, req: { dough: 1, sugar: 1, egg: 1 } },
    { id: "cake",   region: "farm",   tier: 3, icon: "🎂", color: "#fbcfe8", unlockCost: 190000,  basePrice: 2600,  baseTime: 10.0, baseUpg: 42000,  growth: 1.22, req: { bun: 1, milk: 2, cheese: 1 } },
    // Banquet Island (Tier 4 — true late-game goals)
    { id: "matcha", region: "island", tier: 4, icon: "🍵", color: "#86efac", unlockCost: 450000,  basePrice: 4200,  baseTime: 7.5,  baseUpg: 95000,  growth: 1.23, req: {} },
    { id: "cocoa",  region: "island", tier: 4, icon: "🍫", color: "#d6b89c", unlockCost: 1100000, basePrice: 7600,  baseTime: 8.2,  baseUpg: 210000, growth: 1.23, req: {} },
    { id: "berry",  region: "island", tier: 4, icon: "🍓", color: "#fda4af", unlockCost: 2500000, basePrice: 12500, baseTime: 8.8,  baseUpg: 450000, growth: 1.23, req: {} },
    { id: "gelato", region: "island", tier: 4, icon: "🍨", color: "#a5f3fc", unlockCost: 6000000, basePrice: 36000, baseTime: 9.8,  baseUpg: 980000, growth: 1.24, req: { milk: 2, berry: 1 } },
    { id: "bento",  region: "island", tier: 4, icon: "🍱", color: "#fde68a", unlockCost: 14000000,basePrice: 56000, baseTime: 10.8, baseUpg: 2200000,growth: 1.24, req: { sushi: 1, matcha: 1 } },
    { id: "banquet",region: "island", tier: 4, icon: "👑", color: "#fef08a", unlockCost: 35000000,basePrice: 150000,baseTime: 12.0, baseUpg: 5000000,growth: 1.25, req: { cake: 1, cocoa: 1, gelato: 1 } }
  ];

  const MILESTONES = [10, 25, 50, 100, 150, 200];

  const TECHS = [
    { id: "drip",  nameRu: "Капельный полив", nameEn: "Drip Irrigation",  nameTr: "Damla Sulama",     descRu: "Ускоряет производства Тира 1",      descEn: "Speeds up Tier 1 production",  descTr: "Kademe 1 üretimini hızlandırır",  cost: 450,    mult: 2.8, max: 5, gate: 0 },
    { id: "paws",  nameRu: "Мягкие лапки",    nameEn: "Soft Paws",        nameTr: "Yumuşak Patiler",  descRu: "+10% скорость всех зон", descEn: "+10% global speed",   descTr: "+%10 genel hız",   cost: 900,    mult: 3.0, max: 5, gate: 200 },
    { id: "ovens", nameRu: "Печи на дровах",  nameEn: "Wood-Fired Ovens", nameTr: "Odun Fırınları",   descRu: "+30% цена Тира 2–3",     descEn: "+30% Tier 2-3 price", descTr: "+%30 Kademe 2-3 fiyat", cost: 3500,   mult: 3.1, max: 5, gate: 1000 },
    { id: "logis", nameRu: "Логистика",       nameEn: "Logistics",        nameTr: "Lojistik",         descRu: "+20% цена заказов",      descEn: "+20% order payout",   descTr: "+%20 sipariş ödülü",   cost: 7500,   mult: 3.0, max: 5, gate: 2000 },
    { id: "gold",  nameRu: "Реклама кафе",    nameEn: "Cafe Ads",         nameTr: "Kafe Reklamları",  descRu: "+15% весь доход",        descEn: "+15% global income",  descTr: "+%15 genel gelir",  cost: 22000,  mult: 3.2, max: 6, gate: 5000 },
    { id: "sleep", nameRu: "Сон на печке",    nameEn: "Cozy Sleep",       nameTr: "Rahat Uyku",       descRu: "+2ч офлайн-лимита",      descEn: "+2h offline cap",     descTr: "+2sa çevrimdışı limit",     cost: 40000,  mult: 3.5, max: 4, gate: 8000 }
  ];

  const TALENTS = [
    { id: "paw_income",   nameRu: "Золотая прибыль",   nameEn: "Golden Profit",  nameTr: "Altın Kazanç",     descRu: "+40% доход за ур.",        descEn: "+40% income/lv",      descTr: "+%40 gelir/sv",   cost: 1, max: 10 },
    { id: "paw_speed",    nameRu: "Шустрые усы",       nameEn: "Swift Whiskers", nameTr: "Çevik Bıyıklar",   descRu: "+12% скорость за ур.",     descEn: "+12% speed/lv",       descTr: "+%12 hız/sv",    cost: 1, max: 8 },
    { id: "paw_start",    nameRu: "Стартовый капитал", nameEn: "Seed Money",     nameTr: "Başlangıç Altını", descRu: "+500 монет после сброса",  descEn: "+500 coins on reset", descTr: "Sıfırlamada +500 altın", cost: 2, max: 5 },
    { id: "paw_offline",  nameRu: "Долгий сон",        nameEn: "Deep Nap",       nameTr: "Derin Uyku",       descRu: "+2ч офлайн, +10% эфф.",   descEn: "+2h off, +10% eff",   descTr: "+2sa çevrimdışı, +%10 verim",cost: 2, max: 6 },
    { id: "paw_orders",   nameRu: "VIP-клиенты",       nameEn: "VIP Clients",    nameTr: "VIP Müşteriler",   descRu: "+25% к награде заказов",   descEn: "+25% order pay",      descTr: "+%25 sipariş ödülü",   cost: 2, max: 5 },
    { id: "paw_discount", nameRu: "Оптовая скидка",    nameEn: "Bulk Discount",  nameTr: "Toptan İndirim",   descRu: "-6% цена улучшений",       descEn: "-6% upgrade cost",    descTr: "-%6 geliştirme maliyeti", cost: 3, max: 5 },
    { id: "paw_auto",     nameRu: "Авто-менеджер",     nameEn: "Auto-Manager",   nameTr: "Oto-Yönetici",     descRu: "Авто-апгрейд пшеницы/молока/рыбы", descEn: "Auto-upgrade wheat/milk/fish", descTr: "Buğday/süt/balık oto-geliştir", cost: 3, max: 1 }
  ];

  const HELPERS = [
    { id: "milo",   nameRu: "Рыжик",   nameEn: "Milo",   nameTr: "Tarçın",   rarity: "common",    emoji: "🐱", bonusType: "income", val: 0.25 },
    { id: "luna",   nameRu: "Луна",    nameEn: "Luna",   nameTr: "Luna",     rarity: "common",    emoji: "🐈‍⬛", bonusType: "speed",  val: 0.15 },
    { id: "mochi",  nameRu: "Моти",    nameEn: "Mochi",  nameTr: "Moçi",     rarity: "common",    emoji: "🥟", bonusType: "double", val: 0.12 },
    { id: "chef",   nameRu: "Бри",     nameEn: "Brie",   nameTr: "Brie",     rarity: "rare",      emoji: "👨‍🍳", bonusType: "income", val: 0.55 },
    { id: "yuzu",   nameRu: "Юдзу",    nameEn: "Yuzu",   nameTr: "Yuzu",     rarity: "rare",      emoji: "🍊", bonusType: "speed",  val: 0.28 },
    { id: "kuro",   nameRu: "Куро",    nameEn: "Kuro",   nameTr: "Kuro",     rarity: "rare",      emoji: "🦊", bonusType: "double", val: 0.25 },
    { id: "sakura", nameRu: "Сакура",  nameEn: "Sakura", nameTr: "Sakura",   rarity: "legendary", emoji: "🌸", bonusType: "income", val: 1.2 },
    { id: "king",   nameRu: "Монарх",  nameEn: "Monarch",nameTr: "Hükümdar", rarity: "legendary", emoji: "👑", bonusType: "speed",  val: 0.45 },
    { id: "pearl",  nameRu: "Жемчуг",  nameEn: "Pearl",  nameTr: "İnci",     rarity: "legendary", emoji: "💎", bonusType: "double", val: 0.4 }
  ];

  const DECOR = [
    { id: "fountain", nameRu: "Фонтан",    nameEn: "Fountain",     nameTr: "Çeşme",          emoji: "⛲", cost: 1200,   bonus: 0.08 },
    { id: "sakura",   nameRu: "Арка сакуры", nameEn: "Sakura Arch",  nameTr: "Sakura Kemeri",  emoji: "🌸", cost: 4500,   bonus: 0.10 },
    { id: "lanterns", nameRu: "Гирлянды",  nameEn: "Lanterns",     nameTr: "Fenerler",       emoji: "🏮", cost: 14000,  bonus: 0.12 },
    { id: "windmill", nameRu: "Мельница",  nameEn: "Windmill",     nameTr: "Yel Değirmeni",  emoji: "🌬️", cost: 42000,  bonus: 0.15 },
    { id: "lighthouse",nameRu: "Маяк",     nameEn: "Lighthouse",   nameTr: "Deniz Feneri",   emoji: "🗼", cost: 120000, bonus: 0.18 },
    { id: "statue",   nameRu: "Золотой кот", nameEn: "Gold Cat",     nameTr: "Altın Kedi",     emoji: "Stat", cost: 350000, bonus: 0.25 }
  ];
  DECOR[5].emoji = "🐈";

  const LAB_OPTIONS = [
    { id: "l30",  sec: 1800,  cost: 500,   nameRu: "30 мин • +10% доход",  nameEn: "30m • +10% income",     nameTr: "30dk • +%10 gelir", reward: 0.10, type: "income" },
    { id: "l120", sec: 7200,  cost: 1500,  nameRu: "2 ч • +15% скорость",  nameEn: "2h • +15% speed",       nameTr: "2sa • +%15 hız",   reward: 0.15, type: "speed" },
    { id: "l360", sec: 21600, cost: 5000,  nameRu: "6 ч • +30% доход",     nameEn: "6h • +30% income",      nameTr: "6sa • +%30 gelir",  reward: 0.30, type: "income" },
    { id: "l720", sec: 43200, cost: 15000, nameRu: "12 ч • +2 Золот. лапки", nameEn: "12h • +2 Golden Paws",  nameTr: "12sa • +2 Altın Pati", reward: 2, type: "paws" }
  ];

  const ACH_FAMILIES = [
    { id: "earn",   stat: "totalEarned",   nameRu: "Капитал",     nameEn: "Earnings",  nameTr: "Kazanç",  tiers: [1000, 25000, 250000], rewards: [250, 2500, 15000] },
    { id: "taps",   stat: "taps",          nameRu: "Поглаживания",nameEn: "Cat Taps",  nameTr: "Dokunuşlar",  tiers: [25, 150, 600],        rewards: [150, 1200, 6000] },
    { id: "craft",  stat: "totalCrafted",  nameRu: "Производство",nameEn: "Crafted",   nameTr: "Üretim",   tiers: [40, 250, 1000],       rewards: [200, 1800, 9000] },
    { id: "orders", stat: "ordersDone",    nameRu: "Заказы",      nameEn: "Orders",    nameTr: "Siparişler",    tiers: [5, 25, 80],           rewards: [300, 2200, 12000] },
    { id: "zones",  stat: "zonesUnlocked", nameRu: "Владения",    nameEn: "Zones",     nameTr: "Bölgeler",     tiers: [4, 10, 17],           rewards: [400, 3000, 25000] }
  ];

  const LOGIN_REWARDS = [
    { day: 1, coins: 250, paws: 0, boost: 0 },
    { day: 2, coins: 600, paws: 0, boost: 0 },
    { day: 3, coins: 0, paws: 0, boost: 120 },
    { day: 4, coins: 1500, paws: 0, boost: 0 },
    { day: 5, coins: 3500, paws: 0, boost: 0 },
    { day: 6, coins: 0, paws: 0, boost: 300 },
    { day: 7, coins: 5000, paws: 2, boost: 0 }
  ];

  function getZone(id) {
    return ZONES.find(z => z.id === id);
  }

  return { ZONES, MILESTONES, TECHS, TALENTS, HELPERS, DECOR, LAB_OPTIONS, ACH_FAMILIES, LOGIN_REWARDS, getZone };
});
