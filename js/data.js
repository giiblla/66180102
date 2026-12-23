window.GameModules.register("data", () => {
  const ZONES = [
    // Farm (Tier 1 — steady start, slower cycles)
    { id: "wheat",  region: "farm",   tier: 1, icon: "🌾", color: "#fde68a", unlockCost: 0,       basePrice: 6,     baseTime: 3.0,  baseUpg: 20,     growth: 1.18, req: {} },
    { id: "milk",   region: "farm",   tier: 1, icon: "🥛", color: "#e0f2fe", unlockCost: 150,     basePrice: 15,    baseTime: 3.8,  baseUpg: 75,     growth: 1.18, req: {} },
    { id: "fish",   region: "farm",   tier: 1, icon: "🐟", color: "#bae6fd", unlockCost: 650,     basePrice: 32,    baseTime: 4.5,  baseUpg: 220,    growth: 1.18, req: {} },
    { id: "rice",   region: "farm",   tier: 1, icon: "🍚", color: "#fef9c3", unlockCost: 1800,    basePrice: 58,    baseTime: 5.0,  baseUpg: 520,    growth: 1.18, req: {} },
    { id: "nori",   region: "farm",   tier: 1, icon: "🌿", color: "#bbf7d0", unlockCost: 4200,    basePrice: 90,    baseTime: 5.5,  baseUpg: 1100,   growth: 1.18, req: {} },
    // Farm (Tier 2 — simple crafting, meaningful progression walls)
    { id: "cheese", region: "farm",   tier: 2, icon: "🧀", color: "#fde047", unlockCost: 1400,    basePrice: 115,   baseTime: 6.0,  baseUpg: 650,    growth: 1.20, req: { milk: 2 } },
    { id: "bun",    region: "farm",   tier: 2, icon: "🥐", color: "#fed7aa", unlockCost: 3800,    basePrice: 155,   baseTime: 6.5,  baseUpg: 1400,   growth: 1.20, req: { wheat: 2, milk: 1 } },
    { id: "sushi",  region: "farm",   tier: 2, icon: "🍣", color: "#fecaca", unlockCost: 11000,   basePrice: 520,   baseTime: 7.2,  baseUpg: 3200,   growth: 1.20, req: { fish: 1, rice: 1, nori: 1 } },
    // Farm (Tier 3 — complex crafting, mid-game)
    { id: "pizza",  region: "farm",   tier: 3, icon: "🍕", color: "#fdba74", unlockCost: 28000,   basePrice: 780,   baseTime: 8.2,  baseUpg: 7500,   growth: 1.22, req: { wheat: 2, cheese: 1, fish: 1 } },
    { id: "ramen",  region: "farm",   tier: 3, icon: "🍜", color: "#fca5a5", unlockCost: 75000,   basePrice: 1850,  baseTime: 9.0,  baseUpg: 18000,  growth: 1.22, req: { sushi: 1, wheat: 2 } },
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
    { id: "drip",  nameRu: "Капельный полив", nameEn: "Drip Irrigation",  descRu: "+25% доход Тира 1",      descEn: "+25% Tier 1 income",  cost: 450,    mult: 2.8, max: 5, gate: 0 },
    { id: "paws",  nameRu: "Мягкие лапки",    nameEn: "Soft Paws",        descRu: "+10% скорость всех зон", descEn: "+10% global speed",   cost: 900,    mult: 3.0, max: 5, gate: 200 },
    { id: "ovens", nameRu: "Печи на дровах",  nameEn: "Wood-Fired Ovens", descRu: "+30% цена Тира 2–3",     descEn: "+30% Tier 2-3 price", cost: 3500,   mult: 3.1, max: 5, gate: 1000 },
    { id: "logis", nameRu: "Логистика",       nameEn: "Logistics",        descRu: "+20% цена заказов",      descEn: "+20% order payout",   cost: 7500,   mult: 3.0, max: 5, gate: 2000 },
    { id: "gold",  nameRu: "Реклама кафе",    nameEn: "Cafe Ads",         descRu: "+15% весь доход",        descEn: "+15% global income",  cost: 22000,  mult: 3.2, max: 6, gate: 5000 },
    { id: "sleep", nameRu: "Сон на печке",    nameEn: "Cozy Sleep",       descRu: "+2ч офлайн-лимита",      descEn: "+2h offline cap",     cost: 40000,  mult: 3.5, max: 4, gate: 8000 }
  ];

  const TALENTS = [
    { id: "paw_income",   nameRu: "Золотая прибыль",   nameEn: "Golden Profit",  descRu: "+40% доход за ур.",        descEn: "+40% income/lv",   cost: 1, max: 10 },
    { id: "paw_speed",    nameRu: "Шустрые усы",       nameEn: "Swift Whiskers", descRu: "+12% скорость за ур.",     descEn: "+12% speed/lv",    cost: 1, max: 8 },
    { id: "paw_start",    nameRu: "Стартовый капитал", nameEn: "Seed Money",     descRu: "+500 монет после сброса",  descEn: "+500 coins on reset", cost: 2, max: 5 },
    { id: "paw_offline",  nameRu: "Долгий сон",        nameEn: "Deep Nap",       descRu: "+2ч офлайн, +10% эфик.",   descEn: "+2h off, +10% eff",cost: 2, max: 6 },
    { id: "paw_orders",   nameRu: "VIP-клиенты",       nameEn: "VIP Clients",    descRu: "+25% к награде заказов",   descEn: "+25% order pay",   cost: 2, max: 5 },
    { id: "paw_discount", nameRu: "Оптовая скидка",    nameEn: "Bulk Discount",  descRu: "-6% цена улучшений",       descEn: "-6% upgrade cost", cost: 3, max: 5 },
    { id: "paw_auto",     nameRu: "Авто-менеджер",     nameEn: "Auto-Manager",   descRu: "Авто-апгрейд пшеницы/молока/рыбы", descEn: "Auto-upgrade T1", cost: 3, max: 1 }
  ];

  const HELPERS = [
    { id: "milo",   nameRu: "Рыжик",   nameEn: "Milo",   rarity: "common",    emoji: "🐱", bonusType: "income", val: 0.25 },
    { id: "luna",   nameRu: "Луна",    nameEn: "Luna",   rarity: "common",    emoji: "🐈‍⬛", bonusType: "speed",  val: 0.15 },
    { id: "mochi",  nameRu: "Моти",    nameEn: "Mochi",  rarity: "common",    emoji: "🥟", bonusType: "double", val: 0.12 },
    { id: "chef",   nameRu: "Бри",     nameEn: "Brie",   rarity: "rare",      emoji: "👨‍🍳", bonusType: "income", val: 0.55 },
    { id: "yuzu",   nameRu: "Юдзу",    nameEn: "Yuzu",   rarity: "rare",      emoji: "🍊", bonusType: "speed",  val: 0.28 },
    { id: "kuro",   nameRu: "Куро",    nameEn: "Kuro",   rarity: "rare",      emoji: "🦊", bonusType: "double", val: 0.25 },
    { id: "sakura", nameRu: "Сакура",  nameEn: "Sakura", rarity: "legendary", emoji: "🌸", bonusType: "income", val: 1.2 },
    { id: "king",   nameRu: "Монарх",  nameEn: "Monarch",rarity: "legendary", emoji: "👑", bonusType: "speed",  val: 0.45 },
    { id: "pearl",  nameRu: "Жемчуг",  nameEn: "Pearl",  rarity: "legendary", emoji: "💎", bonusType: "double", val: 0.4 }
  ];

  const DECOR = [
    { id: "fountain", nameRu: "Фонтан",    nameEn: "Fountain",     emoji: "⛲", cost: 1200,   bonus: 0.08 },
    { id: "sakura",   nameRu: "Арка сакуры", nameEn: "Sakura Arch", emoji: "🌸", cost: 4500,   bonus: 0.10 },
    { id: "lanterns", nameRu: "Гирлянды",  nameEn: "Lanterns",     emoji: "🏮", cost: 14000,  bonus: 0.12 },
    { id: "windmill", nameRu: "Мельница",  nameEn: "Windmill",     emoji: "🌬️", cost: 42000,  bonus: 0.15 },
    { id: "lighthouse",nameRu: "Маяк",     nameEn: "Lighthouse",   emoji: "🗼", cost: 120000, bonus: 0.18 },
    { id: "statue",   nameRu: "Золотой кот", nameEn: "Gold Cat",   emoji: "Stat", cost: 350000, bonus: 0.25 }
  ];
  DECOR[5].emoji = "🐈";

  const LAB_OPTIONS = [
    { id: "l30",  sec: 1800,  nameRu: "30 мин • +10% доход",  nameEn: "30m • +10% income", reward: 0.10, type: "income" },
    { id: "l120", sec: 7200,  nameRu: "2 ч • +15% скорость",  nameEn: "2h • +15% speed",   reward: 0.15, type: "speed" },
    { id: "l360", sec: 21600, nameRu: "6 ч • +30% доход",     nameEn: "6h • +30% income",  reward: 0.30, type: "income" },
    { id: "l720", sec: 43200, nameRu: "12 ч • +2 Золот. лапки", nameEn: "12h • +2 Golden Paws", reward: 2, type: "paws" }
  ];

  const ACH_FAMILIES = [
    { id: "earn",   stat: "totalEarned",   nameRu: "Капитал",     nameEn: "Earnings",  tiers: [1000, 25000, 250000], rewards: [250, 2500, 15000] },
    { id: "taps",   stat: "taps",          nameRu: "Поглаживания",nameEn: "Cat Taps",  tiers: [25, 150, 600],        rewards: [150, 1200, 6000] },
    { id: "craft",  stat: "totalCrafted",  nameRu: "Производство",nameEn: "Crafted",   tiers: [40, 250, 1000],       rewards: [200, 1800, 9000] },
    { id: "orders", stat: "ordersDone",    nameRu: "Заказы",      nameEn: "Orders",    tiers: [5, 25, 80],           rewards: [300, 2200, 12000] },
    { id: "zones",  stat: "zonesUnlocked", nameRu: "Владения",    nameEn: "Zones",     tiers: [4, 10, 17],           rewards: [400, 3000, 25000] }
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
