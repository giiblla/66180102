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
        ru: "Зимняя кондитерская, +25% к доходу и 3 мини-цели с наградой +3 🐾 и веткой «Зимняя теплица»!",
        en: "Winter Bakery, +25% income bonus, 3 mini-goals for +3 🐾, and the permanent Winter Greenhouse!",
        tr: "Kış Pastanesi, +%25 gelir bonusu, +3 🐾 veren 3 mini hedef ve kalıcı Kış Serası!"
      },
      permanentUnlock: {
        id: "winter_greenhouse",
        icon: "🏡",
        title: {
          ru: "Зимняя теплица",
          en: "Winter Greenhouse",
          tr: "Kış Serası"
        }
      },
      winterBakery: {
        bgImage: "assets/newyear_map_bg.jpg",
        startSnowflakes: 35,
        rawResources: ["A", "B", "C"],
        hubRoutes: {
          A: ["AC", "AB", "ABC"],
          B: ["AB", "ABC", "ACB"],
          C: ["AC", "ABC"]
        },
        defaultWeights: {
          A: { AC: 33, AB: 33, ABC: 34 },
          B: { AB: 34, ABC: 33, ACB: 33 },
          C: { AC: 50, ABC: 50 }
        },
        topPresetWeights: {
          A: { AC: 45, AB: 15, ABC: 40 },
          B: { AB: 15, ABC: 35, ACB: 50 },
          C: { AC: 55, ABC: 45 }
        },
        nodes: [
          {
            id: "A",
            floor: 1,
            icon: "🍫",
            code: "cocoa",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 12,
            baseRate: 1.0,
            cycleSec: 2.0,
            bufCap: 40,
            snowflakeReward: 1,
            recipe: {},
            x: 55,
            y: 382,
            title: { ru: "Какао", en: "Cocoa", tr: "Kakao" }
          },
          {
            id: "B",
            floor: 1,
            icon: "🫚",
            code: "spice",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 12,
            baseRate: 1.0,
            cycleSec: 2.0,
            bufCap: 40,
            snowflakeReward: 1,
            recipe: {},
            x: 180,
            y: 382,
            title: { ru: "Пряности", en: "Spice", tr: "Baharat" }
          },
          {
            id: "C",
            floor: 1,
            icon: "🌿",
            code: "mint",
            unlockedByDefault: true,
            unlockCost: 0,
            upgradeBaseCost: 12,
            baseRate: 1.0,
            cycleSec: 2.0,
            bufCap: 40,
            snowflakeReward: 1,
            recipe: {},
            x: 305,
            y: 382,
            title: { ru: "Мята", en: "Mint", tr: "Nane" }
          },
          {
            id: "AC",
            floor: 2,
            icon: "🍬",
            code: "mint_choco",
            unlockedByDefault: false,
            unlockCost: 10,
            upgradeBaseCost: 18,
            baseRate: 0.7,
            cycleSec: 3.0,
            bufCap: 25,
            snowflakeReward: 3,
            recipe: { A: 1, C: 1 },
            x: 62,
            y: 215,
            title: { ru: "Мятный шоколад", en: "Mint Chocolate", tr: "Naneli Çikolata" }
          },
          {
            id: "AB",
            floor: 2,
            icon: "🍪",
            code: "ginger_dough",
            unlockedByDefault: false,
            unlockCost: 10,
            upgradeBaseCost: 18,
            baseRate: 0.7,
            cycleSec: 3.0,
            bufCap: 25,
            snowflakeReward: 3,
            recipe: { A: 1, B: 1 },
            x: 180,
            y: 215,
            title: { ru: "Пряничное тесто", en: "Gingerbread Dough", tr: "Kurabiye Hamuru" }
          },
          {
            id: "ABC",
            floor: 2,
            icon: "☕",
            code: "winter_cocoa",
            unlockedByDefault: false,
            unlockCost: 18,
            upgradeBaseCost: 24,
            baseRate: 0.6,
            cycleSec: 3.5,
            bufCap: 25,
            snowflakeReward: 4,
            recipe: { A: 1, B: 1, C: 1 },
            x: 298,
            y: 215,
            title: { ru: "Зимний какао", en: "Winter Cocoa", tr: "Kış Kakaosu" }
          },
          {
            id: "ACB",
            floor: 3,
            icon: "🎄",
            code: "gingerbread",
            unlockedByDefault: false,
            unlockCost: 30,
            upgradeBaseCost: 35,
            baseRate: 0.5,
            cycleSec: 4.0,
            bufCap: 20,
            snowflakeReward: 8,
            recipe: { AC: 1, B: 1 },
            x: 105,
            y: 122,
            title: { ru: "Имбирный пряник", en: "Gingerbread", tr: "Zencefilli Kurabiye" }
          },
          {
            id: "ABCAB",
            floor: 3,
            icon: "🎁",
            code: "sweet_box",
            unlockedByDefault: false,
            unlockCost: 35,
            upgradeBaseCost: 40,
            baseRate: 0.5,
            cycleSec: 4.0,
            bufCap: 20,
            snowflakeReward: 9,
            recipe: { ABC: 1, AB: 1 },
            x: 255,
            y: 122,
            title: { ru: "Сладкий бокс", en: "Sweet Box", tr: "Tatlı Kutu" }
          },
          {
            id: "ACBABCAB",
            floor: 4,
            icon: "🏠",
            code: "gingerbread_house",
            unlockedByDefault: false,
            unlockCost: 50,
            upgradeBaseCost: 60,
            baseRate: 0.4,
            cycleSec: 5.0,
            bufCap: 15,
            snowflakeReward: 25,
            recipe: { ACB: 1, ABCAB: 1 },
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
