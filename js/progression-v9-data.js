/* V9 progression data. Kept separate from legacy economy until the vertical slice is enabled. */
window.GameModules.register("progressionV9Data", () => {
  const VILLAGES = [
    { id: "green_valley", order: 1, legacyRegion: "farm", mechanic: "seasons", pointIds: ["wheat", "milk", "tomato", "flour", "dough", "bun"] },
    { id: "fishing_cove", order: 2, mechanic: "lucky_catch", pointIds: ["fish", "rice", "nori", "sushi", "smokehouse", "dock"] },
    { id: "berry_garden", order: 3, mechanic: "slow_bounty", pointIds: ["berry", "sugar", "milk", "cream", "jam", "pie"] },
    { id: "gingerbread_village", order: 4, mechanic: "festival_calendar", pointIds: ["cocoa", "spice", "mint", "dough", "gingerbread", "gift_box"] },
    { id: "mountain_farm", order: 5, mechanic: "batch_quality", pointIds: ["tea", "honey", "cheese", "herb", "egg", "tea_set"] }
  ];
  const RESTAURANTS = [
    { id: "roadside_cafe", order: 1, unlockVillages: 2, pointIds: ["bakery_counter", "kitchen", "tables", "delivery"] },
    { id: "fish_market", order: 2, unlockVillages: 3, pointIds: ["sushi_bar", "smoker", "counter", "delivery"] },
    { id: "city_confectionery", order: 3, unlockVillages: 5, pointIds: ["dessert_kitchen", "display", "orders", "delivery"] }
  ];
  const CITY_DISTRICTS = [
    { id: "market_square", order: 1, reputationCost: 0, managerSlots: 2 },
    { id: "harbor", order: 2, reputationCost: 120, managerSlots: 1 },
    { id: "city_park", order: 3, reputationCost: 260, managerSlots: 1 },
    { id: "cafe_quarter", order: 4, reputationCost: 520, managerSlots: 2 },
    { id: "station", order: 5, reputationCost: 1000, managerSlots: 2 }
  ];
  const RECIPES = [
    { id: "dough_v9", restaurantId: "roadside_cafe", inputs: { wheat: 2, milk: 1 }, durationSec: 45, output: { dough: 2 } },
    { id: "buns_v9", restaurantId: "roadside_cafe", inputs: { dough: 1, sugar: 1 }, durationSec: 60, output: { bun: 2 } },
    { id: "breakfast_set", restaurantId: "roadside_cafe", inputs: { bun: 1, milk: 1 }, durationSec: 75, reputation: 3, output: { coins: 1 } },
    { id: "fish_set", restaurantId: "fish_market", inputs: { fish: 1, rice: 1, nori: 1 }, durationSec: 90, reputation: 5, output: { coins: 1 } }
  ];
  const createLocalStores = () => Object.fromEntries(VILLAGES.map(v => [v.id, { capacity: 100, items: {} }]));
  const createManagers = () => Object.fromEntries(VILLAGES.map(v => [v.id, { characterId: null, profile: "balanced", assignedAt: 0 }]));
  const createProgressionState = () => ({ version: 9, reputation: 0, cityReserve: 0, villages: Object.fromEntries(VILLAGES.map(v => [v.id, { unlocked: v.order === 1, managerUnlocked: false }])), restaurants: Object.fromEntries(RESTAURANTS.map(r => [r.id, { unlocked: false, contractsDone: 0 }])), city: { unlocked: false, districts: Object.fromEntries(CITY_DISTRICTS.map(d => [d.id, { unlocked: d.order === 1, level: 0 }])) }, localStores: createLocalStores(), managers: createManagers(), deliveryBuffer: {} });
  return { VILLAGES, RESTAURANTS, CITY_DISTRICTS, RECIPES, createLocalStores, createManagers, createProgressionState };
});
