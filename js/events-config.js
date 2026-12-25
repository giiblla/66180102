(function () {
  const root = typeof window !== "undefined" ? window : globalThis;
  root.GAME_EVENTS = [
    {
      id: "newyear_2027",
      startDate: "2026-12-25",
      endDate: "2027-01-10",
      enabled: true,
      icon: "🎄",
      theme: {
        chipBg: "linear-gradient(135deg, #14532d, #166534)",
        chipBorder: "#fbbf24",
        chipText: "#fef9c3"
      },
      bonus: {
        incomeMult: 1.25,
        speedMult: 1
      },
      title: {
        ru: "Новогодний праздник",
        en: "New Year Festival",
        tr: "Yılbaşı Şenliği"
      },
      desc: {
        ru: "Зимняя кондитерская на 16 дней, +25% к доходу, 3 мини-цели за +3 🐾 и постоянная локация «Зимняя теплица»!",
        en: "16-day Winter Bakery, +25% income bonus, 3 mini-goals for +3 🐾, and the permanent Winter Greenhouse!",
        tr: "16 günlük Kış Pastanesi, +%25 gelir bonusu, +3 🐾 veren 3 mini hedef ve kalıcı Kış Serası!"
      },
      permanentUnlock: {
        id: "winter_greenhouse",
        image: "assets/event/gingerbread_house.png",
        icon: "🏡",
        title: {
          ru: "Зимняя теплица",
          en: "Winter Greenhouse",
          tr: "Kış Serası"
        }
      },
      winterBakery: {
        bgImage: "assets/newyear_map_bg.jpg",
        sledImage: "assets/event/sled.png",
        hubPos: { x: 180, y: 262 },
        startSnowflakes: 40,
        rawResources: ["A", "B", "C"],
        // Every node routes its output TO the central Winter Plaza (hub),
        // and hubRoutes dispatches resources FROM the plaza to consumers.
        hubRoutes: {
          A: ["AC", "AB", "ABC"],
          B: ["AB", "ABC", "ACB"],
          C: ["AC", "ABC"],
          AC: ["ACB"],
          AB: ["ABCAB"],
          ABC: ["ABCAB"],
          ACB: ["ACBABCAB"],
          ABCAB: ["ACBABCAB"]
        },
        defaultWeights: {
          A: { AC: 33, AB: 33, ABC: 34 },
          B: { AB: 34, ABC: 33, ACB: 33 },
          C: { AC: 50, ABC: 50 },
          AC: { ACB: 100 },
          AB: { ABCAB: 100 },
          ABC: { ABCAB: 100 },
          ACB: { ACBABCAB: 100 },
          ABCAB: { ACBABCAB: 100 }
        },
        topPresetWeights: {
          A: { AC: 45, AB: 15, ABC: 40 },
          B: { AB: 15, ABC: 35, ACB: 50 },
          C: { AC: 55, ABC: 45 },
          AC: { ACB: 100 },
          AB: { ABCAB: 100 },
          ABC: { ABCAB: 100 },
          ACB: { ACBABCAB: 100 },
          ABCAB: { ACBABCAB: 100 }
        },
        nodes: [
          {
            id: "A",
            floor: 1,
            icon: "🍫",
            image: "assets/event/cocoa.png",
            code: "cocoa",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 45,
            baseRate: 1.0,
            cycleSec: 12,
            bufCap: 60,
            snowflakeReward: 1,
            recipe: {},
            x: 56,
            y: 382,
            title: { ru: "Какао", en: "Cocoa", tr: "Kakao" }
          },
          {
            id: "B",
            floor: 1,
            icon: "🫚",
            image: "assets/event/spice.png",
            code: "spice",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 45,
            baseRate: 1.0,
            cycleSec: 12,
            bufCap: 60,
            snowflakeReward: 1,
            recipe: {},
            x: 180,
            y: 392,
            title: { ru: "Пряности", en: "Spice", tr: "Baharat" }
          },
          {
            id: "C",
            floor: 1,
            icon: "🌿",
            image: "assets/event/mint.png",
            code: "mint",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 45,
            baseRate: 1.0,
            cycleSec: 12,
            bufCap: 60,
            snowflakeReward: 1,
            recipe: {},
            x: 304,
            y: 382,
            title: { ru: "Мята", en: "Mint", tr: "Nane" }
          },
          {
            id: "AC",
            floor: 2,
            icon: "🍬",
            image: "assets/event/mint_choc.png",
            code: "mint_choc",
            unlockedByDefault: false,
            unlockCost: 180,
            upgradeBaseCost: 140,
            baseRate: 1.0,
            cycleSec: 45,
            bufCap: 30,
            snowflakeReward: 4,
            recipe: { A: 2, C: 2 },
            x: 60,
            y: 204,
            title: { ru: "Мятный шоколад", en: "Mint Chocolate", tr: "Naneli Çikolata" }
          },
          {
            id: "AB",
            floor: 2,
            icon: "🍪",
            image: "assets/event/ginger_dough.png",
            code: "ginger_dough",
            unlockedByDefault: false,
            unlockCost: 220,
            upgradeBaseCost: 160,
            baseRate: 1.0,
            cycleSec: 45,
            bufCap: 30,
            snowflakeReward: 4,
            recipe: { A: 2, B: 2 },
            x: 180,
            y: 186,
            title: { ru: "Пряничное тесто", en: "Gingerbread Dough", tr: "Kurabiye Hamuru" }
          },
          {
            id: "ABC",
            floor: 2,
            icon: "☕",
            image: "assets/event/winter_cocoa.png",
            code: "winter_cocoa",
            unlockedByDefault: false,
            unlockCost: 320,
            upgradeBaseCost: 220,
            baseRate: 1.0,
            cycleSec: 60,
            bufCap: 30,
            snowflakeReward: 6,
            recipe: { A: 2, B: 2, C: 2 },
            x: 300,
            y: 204,
            title: { ru: "Зимний какао", en: "Winter Cocoa", tr: "Kış Kakaosu" }
          },
          {
            id: "ACB",
            floor: 3,
            icon: "🎄",
            image: "assets/event/gingerbread.png",
            code: "gingerbread",
            unlockedByDefault: false,
            unlockCost: 900,
            upgradeBaseCost: 480,
            baseRate: 1.0,
            cycleSec: 150,
            bufCap: 20,
            snowflakeReward: 16,
            recipe: { AC: 2, B: 3 },
            x: 92,
            y: 112,
            title: { ru: "Имбирный пряник", en: "Gingerbread", tr: "Zencefilli Kurabiye" }
          },
          {
            id: "ABCAB",
            floor: 3,
            icon: "🎁",
            image: "assets/event/sweet_box.png",
            code: "sweet_box",
            unlockedByDefault: false,
            unlockCost: 1100,
            upgradeBaseCost: 560,
            baseRate: 1.0,
            cycleSec: 180,
            bufCap: 20,
            snowflakeReward: 20,
            recipe: { ABC: 2, AB: 2 },
            x: 268,
            y: 112,
            title: { ru: "Сладкий бокс", en: "Sweet Box", tr: "Tatlı Kutu" }
          },
          {
            id: "ACBABCAB",
            floor: 4,
            icon: "🏠",
            image: "assets/event/gingerbread_house.png",
            code: "gingerbread_house",
            unlockedByDefault: false,
            unlockCost: 2800,
            upgradeBaseCost: 1200,
            baseRate: 1.0,
            cycleSec: 360,
            bufCap: 15,
            snowflakeReward: 80,
            recipe: { ACB: 3, ABCAB: 3 },
            isFinale: true,
            x: 180,
            y: 44,
            title: {
              ru: "Новогодний пряничный домик",
              en: "New Year Gingerbread House",
              tr: "Yılbaşı Zencefilli Ev"
            }
          }
        ]
      },
      rewards: [
        {
          id: "taps",
          kind: "taps",
          target: 50,
          rewardCoins: 400,
          boostIncomeSec: 0,
          label: {
            ru: "Сделать 50 тапов",
            en: "Make 50 taps",
            tr: "50 dokunuş yap"
          }
        },
        {
          id: "orders",
          kind: "orders",
          target: 5,
          rewardCoins: 800,
          boostIncomeSec: 300,
          label: {
            ru: "Выполнить 5 заказов",
            en: "Complete 5 orders",
            tr: "5 sipariş tamamla"
          }
        },
        {
          id: "coins",
          kind: "coins",
          target: 3000,
          rewardCoins: 1500,
          boostIncomeSec: 600,
          label: {
            ru: "Заработать 3 000 монет",
            en: "Earn 3,000 coins",
            tr: "3.000 altın kazan"
          }
        }
      ],
      allCompleteBonus: {
        paws: 3,
        boostIncomeSec: 900
      }
    }
  ];
})();
