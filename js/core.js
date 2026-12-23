window.GameModules.register("core", (GM) => {
  const data = GM.get("data");
  const sdk = GM.get("sdk");
  const i18n = GM.get("i18n");

  const SAVE_KEY = "paws_patches_save_v8";
  let state = null;
  let pausedReasons = new Set();
  let lastTickTime = Date.now();
  let activeEvent = null;
  let audioCtx = null;
  const lastSoundAt = {};
  let listeners = [];

  function defaultState() {
    const zones = {};
    const stock = {};
    const autoSell = {};
    const crafted = {};
    for (const z of data.ZONES) {
      zones[z.id] = { unlocked: z.id === "wheat", level: z.id === "wheat" ? 1 : 0, progress: 0, isWorking: false };
      stock[z.id] = 0;
      autoSell[z.id] = z.tier === 1;
      crafted[z.id] = 0;
    }
    return {
      version: 8,
      updatedAt: Date.now(),
      coins: 25,
      totalEarned: 25,
      runEarned: 25,
      goldenPaws: 0,
      totalGoldenPaws: 0,
      prestigeCount: 0,
      autoManagerEnabled: false,
      activeMapRegion: "farm",
      zones,
      stock,
      autoSell,
      craftedCounts: crafted,
      tech: {},
      talents: {},
      orders: [],
      vipOrder: null,
      activeBoosts: { incomeUntil: 0, speedUntil: 0 },
      loginStreak: 0,
      lastLoginDate: "",
      labSlots: [null, null, null],
      labIncomeBonus: 0,
      labSpeedBonus: 0,
      ownedHelpers: {},
      assignedHelpers: {},
      ownedDecor: {},
      achievementTiers: {},
      lastFreeRecruitDate: "",
      soundOn: true,
      noAds: false,
      onboardStep: 1,
      stats: { taps: 0, totalCrafted: 0, ordersDone: 0 },
      mapEventCooldown: 55
    };
  }

  function migrateState(raw) {
    const s = defaultState();
    if (!raw || typeof raw !== "object") return s;
    const copyNums = ["coins", "totalEarned", "runEarned", "goldenPaws", "totalGoldenPaws", "prestigeCount", "loginStreak", "labIncomeBonus", "labSpeedBonus", "onboardStep", "updatedAt"];
    for (const k of copyNums) {
      if (Number.isFinite(raw[k])) s[k] = raw[k];
    }
    if (typeof raw.lastLoginDate === "string") s.lastLoginDate = raw.lastLoginDate;
    if (typeof raw.lastFreeRecruitDate === "string") s.lastFreeRecruitDate = raw.lastFreeRecruitDate;
    if (typeof raw.soundOn === "boolean") s.soundOn = raw.soundOn;
    if (typeof raw.noAds === "boolean") s.noAds = raw.noAds;
    if (typeof raw.autoManagerEnabled === "boolean") s.autoManagerEnabled = raw.autoManagerEnabled;
    if (raw.activeMapRegion === "island") s.activeMapRegion = "island";

    for (const z of data.ZONES) {
      if (raw.zones && raw.zones[z.id]) {
        const rz = raw.zones[z.id];
        s.zones[z.id] = {
          unlocked: !!rz.unlocked,
          level: Math.max(0, Math.floor(rz.level || 0)),
          progress: Number.isFinite(rz.progress) ? Math.min(0.999, Math.max(0, rz.progress)) : 0,
          isWorking: !!rz.isWorking
        };
      }
      if (raw.stock && Number.isFinite(raw.stock[z.id])) s.stock[z.id] = Math.max(0, Math.floor(raw.stock[z.id]));
      if (raw.autoSell && typeof raw.autoSell[z.id] === "boolean") s.autoSell[z.id] = raw.autoSell[z.id];
      if (raw.craftedCounts && Number.isFinite(raw.craftedCounts[z.id])) s.craftedCounts[z.id] = Math.max(0, Math.floor(raw.craftedCounts[z.id]));
    }
    if (raw.tech && typeof raw.tech === "object") s.tech = { ...raw.tech };
    if (raw.talents && typeof raw.talents === "object") s.talents = { ...raw.talents };
    if (raw.ownedHelpers && typeof raw.ownedHelpers === "object") {
      const validHelpers = new Set(data.HELPERS.map(h => h.id));
      for (const [id, count] of Object.entries(raw.ownedHelpers)) {
        if (validHelpers.has(id) && Number.isFinite(count) && count > 0) s.ownedHelpers[id] = Math.floor(count);
      }
    }
    if (raw.assignedHelpers && typeof raw.assignedHelpers === "object") {
      // One cat can work in only one unlocked zone. Drop stale/invalid bindings.
      const usedHelpers = new Set();
      for (const z of data.ZONES) {
        const hid = raw.assignedHelpers[z.id];
        if (typeof hid !== "string" || !s.ownedHelpers[hid] || usedHelpers.has(hid)) continue;
        if (!s.zones[z.id] || !s.zones[z.id].unlocked) continue;
        s.assignedHelpers[z.id] = hid;
        usedHelpers.add(hid);
      }
    }
    if (raw.ownedDecor && typeof raw.ownedDecor === "object") s.ownedDecor = { ...raw.ownedDecor };
    if (raw.achievementTiers && typeof raw.achievementTiers === "object") s.achievementTiers = { ...raw.achievementTiers };
    if (raw.activeBoosts && typeof raw.activeBoosts === "object") {
      s.activeBoosts.incomeUntil = Number.isFinite(raw.activeBoosts.incomeUntil) ? raw.activeBoosts.incomeUntil : 0;
      s.activeBoosts.speedUntil = Number.isFinite(raw.activeBoosts.speedUntil) ? raw.activeBoosts.speedUntil : 0;
    }
    if (Array.isArray(raw.labSlots)) s.labSlots = raw.labSlots.slice(0, 3);
    if (raw.stats && typeof raw.stats === "object") s.stats = { ...s.stats, ...raw.stats };
    if (Array.isArray(raw.orders)) s.orders = raw.orders;
    if (raw.vipOrder) s.vipOrder = raw.vipOrder;

    // Ensure wheat is always unlocked
    if (!s.zones.wheat.unlocked) {
      s.zones.wheat.unlocked = true;
      s.zones.wheat.level = Math.max(1, s.zones.wheat.level || 1);
    }
    return s;
  }

  function loadLocal() {
    try {
      const txt = localStorage.getItem(SAVE_KEY);
      if (txt) return migrateState(JSON.parse(txt));
    } catch (e) {
      GM.log("WARN", "localStorage load failed", e);
    }
    return defaultState();
  }

  function saveGame(forceCloud = false) {
    if (!state) return;
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {
      GM.log("WARN", "localStorage save failed", e);
    }
    if (sdk) sdk.saveCloud(state, forceCloud);
  }


  function grantPurchase(productId) {
    if (productId === "paws_10") {
      state.goldenPaws += 10;
      state.totalGoldenPaws += 10;
      playSfx("milestone");
      saveGame(true);
      notify("toast", "+10 🐾");
      return true;
    }
    if (productId === "paws_50") {
      state.goldenPaws += 50;
      state.totalGoldenPaws += 50;
      playSfx("milestone");
      saveGame(true);
      notify("toast", "+50 🐾");
      return true;
    }
    if (productId === "starter_pack") {
      addCoins(25000);
      state.goldenPaws += 5;
      state.totalGoldenPaws += 5;
      playSfx("milestone");
      saveGame(true);
      notify("toast", "+25K 💰 +5 🐾");
      return true;
    }
    if (productId === "no_ads") {
      state.noAds = true;
      playSfx("milestone");
      saveGame(true);
      notify("toast", i18n.getLang() === "ru" ? "Реклама отключена!" : "Ads removed!");
      return true;
    }
    return false;
  }

  function applyRemoteSave(remote) {
    state = migrateState(remote);
    saveGame(false);
    notify("rebuild");
  }

  function playSfx(type) {
    if (!state || !state.soundOn || pausedReasons.size > 0) return;
    const now = Date.now();
    if (now - (lastSoundAt[type] || 0) < 95) return;
    lastSoundAt[type] = now;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      const t = audioCtx.currentTime;
      const freq = type === "tap" ? 520 : type === "buy" ? 660 : type === "milestone" ? 880 : 440;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, t + 0.08);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.start(t);
      osc.stop(t + 0.13);
    } catch (_) {}
  }

  function setPaused(val, reason) {
    if (val) pausedReasons.add(reason);
    else pausedReasons.delete(reason);
    if (audioCtx) {
      if (pausedReasons.size > 0) audioCtx.suspend().catch(() => {});
      else audioCtx.resume().catch(() => {});
    }
  }

  function getRotatingEvent() {
    const d = new Date();
    const day = d.getUTCDay();
    if (day === 0 || day === 6) return { id: "rush", incomeAll: 1.5 };
    const idx = d.getUTCDate() % 3;
    if (idx === 0) return { id: "angler", zone: "fish", mult: 2.0 };
    if (idx === 1) return { id: "bakery", zones: ["bun", "cake"], mult: 1.6 };
    return { id: "tea", region: "island", mult: 1.5 };
  }

  function getMilestoneInfo(level) {
    let stars = 0;
    let next = null;
    for (const m of data.MILESTONES) {
      if (level >= m) stars++;
      else { next = m; break; }
    }
    return { stars, next, maxed: next === null, mult: Math.pow(1.35, stars) };
  }

  function getDecorBonus() {
    let sum = 0;
    for (const d of data.DECOR) {
      if (state.ownedDecor[d.id]) sum += d.bonus;
    }
    return sum;
  }

  function getHelperBonus(zoneId) {
    const hid = state.assignedHelpers[zoneId];
    if (!hid) return { income: 1, speed: 1, double: 0 };
    const h = data.HELPERS.find(x => x.id === hid);
    const lv = state.ownedHelpers[hid] || 0;
    if (!h || lv <= 0) return { income: 1, speed: 1, double: 0 };
    const scale = 1 + (lv - 1) * 0.25;
    if (h.bonusType === "income") return { income: 1 + h.val * scale, speed: 1, double: 0 };
    if (h.bonusType === "speed") return { income: 1, speed: 1 + h.val * scale, double: 0 };
    return { income: 1, speed: 1, double: Math.min(0.8, h.val * scale) };
  }

  function getZoneUnitPrice(z) {
    const zs = state.zones[z.id];
    const lvl = Math.max(1, zs.level);
    const ms = getMilestoneInfo(lvl);
    const helper = getHelperBonus(z.id);
    const ev = getRotatingEvent();
    let evMult = ev.incomeAll || 1;
    if (ev.zone === z.id) evMult *= ev.mult;
    if (ev.zones && ev.zones.includes(z.id)) evMult *= ev.mult;
    if (ev.region === z.region) evMult *= ev.mult;

    const techGlobal = 1 + (state.tech.gold || 0) * 0.15;
    const techTier = z.tier === 1 ? 1 + (state.tech.drip || 0) * 0.25 : (z.tier <= 3 ? 1 + (state.tech.ovens || 0) * 0.30 : 1);
    const pawMult = 1 + state.goldenPaws * 0.10 + (state.talents.paw_income || 0) * 0.40;
    const boostMult = Date.now() < state.activeBoosts.incomeUntil ? 2 : 1;
    const decorMult = 1 + getDecorBonus();
    const labMult = 1 + (state.labIncomeBonus || 0);

    return Math.round(z.basePrice * (1 + (lvl - 1) * 0.28) * ms.mult * techGlobal * techTier * pawMult * boostMult * decorMult * labMult * helper.income * evMult);
  }

  function getZoneCycleTime(z) {
    const zs = state.zones[z.id];
    const helper = getHelperBonus(z.id);
    const speedTech = 1 + (state.tech.paws || 0) * 0.10;
    const speedPaw = 1 + (state.talents.paw_speed || 0) * 0.12;
    const boostSpd = Date.now() < state.activeBoosts.speedUntil ? 2 : 1;
    const msSpeed = 1 + getMilestoneInfo(zs.level).stars * 0.10;
    const labSpd = 1 + (state.labSpeedBonus || 0);
    return Math.max(0.45, z.baseTime / (speedTech * speedPaw * boostSpd * msSpeed * labSpd * helper.speed));
  }

  function calcUpgradeCost(z, count) {
    const zs = state.zones[z.id];
    const disc = 1 - (state.talents.paw_discount || 0) * 0.06;
    let total = 0;
    let bought = 0;
    const maxIter = count === "MAX" ? 500 : count;
    let lvl = zs.level;
    for (let i = 0; i < maxIter; i++) {
      const c = Math.max(1, Math.round(z.baseUpg * Math.pow(z.growth, lvl) * disc));
      if (count === "MAX" && total + c > state.coins) break;
      total += c;
      lvl++;
      bought++;
    }
    return { cost: total, count: bought };
  }

  function hasReq(req) {
    for (const [k, v] of Object.entries(req || {})) {
      if ((state.stock[k] || 0) < v) return false;
    }
    return true;
  }

  function consumeReq(req) {
    for (const [k, v] of Object.entries(req || {})) {
      state.stock[k] = Math.max(0, (state.stock[k] || 0) - v);
    }
  }


  function getEconomyStats() {
    const prodPerMin = {};
    const consPerMin = {};
    const netPerMin = {};
    let totalIncomePerSec = 0;

    for (const z of data.ZONES) {
      prodPerMin[z.id] = 0;
      consPerMin[z.id] = 0;
      netPerMin[z.id] = 0;
    }

    for (const z of data.ZONES) {
      const zs = state.zones[z.id];
      if (!zs || !zs.unlocked) continue;
      const cycle = getZoneCycleTime(z);
      const ratePerMin = 60 / cycle;
      const helper = getHelperBonus(z.id);
      const avgOut = 1 + (helper.double || 0);
      prodPerMin[z.id] += ratePerMin * avgOut;

      for (const [reqId, qty] of Object.entries(z.req || {})) {
        consPerMin[reqId] += ratePerMin * qty;
      }
    }

    for (const z of data.ZONES) {
      const zs = state.zones[z.id];
      if (!zs || !zs.unlocked) continue;
      netPerMin[z.id] = prodPerMin[z.id] - consPerMin[z.id];
      if (state.autoSell[z.id] && netPerMin[z.id] > 0) {
        totalIncomePerSec += (netPerMin[z.id] / 60) * getZoneUnitPrice(z);
      }
    }

    return {
      prodPerMin,
      consPerMin,
      netPerMin,
      totalIncomePerSec,
      totalIncomePerMin: totalIncomePerSec * 60
    };
  }

  function getReserveFor(itemId) {
    let need = 0;
    for (const z of data.ZONES) {
      if (state.zones[z.id].unlocked && z.req && z.req[itemId]) {
        need += z.req[itemId] * 3;
      }
    }
    return need;
  }

  function addCoins(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    state.coins += amount;
    state.totalEarned += amount;
    state.runEarned += amount;
  }

  function completeCycle(z) {
    const zs = state.zones[z.id];
    const helper = getHelperBonus(z.id);
    const amount = Math.random() < helper.double ? 2 : 1;
    zs.isWorking = false;
    state.craftedCounts[z.id] = (state.craftedCounts[z.id] || 0) + amount;
    state.stats.totalCrafted = (state.stats.totalCrafted || 0) + amount;

    if (state.autoSell[z.id]) {
      const reserve = getReserveFor(z.id);
      const cur = state.stock[z.id] || 0;
      const space = Math.max(0, reserve - cur);
      const toStock = Math.min(amount, space);
      const toSell = amount - toStock;
      if (toStock > 0) state.stock[z.id] = cur + toStock;
      if (toSell > 0) addCoins(getZoneUnitPrice(z) * toSell);
    } else {
      state.stock[z.id] = (state.stock[z.id] || 0) + amount;
    }
  }

  function tickSimulation(dt) {
    if (!state || pausedReasons.size > 0) return;

    // Auto-manager (Talent)
    if (state.talents.paw_auto && state.autoManagerEnabled) {
      for (const id of ["wheat", "milk", "fish"]) {
        const z = data.getZone(id);
        if (state.zones[id].unlocked) {
          const c = calcUpgradeCost(z, 1);
          if (state.coins >= c.cost && state.coins > 100) buyUpgrade(id, 1, true);
        }
      }
    }

    for (const z of data.ZONES) {
      const zs = state.zones[z.id];
      if (!zs.unlocked) continue;
      if (zs.progress === 0 && !zs.isWorking) {
        if (Object.keys(z.req).length > 0) {
          if (!hasReq(z.req)) continue;
          consumeReq(z.req);
        }
        zs.isWorking = true;
      }
      zs.progress += dt / getZoneCycleTime(z);
      if (zs.progress >= 1) {
        zs.progress = 0;
        completeCycle(z);
      }
    }

    // Random map event timer
    if (!activeEvent) {
      state.mapEventCooldown -= dt;
      if (state.mapEventCooldown <= 0) {
        const kinds = ["fish", "airship", "patron"];
        activeEvent = { kind: kinds[Math.floor(Math.random() * kinds.length)], ttl: 25 };
        state.mapEventCooldown = 70 + Math.random() * 40;
        notify("event");
      }
    } else {
      activeEvent.ttl -= dt;
      if (activeEvent.ttl <= 0) {
        activeEvent = null;
        notify("event");
      }
    }
  }

  function tapZone(zoneId) {
    const z = data.getZone(zoneId);
    const zs = state.zones[zoneId];
    if (!z || !zs || !zs.unlocked) return { ok: false, reason: "locked" };
    if (zs.progress === 0 && !zs.isWorking && !hasReq(z.req)) {
      return { ok: false, reason: "waiting" };
    }
    if (zs.progress === 0 && !zs.isWorking && Object.keys(z.req).length > 0) {
      consumeReq(z.req);
      zs.isWorking = true;
    }
    zs.progress += 0.20;
    state.stats.taps = (state.stats.taps || 0) + 1;
    if (state.onboardStep === 1 && zoneId === "wheat") state.onboardStep = 2;
    if (zs.progress >= 1) {
      zs.progress = 0;
      completeCycle(z);
    }
    playSfx("tap");
    return { ok: true };
  }

  function unlockZone(zoneId) {
    const z = data.getZone(zoneId);
    const zs = state.zones[zoneId];
    if (!z || zs.unlocked || state.coins < z.unlockCost) return false;
    state.coins -= z.unlockCost;
    zs.unlocked = true;
    zs.level = 1;
    playSfx("milestone");
    saveGame();
    notify("rebuild");
    return true;
  }

  function buyUpgrade(zoneId, mult = 1, silent = false) {
    const z = data.getZone(zoneId);
    const zs = state.zones[zoneId];
    if (!z || !zs.unlocked) return false;
    const prevStars = getMilestoneInfo(zs.level).stars;
    const calc = calcUpgradeCost(z, mult);
    if (calc.count <= 0 || state.coins < calc.cost) return false;
    state.coins -= calc.cost;
    zs.level += calc.count;
    if (state.onboardStep === 2) state.onboardStep = 3;
    const newStars = getMilestoneInfo(zs.level).stars;
    if (!silent) {
      playSfx(newStars > prevStars ? "milestone" : "buy");
      if (newStars > prevStars) notify("toast", `⭐ ${i18n.t("zones." + z.id)} — ${i18n.t("lvl")} ${zs.level}!`);
      saveGame();
    }
    return true;
  }

  function sellItem(zoneId, qty) {
    const z = data.getZone(zoneId);
    const cur = state.stock[zoneId] || 0;
    const sell = Math.min(cur, qty);
    if (sell <= 0) return;
    state.stock[zoneId] -= sell;
    addCoins(getZoneUnitPrice(z) * sell);
    playSfx("buy");
    saveGame();
  }

  function ensureOrders() {
    const unlocked = data.ZONES.filter(z => state.zones[z.id].unlocked);
    while (state.orders.length < 3 && unlocked.length > 0) {
      const z = unlocked[Math.floor(Math.random() * unlocked.length)];
      const qty = Math.max(1, Math.min(6, Math.ceil(Math.random() * 4)));
      const pay = Math.round(getZoneUnitPrice(z) * qty * 1.45 * (1 + (state.tech.logis || 0) * 0.2 + (state.talents.paw_orders || 0) * 0.25));
      state.orders.push({ id: "o_" + Math.random().toString(36).slice(2, 8), zoneId: z.id, qty, pay });
    }
    const now = Date.now();
    if (!state.vipOrder || !Number.isFinite(state.vipOrder.expiresAt) || state.vipOrder.expiresAt <= now) {
      const z = unlocked[unlocked.length - 1] || data.ZONES[0];
      const qty = 2;
      const pay = Math.round(getZoneUnitPrice(z) * qty * 3.5);
      state.vipOrder = { zoneId: z.id, qty, pay, paws: z.tier >= 3 ? 1 : 0, expiresAt: now + 240000 };
    }
  }

  function completeOrder(orderId, isVip = false) {
    if (isVip) {
      const v = state.vipOrder;
      if (!v || !Number.isFinite(v.expiresAt) || v.expiresAt <= Date.now()) {
        state.vipOrder = null;
        ensureOrders();
        return false;
      }
      if (!v || (state.stock[v.zoneId] || 0) < v.qty) return false;
      state.stock[v.zoneId] -= v.qty;
      addCoins(v.pay);
      if (v.paws) { state.goldenPaws += v.paws; state.totalGoldenPaws += v.paws; }
      state.stats.ordersDone = (state.stats.ordersDone || 0) + 1;
      state.vipOrder = null;
      ensureOrders();
      playSfx("milestone");
      saveGame();
      return true;
    }
    const idx = state.orders.findIndex(o => o.id === orderId);
    if (idx < 0) return false;
    const o = state.orders[idx];
    if ((state.stock[o.zoneId] || 0) < o.qty) return false;
    state.stock[o.zoneId] -= o.qty;
    addCoins(o.pay);
    state.stats.ordersDone = (state.stats.ordersDone || 0) + 1;
    state.orders.splice(idx, 1);
    ensureOrders();
    playSfx("buy");
    saveGame();
    return true;
  }

  function buyTech(id) {
    const tDef = data.TECHS.find(x => x.id === id);
    if (!tDef) return false;
    const cur = state.tech[id] || 0;
    if (cur >= tDef.max || state.totalEarned < tDef.gate) return false;
    const cost = Math.round(tDef.cost * Math.pow(tDef.mult, cur));
    if (state.coins < cost) return false;
    state.coins -= cost;
    state.tech[id] = cur + 1;
    playSfx("buy");
    saveGame();
    return true;
  }

  function getPendingPaws() {
    return state.runEarned >= 150000 ? Math.floor(Math.sqrt(state.runEarned / 150000)) : 0;
  }

  function doPrestige() {
    const gain = getPendingPaws();
    if (gain <= 0) return false;
    state.goldenPaws += gain;
    state.totalGoldenPaws += gain;
    state.prestigeCount += 1;
    state.coins = 25 + (state.talents.paw_start || 0) * 500;
    state.runEarned = state.coins;
    state.tech = {};
    state.orders = [];
    state.vipOrder = null;
    for (const z of data.ZONES) {
      state.zones[z.id] = { unlocked: z.id === "wheat", level: z.id === "wheat" ? 1 : 0, progress: 0, isWorking: false };
      state.stock[z.id] = 0;
    }
    ensureOrders();
    playSfx("milestone");
    saveGame(true);
    if (sdk) sdk.submitScores(state.totalGoldenPaws, state.totalEarned, true);
    notify("rebuild");
    return true;
  }

  function buyTalent(id) {
    const tDef = data.TALENTS.find(x => x.id === id);
    if (!tDef) return false;
    const cur = state.talents[id] || 0;
    if (cur >= tDef.max || state.goldenPaws < tDef.cost) return false;
    state.goldenPaws -= tDef.cost;
    state.talents[id] = cur + 1;
    playSfx("buy");
    saveGame(true);
    return true;
  }

  function claimMapEvent() {
    if (!activeEvent) return null;
    const kind = activeEvent.kind;
    activeEvent = null;
    let msg = "";
    if (kind === "fish") {
      const reward = Math.max(120, Math.round(state.runEarned * 0.08));
      addCoins(reward);
      msg = `🐟 +${fmt(reward)}`;
    } else if (kind === "airship") {
      state.activeBoosts.incomeUntil = Math.max(Date.now(), state.activeBoosts.incomeUntil) + 60000;
      msg = "🎈 ×2 доход (60с)!";
    } else {
      state.activeBoosts.speedUntil = Math.max(Date.now(), state.activeBoosts.speedUntil) + 60000;
      msg = "🐱 ×2 скорость (60с)!";
    }
    playSfx("milestone");
    notify("toast", msg);
    notify("event");
    saveGame();
    return msg;
  }

  function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function canClaimCalendar() {
    return state.lastLoginDate !== getTodayKey();
  }

  function claimCalendar(doubleBonus = false) {
    if (!canClaimCalendar()) return false;
    const dayIdx = state.loginStreak % 7;
    const r = data.LOGIN_REWARDS[dayIdx];
    const m = doubleBonus ? 2 : 1;
    if (r.coins) addCoins(r.coins * m);
    if (r.paws) { state.goldenPaws += r.paws * m; state.totalGoldenPaws += r.paws * m; }
    if (r.boost) state.activeBoosts.incomeUntil = Math.max(Date.now(), state.activeBoosts.incomeUntil) + r.boost * m * 1000;
    state.loginStreak = (state.loginStreak % 7) + 1;
    state.lastLoginDate = getTodayKey();
    playSfx("milestone");
    saveGame(true);
    return true;
  }

  function fmt(n) {
    if (!Number.isFinite(n)) return "0";
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return Math.floor(n).toString();
  }

  function on(fn) { listeners.push(fn); }
  function notify(type, payload) {
    for (const fn of listeners) fn(type, payload);
  }

  function boot() {
    state = loadLocal();
    ensureOrders();

    // Offline income calculation
    const now = Date.now();
    const awaySec = Math.floor((now - (state.updatedAt || now)) / 1000);
    if (awaySec > 25) {
      const capHours = 4 + (state.tech.sleep || 0) * 2 + (state.talents.paw_offline || 0) * 2;
      const eff = 0.45 + (state.talents.paw_offline || 0) * 0.1;
      const usedSec = Math.min(awaySec, capHours * 3600);
      let estPerSec = 0;
      for (const z of data.ZONES) {
        if (state.zones[z.id].unlocked && Object.keys(z.req).length === 0) {
          estPerSec += getZoneUnitPrice(z) / getZoneCycleTime(z);
        }
      }
      const gained = Math.round(estPerSec * usedSec * eff);
      if (gained > 10) {
        addCoins(gained);
        setTimeout(() => notify("offline", { gained, sec: usedSec }), 350);
      }
    }

    lastTickTime = Date.now();

    function step() {
      const t = Date.now();
      let dt = (t - lastTickTime) / 1000;
      if (dt < 0) dt = 0;
      if (dt > 10) dt = 0.5;
      lastTickTime = t;
      tickSimulation(dt);
      notify("tick");
    }

    function rafLoop() {
      step();
      requestAnimationFrame(rafLoop);
    }
    requestAnimationFrame(rafLoop);
    setInterval(() => { if (Date.now() - lastTickTime >= 220) step(); }, 250);
    setInterval(() => saveGame(false), 5000);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        setPaused(true, "hidden");
        saveGame(true);
      } else {
        lastTickTime = Date.now();
        setPaused(false, "hidden");
      }
    });
    window.addEventListener("pagehide", () => saveGame(true));
  }

  return {
    get state() { return state; },
    get activeEvent() { return activeEvent; },
    boot,
    on,
    fmt,
    saveGame,
    applyRemoteSave,
    grantPurchase,
    setPaused,
    playSfx,
    getRotatingEvent,
    getMilestoneInfo,
    getZoneUnitPrice,
    getZoneCycleTime,
    calcUpgradeCost,
    ensureOrders,
    hasReq,
    getReserveFor,
    getEconomyStats,
    tapZone,
    unlockZone,
    buyUpgrade,
    sellItem,
    completeOrder,
    buyTech,
    getPendingPaws,
    doPrestige,
    buyTalent,
    claimMapEvent,
    canClaimCalendar,
    claimCalendar,
    getTodayKey,
    wipeSave: () => {
      localStorage.removeItem(SAVE_KEY);
      state = defaultState();
      ensureOrders();
      saveGame(true);
      notify("rebuild");
    }
  };
});
