window.GameModules.register("core", (GM) => {
  const data = GM.get("data");
  const sdk = GM.get("sdk");
  const i18n = GM.get("i18n");

  const SAVE_KEY = "paws_patches_save_v8";
  const CORRUPT_BACKUP_KEY = "paws_patches_save_corrupt_backup";
  let corruptRecovered = false;
  let state = null;
  let cloudLocked = false;
  let lastScoreSubmitAt = 0;
  let scoreSubmitTimer = null;
  let scoreSubmitInFlight = null;
  let hourlyLeaderboardTimer = null;
  const SCORE_THROTTLE_MS = 30000;
  const LEADERBOARD_HOURLY_MS = 60 * 60 * 1000;

  function maybeSubmitScore(force = false) {
    if (!sdk || !state) return Promise.resolve({ ok: false, reason: "unavailable" });
    const fn = typeof sdk.submitScore === "function" ? sdk.submitScore : (typeof sdk.submitScores === "function" ? sdk.submitScores : null);
    if (!fn) return Promise.resolve({ ok: false, reason: "unavailable" });
    const now = Date.now();
    const elapsed = now - lastScoreSubmitAt;
    if (!force && lastScoreSubmitAt > 0 && elapsed < SCORE_THROTTLE_MS) {
      if (!scoreSubmitTimer) {
        const waitMs = Math.max(0, SCORE_THROTTLE_MS - elapsed);
        scoreSubmitTimer = setTimeout(() => {
          scoreSubmitTimer = null;
          maybeSubmitScore(false);
        }, waitMs);
      }
      return Promise.resolve({ ok: false, reason: "throttled" });
    }
    if (scoreSubmitTimer) {
      if (typeof clearTimeout === "function") clearTimeout(scoreSubmitTimer);
      scoreSubmitTimer = null;
    }
    if (scoreSubmitInFlight) return scoreSubmitInFlight;
    let rawRes;
    try {
      rawRes = fn(state.totalGoldenPaws, state.totalEarned, force);
    } catch (err) {
      if (GM.isDebug && GM.log) {
        GM.log("WARN", `submitScore error: ${err && err.message ? err.message : String(err)}`);
      }
      return Promise.resolve({ ok: false, reason: "network" });
    }
    const p = Promise.resolve(rawRes)
      .then((res) => {
        if (res && res.ok === true) {
          lastScoreSubmitAt = Date.now();
        } else if (GM.isDebug && GM.log) {
          GM.log("WARN", `submitScore failed: ${(res && res.reason) || "unknown"}`);
        }
        return res || { ok: false, reason: "unknown" };
      })
      .catch((err) => {
        if (GM.isDebug && GM.log) {
          GM.log("WARN", `submitScore error: ${err && err.message ? err.message : String(err)}`);
        }
        return { ok: false, reason: "network" };
      })
      .finally(() => {
        scoreSubmitInFlight = null;
      });
    scoreSubmitInFlight = p;
    return p;
  }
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
      version: 9,
      updatedAt: Date.now(),
      maxSeenAt: Date.now(),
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
      pawCarry: 0,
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
      soundOn: true, musicOn: true,
      noAds: false,
        popupAdsOff: false,


      shopHighlight: false,
      shopHighlightSeen: false,
      shopHighlightReason: "",
      processedGrants: {},
      referrerId: "",
      referralBonusClaimed: false,
      referralInviterRewarded: false,
      referralCount: 0,
      referralEarnedPaws: 0,
      adStats: { day: "", rewardedCount: 0, lastRewardedAt: 0 },
      dailyQuests: {
        lastDayKey: "",
        baseline: { totalEarned: 0, taps: 0, ordersDone: 0 },
        targets: { coins: 500, taps: 25, orders: 2 },
        rewards: { coins: 150, taps: 120, orders: 280 },
        claimed: { coins: false, taps: false, orders: false },
        allBonusClaimed: false,
        weeklyCompletedDays: 0,
        weeklyClaimedDay: ""
      },
      bonusPasses: 0, crystals: 0, hints: 0, crystalSince: 0, mailAwards: 0,
      coat: 'ginger', coats: ['ginger'], stages: [0,0,0], pet: 'cat', pets: ['cat'], theme: 'classic', themes: ['classic'],
      unlockedBranches: {},
      eventProgress: {},
      onboardStep: 1,
      stats: { taps: 0, totalCrafted: 0, ordersDone: 0 },
      mapEventCooldown: 55
      ,reputation: 0
      ,cityReserve: 0
      ,villages: {
        valley: { unlocked: true, sourceRegion: "farm" },
        fishing: { unlocked: false, sourceRegion: "island" },
        berry: { unlocked: false },
        gingerbread: { unlocked: false },
        mountain: { unlocked: false }
      }
      ,restaurants: { roadside: { unlocked: false, contractsDone: 0 }, fish: { unlocked: false, contractsDone: 0 }, patisserie: { unlocked: false, contractsDone: 0 } }
      ,city: { unlocked: false, reputation: 0, districts: { market: { unlocked: false, level: 0 } } }
      ,managers: {}
      ,localStores: { valley: {}, fishing: {}, berry: {}, gingerbread: {}, mountain: {} }
    };
  }

  function migrateState(raw) {
    const s = defaultState();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return s;
    // V9 progression layer is additive. Existing V8 economy remains authoritative.
    const copyNums = ["coins", "totalEarned", "runEarned", "goldenPaws", "totalGoldenPaws", "prestigeCount", "loginStreak", "labIncomeBonus", "labSpeedBonus", "onboardStep", "updatedAt", "maxSeenAt"];
    for (const k of copyNums) {
      if (Number.isFinite(raw[k])) s[k] = Math.max(0, raw[k]);
    }
    if (typeof raw.lastLoginDate === "string") s.lastLoginDate = raw.lastLoginDate;
    if (typeof raw.lastFreeRecruitDate === "string") s.lastFreeRecruitDate = raw.lastFreeRecruitDate;
    if (typeof raw.soundOn === "boolean") s.soundOn = raw.soundOn;
    s.musicOn = typeof raw.musicOn === "boolean" ? raw.musicOn : s.soundOn;
    if (typeof raw.noAds === "boolean") s.noAds = raw.noAds;
    s.totalGoldenPaws=Math.max(s.totalGoldenPaws,s.goldenPaws);
    if (typeof raw.shopHighlight === "boolean") s.shopHighlight = raw.shopHighlight;
    if (typeof raw.shopHighlightSeen === "boolean") s.shopHighlightSeen = raw.shopHighlightSeen;
    if (typeof raw.shopHighlightReason === "string") s.shopHighlightReason = raw.shopHighlightReason.slice(0, 32);
    if (raw.processedGrants && typeof raw.processedGrants === "object") {
      for (const [cid, ts] of Object.entries(raw.processedGrants)) {
        if (typeof cid === "string" && cid.length > 0 && cid.length <= 256) s.processedGrants[cid] = Number.isFinite(ts) ? ts : 0;
      }
      const ids = Object.keys(s.processedGrants);
      if (ids.length > 2000) {
        ids.sort((a, b) => s.processedGrants[a] - s.processedGrants[b]);
        for (const cid of ids.slice(0, ids.length - 2000)) delete s.processedGrants[cid];
      }
    }
    if (typeof raw.autoManagerEnabled === "boolean") s.autoManagerEnabled = raw.autoManagerEnabled;
    if (Number.isFinite(raw.reputation)) s.reputation = Math.max(0, Math.floor(raw.reputation));
    if (Number.isFinite(raw.cityReserve)) s.cityReserve = Math.max(0, Math.floor(raw.cityReserve));
    if (raw.villages && typeof raw.villages === "object" && !Array.isArray(raw.villages)) {
      for (const id of Object.keys(s.villages)) {
        const v = raw.villages[id];
        if (!v || typeof v !== "object") continue;
        s.villages[id] = { ...s.villages[id], unlocked: Boolean(v.unlocked), sourceRegion: typeof v.sourceRegion === "string" ? v.sourceRegion.slice(0, 32) : s.villages[id].sourceRegion };
      }
    }
    if (raw.restaurants && typeof raw.restaurants === "object" && !Array.isArray(raw.restaurants)) {
      for (const id of Object.keys(s.restaurants)) {
        const r = raw.restaurants[id];
        if (!r || typeof r !== "object") continue;
        s.restaurants[id] = { ...s.restaurants[id], unlocked: Boolean(r.unlocked), contractsDone: Number.isFinite(r.contractsDone) ? Math.max(0, Math.floor(r.contractsDone)) : 0 };
      }
    }
    if (raw.city && typeof raw.city === "object" && !Array.isArray(raw.city)) {
      s.city.unlocked = Boolean(raw.city.unlocked);
      s.city.reputation = Number.isFinite(raw.city.reputation) ? Math.max(0, Math.floor(raw.city.reputation)) : 0;
      if (raw.city.districts && typeof raw.city.districts === "object") {
        for (const [id, d] of Object.entries(raw.city.districts).slice(0, 24)) {
          if (!/^[a-z0-9_-]{1,32}$/i.test(id) || !d || typeof d !== "object") continue;
          s.city.districts[id] = { unlocked: Boolean(d.unlocked), level: Number.isFinite(d.level) ? Math.max(0, Math.floor(d.level)) : 0 };
        }
      }
    }
    if (raw.managers && typeof raw.managers === "object" && !Array.isArray(raw.managers)) {
      for (const [id, manager] of Object.entries(raw.managers).slice(0, 16)) {
        if (/^[a-z0-9_-]{1,32}$/i.test(id) && manager && typeof manager === "object") s.managers[id] = { character: typeof manager.character === "string" ? manager.character.slice(0, 32) : id, enabled: Boolean(manager.enabled) };
      }
    }
    if (raw.localStores && typeof raw.localStores === "object" && !Array.isArray(raw.localStores)) {
      for (const id of Object.keys(s.localStores)) {
        const store = raw.localStores[id];
        if (!store || typeof store !== "object" || Array.isArray(store)) continue;
        for (const [item, amount] of Object.entries(store).slice(0, 64)) if (/^[a-z0-9_-]{1,32}$/i.test(item) && Number.isFinite(amount)) s.localStores[id][item] = Math.max(0, Math.floor(amount));
      }
    }
    if (["island", "winter_yard", "winter_greenhouse"].includes(raw.activeMapRegion)) s.activeMapRegion = raw.activeMapRegion;

    for (const z of data.ZONES) {
      if (raw.zones && raw.zones[z.id]) {
        const rz = raw.zones[z.id];
        s.zones[z.id] = {
          unlocked: !!rz.unlocked,
          level: Math.max(0, Number.isFinite(rz.level) ? Math.floor(rz.level) : 0),
          progress: Number.isFinite(rz.progress) ? Math.min(0.999, Math.max(0, rz.progress)) : 0,
          isWorking: !!rz.isWorking
        };
      }
      if (raw.stock && Number.isFinite(raw.stock[z.id])) s.stock[z.id] = Math.max(0, Math.floor(raw.stock[z.id]));
      if (raw.autoSell && typeof raw.autoSell[z.id] === "boolean") s.autoSell[z.id] = raw.autoSell[z.id];
      if (raw.craftedCounts && Number.isFinite(raw.craftedCounts[z.id])) s.craftedCounts[z.id] = Math.max(0, Math.floor(raw.craftedCounts[z.id]));
    }
    // Legacy farms already paid for the downstream kitchens.
    if (raw.zones && !raw.zones.tomato) {
      const supply = ids => ids.forEach(id => {
        if (!raw.zones[id]) Object.assign(s.zones[id], {unlocked:true,level:1});
      });
      if (s.zones.pizza.unlocked) supply(['tomato','herb','flour','egg','sauce','dough']);
      if (s.zones.ramen.unlocked) supply(['tomato','herb','flour','egg','veggie','pasta']);
    }
    if (raw.tech && typeof raw.tech === "object") {
      for (const tDef of data.TECHS) {
        const v = Number(raw.tech[tDef.id]);
        if (Number.isFinite(v) && v > 0) s.tech[tDef.id] = Math.min(tDef.max, Math.floor(v));
      }
    }
    if (raw.talents && typeof raw.talents === "object") {
      for (const tDef of data.TALENTS) {
        const v = Number(raw.talents[tDef.id]);
        if (Number.isFinite(v) && v > 0) s.talents[tDef.id] = Math.min(tDef.max, Math.floor(v));
      }
    }
    // Keep the difference for pre-rebalance saves, once per save.
    const carry = Math.min(1.5, Math.log1p(s.totalGoldenPaws) * 0.12) - passivePaws(s.totalGoldenPaws)
      + (s.talents.paw_income || 0) * 0.15;
    s.pawCarry = raw.pawCarry === undefined ? carry : Math.max(0, Math.min(carry, Number(raw.pawCarry) || 0));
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
    if (typeof raw.referrerId === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(raw.referrerId)) s.referrerId = raw.referrerId;
    s.referralBonusClaimed = Boolean(raw.referralBonusClaimed);
    s.referralInviterRewarded = Boolean(raw.referralInviterRewarded);
    s.referralCount = Number.isFinite(raw.referralCount) && raw.referralCount >= 0 ? Math.floor(raw.referralCount) : 0;
    s.referralEarnedPaws = Number.isFinite(raw.referralEarnedPaws) && raw.referralEarnedPaws >= 0 ? Math.floor(raw.referralEarnedPaws) : 0;
    if (raw.unlockedBranches && typeof raw.unlockedBranches === "object" && !Array.isArray(raw.unlockedBranches)) {
      for (const [bid, val] of Object.entries(raw.unlockedBranches).slice(0, 32)) {
        if (/^[a-z0-9_-]{1,48}$/i.test(bid) && val === true) s.unlockedBranches[bid] = true;
      }
    }
    if (raw.eventProgress && typeof raw.eventProgress === "object" && !Array.isArray(raw.eventProgress)) {
      const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
      const nf = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
      for (const [eid, ep] of Object.entries(raw.eventProgress).slice(0, 20)) {
        if (!/^[a-z0-9_-]{1,48}$/i.test(eid) || !ep || typeof ep !== "object") continue;
        const claimed = {};
        if (ep.claimed && typeof ep.claimed === "object") {
          for (const [gid, val] of Object.entries(ep.claimed)) {
            if (/^[a-z0-9_-]{1,32}$/i.test(gid)) claimed[gid] = Boolean(val);
          }
        }
        const migratedEp = {
          startDayKey: typeof ep.startDayKey === "string" ? ep.startDayKey.slice(0, 10) : "",
          lastDayKey: typeof ep.lastDayKey === "string" ? ep.lastDayKey.slice(0, 10) : "",
          baseline: {
            totalEarned: ep.baseline ? n(ep.baseline.totalEarned) : 0,
            taps: ep.baseline ? n(ep.baseline.taps) : 0,
            ordersDone: ep.baseline ? n(ep.baseline.ordersDone) : 0
          },
          claimed,
          allBonusClaimed: Boolean(ep.allBonusClaimed)
        };
        if (ep.bakery && typeof ep.bakery === "object" && !Array.isArray(ep.bakery)) {
          const rb = ep.bakery;
          const hub = {};
          if (rb.hub && typeof rb.hub === "object") {
            for (const [rk, rv] of Object.entries(rb.hub).slice(0, 12)) {
              if (/^[a-z0-9_-]{1,24}$/i.test(rk)) hub[rk] = nf(rv);
            }
          }
          const distWeights = {};
          if (rb.distWeights && typeof rb.distWeights === "object") {
            for (const [rk, targets] of Object.entries(rb.distWeights).slice(0, 12)) {
              if (!/^[a-z0-9_-]{1,24}$/i.test(rk) || !targets || typeof targets !== "object") continue;
              distWeights[rk] = {};
              for (const [tk, tv] of Object.entries(targets).slice(0, 12)) {
                if (/^[a-z0-9_-]{1,24}$/i.test(tk)) distWeights[rk][tk] = Math.min(100, n(tv));
              }
            }
          }
          const nodes = {};
          if (rb.nodes && typeof rb.nodes === "object") {
            for (const [nid, nd] of Object.entries(rb.nodes).slice(0, 32)) {
              if (!/^[a-z0-9_-]{1,32}$/i.test(nid) || !nd || typeof nd !== "object") continue;
              const inputBuf = {};
              if (nd.inputBuf && typeof nd.inputBuf === "object") {
                for (const [ik, iv] of Object.entries(nd.inputBuf).slice(0, 12)) {
                  if (/^[a-z0-9_-]{1,32}$/i.test(ik)) inputBuf[ik] = nf(iv);
                }
              }
              nodes[nid] = {
                unlocked: Boolean(nd.unlocked),
                level: Math.max(nd.unlocked ? 1 : 0, Math.min(100, n(nd.level))),
                progress: Number.isFinite(nd.progress) ? Math.min(0.999, Math.max(0, nd.progress)) : 0,
                outBuf: nf(nd.outBuf),
                totalCrafted: n(nd.totalCrafted),
                inputBuf
              };
            }
          }
          migratedEp.bakery = {
            snowflakes: n(rb.snowflakes),
            hub,
            distWeights,
            nodes,
            deliveries: Number.isInteger(rb.deliveries) ? Math.min(iceRoutes.length, Math.max(0, rb.deliveries)) : 0,
            medals: Number.isInteger(rb.medals) ? rb.medals & 0x3fffffff : 0,
            extraMedals: Number.isInteger(rb.extraMedals) ? rb.extraMedals & 0x3fffffff : 0,
            completedFinale: Boolean(rb.completedFinale)
          };
        }
        s.eventProgress[eid] = migratedEp;
      }
    }
    if (raw.adStats && typeof raw.adStats === "object") {
      s.adStats = {
        day: typeof raw.adStats.day === "string" ? raw.adStats.day.slice(0, 10) : "",
        rewardedCount: Number.isFinite(raw.adStats.rewardedCount) && raw.adStats.rewardedCount >= 0 ? Math.floor(raw.adStats.rewardedCount) : 0,
        lastRewardedAt: Number.isFinite(raw.adStats.lastRewardedAt) && raw.adStats.lastRewardedAt >= 0 ? raw.adStats.lastRewardedAt : 0
      };
    }

    if (raw.dailyQuests && typeof raw.dailyQuests === "object") {
      const rq = raw.dailyQuests;
      const num = (v, fb = 0) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fb);
      s.dailyQuests = {
        lastDayKey: typeof rq.lastDayKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rq.lastDayKey) ? rq.lastDayKey : "",
        baseline: {
          totalEarned: rq.baseline ? num(rq.baseline.totalEarned, 0) : 0,
          taps: rq.baseline ? num(rq.baseline.taps, 0) : 0,
          ordersDone: rq.baseline ? num(rq.baseline.ordersDone, 0) : 0
        },
        targets: {
          coins: rq.targets ? Math.max(1, num(rq.targets.coins, 500)) : 500,
          taps: rq.targets ? Math.max(1, num(rq.targets.taps, 25)) : 25,
          orders: rq.targets ? Math.max(1, num(rq.targets.orders, 2)) : 2
        },
        rewards: {
          coins: rq.rewards ? Math.max(1, num(rq.rewards.coins, 150)) : 150,
          taps: rq.rewards ? Math.max(1, num(rq.rewards.taps, 120)) : 120,
          orders: rq.rewards ? Math.max(1, num(rq.rewards.orders, 280)) : 280
        },
        claimed: {
          coins: Boolean(rq.claimed && rq.claimed.coins),
          taps: Boolean(rq.claimed && rq.claimed.taps),
          orders: Boolean(rq.claimed && rq.claimed.orders)
        },
        allBonusClaimed: Boolean(rq.allBonusClaimed),
        weeklyCompletedDays: Math.min(7, num(rq.weeklyCompletedDays, 0)),
        weeklyClaimedDay: typeof rq.weeklyClaimedDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rq.weeklyClaimedDay) ? rq.weeklyClaimedDay : ""
      };
    }

    for (const key of ['bonusPasses', 'crystals', 'hints', 'crystalSince', 'mailAwards']) {
      if (Number.isSafeInteger(raw[key]) && raw[key] >= 0) s[key] = raw[key];
    }
    s.mailAwards = Math.min(2, s.mailAwards);
    s.stages = s.stages.map((_,i) => [1,2,3].includes(raw.stages?.[i]) ? raw.stages[i] : 0);
    s.coats = Object.keys(coats).filter(id => id!=='postman' && id!=='plush').filter(id => id === 'ginger' || (Array.isArray(raw.coats) && raw.coats.includes(id)));
    s.plushSelected=raw.coat==='plush'||!!raw.plushSelected;
    s.postmanSelected=raw.coat==='postman'||!!raw.postmanSelected;
    if (s.coats.includes(raw.coat)) s.coat = raw.coat;
    s.pets = Object.keys(pets).filter(id => id === 'cat' || (Array.isArray(raw.pets) && raw.pets.includes(id)));
    if (s.pets.includes(raw.pet)) s.pet = raw.pet;
    s.themes = Object.keys(themes).filter(id => id === 'classic' || (Array.isArray(raw.themes) && raw.themes.includes(id)));
    if (s.themes.includes(raw.theme)) s.theme = raw.theme;
    if (s.unlockedBranches.winter_greenhouse && !s.crystalSince) s.crystalSince = Date.now();
    creditMailMilestones(s, s.eventProgress.newyear_2027?.bakery?.deliveries || 0);

    // Ensure wheat is always unlocked
    if (!s.zones.wheat.unlocked) {
      s.zones.wheat.unlocked = true;
      s.zones.wheat.level = Math.max(1, s.zones.wheat.level || 1);
    }
    return s;
  }

  function loadLocal() {
    let txt = null;
    try {
      txt = localStorage.getItem(SAVE_KEY);
      if (txt) return migrateState(JSON.parse(txt));
    } catch (e) {
      GM.log("WARN", "localStorage load failed", e);
      if (txt) {
        try { localStorage.setItem(CORRUPT_BACKUP_KEY, txt); } catch (_) {}
        corruptRecovered = true;
        try { notify("toast", i18n.t("save_corrupt_recovered")); } catch (_) {}
      }
    }
    return defaultState();
  }

  function utf8ToBase64(str) {
    if (typeof btoa === "function") {
      return btoa(unescape(encodeURIComponent(str)));
    }
    return Buffer.from(str, "utf8").toString("base64");
  }

  function base64ToUtf8(b64) {
    if (typeof atob === "function") {
      return decodeURIComponent(escape(atob(b64)));
    }
    return Buffer.from(b64, "base64").toString("utf8");
  }

  function exportSaveCode() {
    const clean = migrateState(state || defaultState());
    // Never include any user/referral IDs or personal identifiers in export code
    delete clean.referrerId;
    const payload = JSON.stringify({ v: 8, state: clean });
    return "PP8:" + utf8ToBase64(payload);
  }

  function parseSaveCode(code) {
    if (typeof code !== "string") return { ok: false, reason: "empty" };
    let trimmed = code.trim();
    if (!trimmed) return { ok: false, reason: "empty" };
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx !== -1) {
      const prefix = trimmed.slice(0, colonIdx);
      if (prefix !== "PP8") return { ok: false, reason: "unsupported_version" };
      trimmed = trimmed.slice(colonIdx + 1).trim();
    }
    if (!trimmed || !/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
      return { ok: false, reason: "invalid_base64" };
    }
    let decoded;
    try {
      decoded = base64ToUtf8(trimmed.replace(/\s+/g, ""));
    } catch (_) {
      return { ok: false, reason: "invalid_base64" };
    }
    let parsed;
    try {
      parsed = JSON.parse(decoded);
    } catch (_) {
      return { ok: false, reason: "invalid_json" };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, reason: "invalid_format" };
    }
    let rawState = parsed;
    if ("state" in parsed && "v" in parsed) {
      if (parsed.v !== 8) return { ok: false, reason: "unsupported_version" };
      if (!parsed.state || typeof parsed.state !== "object" || Array.isArray(parsed.state)) {
        return { ok: false, reason: "invalid_format" };
      }
      rawState = parsed.state;
    } else if (!("coins" in rawState) && !("totalEarned" in rawState) && !("goldenPaws" in rawState) && !("zones" in rawState)) {
      return { ok: false, reason: "invalid_format" };
    }
    const migrated = migrateState(rawState);
    migrated.referrerId = null;
    return { ok: true, state: migrated };
  }

  function importSaveCode(code) {
    const res = parseSaveCode(code);
    if (!res.ok) return res;
    state = res.state;
    syncMusic();
    ensureOrders();
    saveGame(true);
    notify("rebuild");
    return { ok: true };
  }

  function consumeCorruptRecovered() {
    const v = corruptRecovered;
    corruptRecovered = false;
    return v;
  }

  function setCloudLock(val) {
    cloudLocked = Boolean(val);
  }

  function saveGame(forceCloud = false) {
    if (!state) return;
    const now = Date.now();
    state.updatedAt = now;
    if (!Number.isFinite(state.maxSeenAt) || now > state.maxSeenAt) state.maxSeenAt = now;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {
      GM.log("WARN", "localStorage save failed", e);
    }
    if (sdk && !cloudLocked && typeof sdk.saveCloud === "function") {
      // Return the cloud write promise so payment acks can wait for durable storage.
      return sdk.saveCloud(state, forceCloud);
    }
    return null;
  }


  function grantPurchase(productId) {
    if (productId === 'moon_20') {
      state.crystals += 20;
      saveGame(true);
      return true;
    }
    if (productId === "paws_10") {
      state.goldenPaws += 10;
      state.totalGoldenPaws += 10;
      trackEvent("iap_grant", { product: productId });
      playSfx("milestone");
      saveGame(true);
      maybeSubmitScore();
      notify("toast", "+10 🐾");
      return true;
    }
    if (productId === "paws_50") {
      state.goldenPaws += 50;
      state.totalGoldenPaws += 50;
      trackEvent("iap_grant", { product: productId });
      playSfx("milestone");
      saveGame(true);
      maybeSubmitScore();
      notify("toast", "+50 🐾");
      return true;
    }
    if (productId === "starter_pack") {
      addCoins(25000);
      state.goldenPaws += 20;
      state.totalGoldenPaws += 20;
      trackEvent("iap_grant", { product: productId });
      playSfx("milestone");
      saveGame(true);
      maybeSubmitScore();
      notify("toast", "+25K 💰 +20 🐾");
      return true;
    }
    if (productId === "no_ads") {
      state.noAds = true;
      trackEvent("iap_grant", { product: productId });
      playSfx("milestone");
      saveGame(true);
      notify("toast", i18n.t("ads_removed"));
      return true;
    }
    return false;
  }

  // Apply server-confirmed Telegram Stars grants. Each chargeId is applied at most once.
  // Returns the number of newly applied grants.
  function applyGrants(grants) {
    if (!Array.isArray(grants) || !grants.length) return 0;
    let applied = 0;
    for (const g of grants) {
      if (!g || typeof g.chargeId !== "string" || !g.chargeId || g.chargeId.length > 256) continue;
      if (state.processedGrants[g.chargeId]) continue;
      if (g.productId === "no_ads") {
        if (state.noAds) {
          state.processedGrants[g.chargeId] = Date.now(); // acknowledge duplicate so server can prune it
          continue;
        }
        state.noAds = true;
      } else if (g.productId === 'moon_20') {
        state.crystals += 20;
      } else if (g.productId === "paws_10") {
        state.goldenPaws += 10;
        state.totalGoldenPaws += 10;
      } else if (g.productId === "paws_50") {
        state.goldenPaws += 50;
        state.totalGoldenPaws += 50;
      } else if (g.productId === "starter_pack") {
        addCoins(25000);
        state.goldenPaws += 20;
        state.totalGoldenPaws += 20;
      } else {
        continue;
      }
      state.processedGrants[g.chargeId] = Date.now();
      applied++;
      trackEvent("iap_grant", { product: g.productId });
    }
    if (applied > 0) {
      playSfx("milestone");
      saveGame(true);
      maybeSubmitScore();
      notify("rebuild");
    }
    return applied;
  }

  async function syncGrants() {
    if (!sdk || typeof sdk.claimGrants !== "function") return { ok: false, applied: 0 };
    const res = await sdk.claimGrants();
    if (!res || !res.ok) return { ok: false, applied: 0 };
    const applied = applyGrants(res.grants);
    const acked = await ackProcessedGrants(res.grants);
    return { ok: true, applied, acked: acked.acked || 0 };
  }

  const club={uid:'',rights:[],invited:0,qualified:0};
  let queue=Promise.resolve();
  function syncCommunity() {
    queue=queue.then(refreshCommunity).catch(()=>({ok:false,reason:'retry'}));
    return queue;
  }
  async function refreshCommunity(){
    const current=state;
    const res=await sdk.syncCommunity();
    if(!res?.ok || current!==state || !Array.isArray(res.pending)) return {ok:false};
    Object.assign(club,{uid:res.uid,rights:res.owned||[],invited:res.stats.invited,qualified:res.stats.qualified});
    state.popupAdsOff=club.rights.includes('quiet');
    for(const id of ['postman','scout','baker']){
      if(club.rights.includes(id==='postman'?'channel':'friends') && !state.coats.includes(id)) state.coats.push(id);
    }
    if(club.rights.includes('channel') && state.postmanSelected) state.coat='postman';
    if(club.rights.includes('plush')) {
      if(!state.coats.includes('plush')) state.coats.push('plush');
      if(state.plushSelected) state.coat='plush';
    }
    const ids=[];
    let applied=0;
    for(const {id,kind,amount} of res.pending){
      if(!Number.isSafeInteger(id)||!Number.isSafeInteger(amount)||amount<0)continue;
      const key='community:'+id;
      if(!state.processedGrants[key]){
        if(kind==='invitee' || kind==='inviter'){
          if(kind==='inviter'||!state.referralBonusClaimed) addGoldenPaws(amount);
          if(kind==='invitee') state.referralBonusClaimed=true;
        }else if(kind==='channel'||kind==='compensation')state.crystals+=amount;
        else if(!['friends','quiet','coat_scout','plush'].includes(kind))continue;
        if(kind==='coat_scout'&&!state.coats.includes('scout'))state.coats.push('scout');
        state.processedGrants[key]=Date.now();
        applied++;
      }
      ids.push(id);
    }
    if(applied) notify('rebuild');
    if(!ids.length)return {ok:true,applied};
    const saved=await saveGame(true);
    if(!saved?.written||current!==state)return {ok:false,applied,reason:'cloud_not_saved'};
    const ack=await sdk.ackCommunity(ids);
    return {ok:!!ack?.ok,applied};
  }

  // Acknowledge only after the current save (including processedGrants) is durably
  // written to Telegram CloudStorage. If the cloud write fails, the server keeps
  // the grant and the next sync retries; local processedGrants prevents double grants.
  async function ackProcessedGrants(grants) {
    if (!Array.isArray(grants) || !grants.length) return { ok: true, acked: 0 };
    if (!state || !state.processedGrants) return { ok: false, acked: 0, reason: "no_state" };
    if (!sdk || typeof sdk.ackGrants !== "function") return { ok: true, acked: 0 };
    const ackIds = grants
      .filter((g) => g && typeof g.chargeId === "string" && state.processedGrants[g.chargeId])
      .map((g) => g.chargeId);
    if (!ackIds.length) return { ok: true, acked: 0 };
    let saved = null;
    try {
      saved = await saveGame(true);
    } catch (_) {
      saved = null;
    }
    if (!saved || saved.written !== true) {
      return { ok: false, acked: 0, reason: "cloud_not_saved" };
    }
    try {
      const res = await sdk.ackGrants(ackIds);
      if (res && res.ok === true) {
        const acked = Number(res.acked);
        return { ok: true, acked: Number.isFinite(acked) ? acked : ackIds.length };
      }
      return { ok: false, acked: 0, reason: "ack_failed" };
    } catch (_) {
      return { ok: false, acked: 0, reason: "ack_failed" };
    }
  }

  let offlineAwarded = false;

  function applyOfflineEarnings(now) {
    if (offlineAwarded || !state) return 0;
    const prevMaxSeen = Number.isFinite(state.maxSeenAt) ? state.maxSeenAt : (state.updatedAt || now);
    const awaySec = Math.floor((now - (state.updatedAt || now)) / 1000);
    if (now >= prevMaxSeen && awaySec > 25) {
      const capHours = Math.min(24, 4 + (state.tech.sleep || 0) * 2 + (state.talents.paw_offline || 0) * 2);
      const eff = 0.45 + (state.talents.paw_offline || 0) * 0.1;
      const usedSec = Math.min(awaySec, capHours * 3600);
      const ecoPerSec = getEconomyStats().totalIncomePerSec;
      let noReqPerSec = 0;
      for (const z of data.ZONES) {
        if (state.zones[z.id].unlocked && Object.keys(recipeFor(z)).length === 0) {
          noReqPerSec += getZoneUnitPrice(z) / getZoneCycleTime(z);
        }
      }
      const estPerSec = ecoPerSec > 0 ? Math.max(ecoPerSec, noReqPerSec) : noReqPerSec;
      const gained = Math.round(estPerSec * usedSec * eff);
      if (gained > 10) {
        offlineAwarded = true;
        addCoins(gained);
        setTimeout(() => notify("offline", { gained, sec: usedSec }), 350);
        if (now > prevMaxSeen) state.maxSeenAt = now;
        return gained;
      }
    }
    if (now > prevMaxSeen) state.maxSeenAt = now;
    return 0;
  }

  function applyRemoteSave(remote) {
    const prevTs = (state && state.updatedAt) || 0;
    const remoteTs = remote && Number.isFinite(remote.updatedAt) ? remote.updatedAt : 0;
    state = migrateState(remote);
    syncMusic();
    if (remoteTs > prevTs && !offlineAwarded) {
      applyOfflineEarnings(Date.now());
    }
    saveGame(false);
    notify("rebuild");
  }

  // Original 16-bar farm waltz, rendered once into a looping Web Audio buffer.
  let musicSource, musicBus, musicBuffer;
  function farmWaltz(ctx) {
    const rate = 22050, beat = 0.72;
    const buffer = ctx.createBuffer(1, rate * beat * 48, rate);
    const samples = buffer.getChannelData(0);
    function pluck(at, midi, level, decay) {
      const start = Math.round(at * beat * rate);
      const omega = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12);
      for (let i=0; i<rate*decay*7; i++) {
        const t=i/rate, phase=t*omega;
        const env=Math.min(1,t*65)*Math.exp(-t/decay)*level;
        samples[(start+i)%samples.length] += env*(Math.sin(phase)+0.25*Math.sin(2.003*phase)+0.08*Math.sin(3*phase));
      }
    }
    const bars = [
      [48,55,64,76,79,74],[47,55,62,71,74],[45,52,60,72,76,79],[41,53,60,81,76],
      [50,57,65,77,74,72],[43,55,59,71,67,74],[48,55,64,76,72],[43,53,62,69,71],
      [41,53,60,72,77,81],[40,55,60,79,76],[38,53,57,74,77,72],[43,55,59,71,74,79],
      [45,52,60,76,72,69],[41,53,60,65,69,72],[43,55,62,74,71],[48,55,64,72]
    ];
    bars.forEach(([bass,low,high,...tune],i)=>{
      const t=i*3;
      pluck(t,bass,0.12,0.55);
      pluck(t+1,low,0.06,0.32);
      pluck(t+2,high,0.05,0.38);
      tune.forEach((note,j)=>pluck(t+[0,1.5,2][j],note,0.09,0.44));
    });
    return buffer;
  }

  function syncMusic(gesture=false) {
    if (!state || pausedReasons.size || document.hidden) return;
    try {
      if (!state.musicOn) {
        if (musicSource) {
          musicBus.gain.setTargetAtTime(0,audioCtx.currentTime,0.025);
          musicSource.stop(audioCtx.currentTime+0.15);
          musicSource=null;
        }
        return;
      }
      if (!audioCtx && !gesture) return;
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended' && gesture) audioCtx.resume().catch(()=>{});
      if (musicSource) return;
      if (!musicBuffer) musicBuffer=farmWaltz(audioCtx);
      musicBus=audioCtx.createGain();
      musicBus.gain.value=0;
      musicBus.gain.setTargetAtTime(0.28,audioCtx.currentTime,0.15);
      musicBus.connect(audioCtx.destination);
      musicSource=audioCtx.createBufferSource();
      musicSource.buffer=musicBuffer;
      musicSource.loop=true;
      musicSource.connect(musicBus);
      musicSource.start();
    } catch (_) { musicSource=null; }
  }

  const sounds = {
    tap:[470], buy:[590,740], milestone:[523,659,784,1047],
    unlock:[392,523,659,988], upgrade:[440,554,659], sell:[988,1319],
    nav:[330,494], region:[392,587,784], order:[659,988,1319], error:[330,247]
  };
  function playSfx(type) {
    if (!state || !state.soundOn || pausedReasons.size || document.hidden) return;
    const now=Date.now();
    if (now-(lastSoundAt[type] || 0)<95) return;
    lastSoundAt[type]=now;
    try {
      if (!audioCtx) audioCtx=new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state==='suspended') audioCtx.resume().catch(()=>{});
      (sounds[type] || sounds.tap).forEach((freq,i)=>{
        const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
        const t=audioCtx.currentTime+i*0.075;
        osc.frequency.value=freq;
        osc.type=type==='tap'?'triangle':'sine';
        gain.gain.setValueAtTime(0,t);
        gain.gain.linearRampToValueAtTime(type==='nav'?0.025:0.065,t+0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001,t+0.26);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t+0.27);
      });
    } catch (_) {}
  }

  function setPaused(val, reason) {
    if (val) pausedReasons.add(reason);
    else pausedReasons.delete(reason);
    if (!pausedReasons.size) syncMusic();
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

  function getSeasonalEventsList() {
    if (typeof window !== "undefined" && Array.isArray(window.GAME_EVENTS)) return window.GAME_EVENTS;
    if (typeof globalThis !== "undefined" && Array.isArray(globalThis.GAME_EVENTS)) return globalThis.GAME_EVENTS;
    return [];
  }

  function getPreviewEventId() {
    try {
      if (typeof window === "undefined" || !window.location || !window.location.search) return "";
      const id = new URLSearchParams(window.location.search).get("event") || "";
      return /^[a-z0-9_-]{1,48}$/i.test(id) ? id : "";
    } catch (_) {
      return "";
    }
  }

  function getActiveSeasonalEvent(dayKey = getTodayKey()) {
    const list = getSeasonalEventsList();
    if (!list.length) return null;
    const previewId = getPreviewEventId();
    if (previewId) {
      const match = list.find(ev => ev && ev.id === previewId);
      if (match) return { ...match, isPreview: true };
    }
    for (const ev of list) {
      if (!ev || ev.enabled === false || !ev.id) continue;
      if (typeof ev.startDate === "string" && typeof ev.endDate === "string") {
        if (dayKey >= ev.startDate && dayKey <= ev.endDate) {
          return { ...ev, isPreview: false };
        }
      }
    }
    return null;
  }

  function getSeasonalEventBonus(dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || !ev.bonus) return { incomeMult: 1, speedMult: 1 };
    const inc = Number(ev.bonus.incomeMult);
    const spd = Number(ev.bonus.speedMult);
    return {
      incomeMult: Number.isFinite(inc) && inc > 0 ? Math.min(5, Math.max(1, inc)) : 1,
      speedMult: Number.isFinite(spd) && spd > 0 ? Math.min(5, Math.max(1, spd)) : 1
    };
  }

  function resetEventState(eventId = "newyear_2027", opts = {}) {
    if (!state) return { ok: false, reason: "no_state" };
    const resetBranchUnlock = opts && typeof opts.resetBranchUnlock === "boolean" ? opts.resetBranchUnlock : true;
    const list = getSeasonalEventsList();
    const ev = list.find(e => e && e.id === eventId) || getActiveSeasonalEvent();
    const targetId = ev && ev.id ? ev.id : String(eventId || "newyear_2027");

    if (!state.eventProgress || typeof state.eventProgress !== "object") {
      state.eventProgress = {};
    }
    delete state.eventProgress[targetId];

    if (resetBranchUnlock && ev && ev.permanentUnlock && ev.permanentUnlock.id) {
      if (state.unlockedBranches && typeof state.unlockedBranches === "object") {
        delete state.unlockedBranches[ev.permanentUnlock.id];
      }
      if (state.activeMapRegion === ev.permanentUnlock.id) {
        state.activeMapRegion = "farm";
      }
    }

    if (ev) {
      ensureSeasonalEventProgress(ev, getTodayKey());
    }
    saveGame(true);
    notify("rebuild");
    return { ok: true, eventId: targetId, resetBranchUnlock };
  }

  function isBranchUnlocked(branchId) {
    return Boolean(state && state.unlockedBranches && state.unlockedBranches[branchId] === true);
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
    const techTier = z.tier <= 3 ? 1 + (state.tech.ovens || 0) * 0.30 : 1;
    const pawMult = getPawMultiplier();
    const boostMult = Date.now() < state.activeBoosts.incomeUntil ? 2 : 1;
    const decorMult = 1 + getDecorBonus();
    const labMult = 1 + (state.labIncomeBonus || 0);
    const seasonalMult = getSeasonalEventBonus().incomeMult;

    return Math.round(z.basePrice * techGlobal * techTier * pawMult * boostMult * decorMult * labMult * helper.income * evMult * seasonalMult);
  }

  function getZoneCycleTime(z) {
    const zs = state.zones[z.id];
    const lvl = Math.max(1, zs.level);
    const helper = getHelperBonus(z.id);
    const speedTech = 1 + (state.tech.paws || 0) * 0.10 + (z.tier === 1 ? (state.tech.drip || 0) * 0.25 : 0);
    const speedPaw = 1 + (state.talents.paw_speed || 0) * 0.12;
    const boostSpd = Date.now() < state.activeBoosts.speedUntil ? 2 : 1;
    const levelSpeed = 1 + Math.min(1.5, Math.max(0, lvl - 1) * 0.035);
    const msSpeed = levelSpeed * (1 + getMilestoneInfo(zs.level).stars * 0.10);
    const labSpd = 1 + (state.labSpeedBonus || 0);
    const seasonalSpd = getSeasonalEventBonus().speedMult;
    return Math.max(0.45, z.baseTime / (speedTech * speedPaw * boostSpd * msSpeed * labSpd * helper.speed * seasonalSpd));
  }

  function getLabCost(opt) {
    const base = opt && Number.isFinite(opt.cost) && opt.cost > 0 ? opt.cost : 500;
    const scale = 1 + Math.min(20, (state && state.prestigeCount ? state.prestigeCount : 0)) * 0.25;
    return Math.round(base * scale);
  }

  function getHelperRecruitCount() {
    if (!state || !state.ownedHelpers || typeof state.ownedHelpers !== "object") return 0;
    let total = 0;
    for (const v of Object.values(state.ownedHelpers)) {
      if (Number.isFinite(v) && v > 0) total += Math.floor(v);
    }
    return total;
  }

  function getHelperRecruitCost() {
    const count = getHelperRecruitCount();
    return Math.round(1500 * Math.pow(1.45, count));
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
      if (availableStock(k) < v) return false;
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

      for (const [reqId, qty] of Object.entries(recipeFor(z) || {})) {
        consPerMin[reqId] += ratePerMin * qty;
      }
    }

    for (const z of data.ZONES) {
      const zs = state.zones[z.id];
      if (!zs || !zs.unlocked) continue;
      netPerMin[z.id] = prodPerMin[z.id] - consPerMin[z.id];
      if (netPerMin[z.id] > 0) {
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
      if (state.zones[z.id].unlocked && recipeFor(z) && recipeFor(z)[itemId]) {
        need += recipeFor(z)[itemId] * 3;
      }
    }
    return need + orderReserve(itemId);
  }

  function orderReserve(id) {
    const qty = o => o?.zoneId === id && Number.isSafeInteger(o.qty) && o.qty > 0 ? o.qty : 0;
    const vip = state.vipOrder;
    return state.orders.reduce((sum,o)=>sum+qty(o),0) +
      (Number.isFinite(vip?.expiresAt) && vip.expiresAt > Date.now() ? qty(vip) : 0);
  }

  function availableStock(id) {
    return Math.max(0,(state.stock[id] || 0) - orderReserve(id));
  }

  function addGoldenPaws(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const add = Math.floor(n);
    if (add <= 0) return 0;
    state.goldenPaws += add;
    state.totalGoldenPaws += add;
    maybeSubmitScore();
    return add;
  }

  function processReferral(rawStartParam, currentUserId = "") {
    if (!state) return { ok: false, reason: "no_state" };
    if (state.referralBonusClaimed || state.referrerId) {
      return { ok: false, reason: "already_claimed" };
    }
    const raw = typeof rawStartParam === "string" ? rawStartParam.trim() : "";
    const m = /^ref_([A-Za-z0-9_-]{1,32})$/.exec(raw);
    if (!m) return { ok: false, reason: "invalid_param" };
    const refId = m[1];
    const me = currentUserId !== undefined && currentUserId !== null ? String(currentUserId).trim() : "";
    if (me && refId === me) return { ok: false, reason: "self_referral" };

    state.referrerId = refId;
    state.referralBonusClaimed = true;
    state.referralEarnedPaws = (Number.isFinite(state.referralEarnedPaws) ? Math.floor(state.referralEarnedPaws) : 0) + 3;
    addGoldenPaws(3);
    trackEvent("referral_start", { hasRef: true });
    trackEvent("referral_reward", { paws: 3, role: "invitee" });
    playSfx("milestone");
    saveGame(true);
    return { ok: true, referrerId: refId, paws: 3 };
  }

  function addCoins(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    state.coins += amount;
    state.totalEarned += amount;
    state.runEarned += amount;
  }

  function completeCycle(z) {
    const zs = state.zones[z.id];
    const lvl = Math.max(1, zs.level);
    const helper = getHelperBonus(z.id);
    const amount = Math.random() < helper.double ? 2 : 1;
    zs.isWorking = false;
    state.craftedCounts[z.id] = (state.craftedCounts[z.id] || 0) + amount;
    state.stats.totalCrafted = (state.stats.totalCrafted || 0) + amount;

    const cur = state.stock[z.id] || 0;
    const kept = Math.min(amount, Math.max(0, getReserveFor(z.id) - cur));
    state.stock[z.id] = cur + kept;
    if (amount > kept) addCoins(getZoneUnitPrice(z) * (amount - kept));
    if (state.stats.totalCrafted === amount) trackEvent("first_craft", { zone: z.id });
  }

  // Rotate a kitchen to the end of the line after it receives supplies.
  const kitchenQueue = data.ZONES.slice();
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

    const reserved = {};
    for (const z of kitchenQueue.slice()) {
      const zs = state.zones[z.id];
      if (!zs.unlocked) continue;
      if (zs.progress === 0 && !zs.isWorking) {
        if (Object.keys(recipeFor(z)).length > 0) {
          const req = recipeFor(z);
          const ingredients = Object.entries(req);
          if (ingredients.some(([key]) => !state.zones[key].unlocked && !state.stock[key])) continue;
          if (ingredients.some(([key,n]) => availableStock(key) < n+(reserved[key]||0))) {
            for (const [key,n] of ingredients) if (n>1 && availableStock(key)<n) reserved[key]=n;
            continue;
          }
          consumeReq(req);
          kitchenQueue.splice(kitchenQueue.indexOf(z),1);
          kitchenQueue.push(z);
          notify('delivery', z);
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
      if (!activeEvent.pending) activeEvent.ttl -= dt;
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
    if (zs.progress === 0 && !zs.isWorking && !hasReq(recipeFor(z))) {
      return { ok: false, reason: "waiting" };
    }
    if (zs.progress === 0 && !zs.isWorking && Object.keys(recipeFor(z)).length > 0) {
      consumeReq(recipeFor(z));
      zs.isWorking = true;
    }
    zs.progress += 0.20;
    state.stats.taps = (state.stats.taps || 0) + 1;
    if (state.stats.taps === 1) trackEvent("first_tap", { zone: zoneId });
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
    trackEvent("zone_unlock", { zone: zoneId, cost: z.unlockCost });
    triggerShopHighlight("zone", false);
    playSfx("unlock");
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
    if (!silent) trackEvent("upgrade", { zone: zoneId, levels: calc.count, cost: calc.cost });
    if (state.onboardStep === 2) state.onboardStep = 3;
    const newStars = getMilestoneInfo(zs.level).stars;
    if (!silent) {
      playSfx(newStars > prevStars ? "milestone" : "upgrade");
      if (newStars > prevStars) notify("toast", `⭐ ${zoneName(z.id)} — ${i18n.t("lvl")} ${zs.level}!`);
      saveGame();
    }
    return true;
  }

  function sellItem(zoneId, qty) {
    const z = data.getZone(zoneId);
    const cur = state.stock[zoneId] || 0;
    const sell = Math.min(availableStock(zoneId), qty);
    if (sell <= 0) return;
    state.stock[zoneId] -= sell;
    addCoins(getZoneUnitPrice(z) * sell);
    playSfx("sell");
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
      const orderMult = 1 + (state.tech.logis || 0) * 0.2 + (state.talents.paw_orders || 0) * 0.25;
      const pay = Math.round(getZoneUnitPrice(z) * qty * 3.5 * orderMult);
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
      if (v.paws) { state.goldenPaws += v.paws; state.totalGoldenPaws += v.paws; maybeSubmitScore(); }
      state.stats.ordersDone = (state.stats.ordersDone || 0) + 1;
      state.vipOrder = null;
      ensureOrders();
      playSfx("order");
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
    playSfx("order");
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

  function passivePaws(total) {
    return Math.min(0.5, Math.log1p(total) * 0.08);
  }

  function getPawMultiplier() {
    return 1 + passivePaws(state.totalGoldenPaws) + state.pawCarry + (state.talents.paw_income || 0) * 0.25;
  }

  function getTalentCost(id) {
    const def = data.TALENTS.find(t => t.id === id);
    const level = state.talents[id] || 0;
    return !def || level >= def.max ? Infinity : def.cost + Math.floor(level / 2);
  }

  function getPendingPaws() {
    return Math.floor(Math.sqrt(state.runEarned / 75000 + 0.25) - 0.5);
  }

  function pawProgress() {
    const gain = getPendingPaws();
    const base = 75000 * gain * (gain + 1);
    const step = 150000 * (gain + 1);
    return { gain, remaining: Math.ceil(base + step - state.runEarned), fraction: (state.runEarned - base) / step };
  }

  function triggerShopHighlight(reason, force = false) {
    if (!state) return;
    if (!force && state.shopHighlightSeen) return;
    state.shopHighlight = true;
    state.shopHighlightReason = String(reason || "progress").slice(0, 32);
    if (force) state.shopHighlightSeen = false;
  }

  function markShopHighlightSeen() {
    if (!state) return;
    const wasHighlighted = Boolean(state.shopHighlight);
    const reason = state.shopHighlightReason || "manual";
    state.shopHighlight = false;
    state.shopHighlightSeen = true;
    state.shopHighlightReason = "";
    if (wasHighlighted) trackEvent("shop_open", { reason });
    saveGame();
  }

  function doPrestige() {
    const gain = getPendingPaws();
    if (gain <= 0) return false;
    // V9 reputation conversion. Seventy percent becomes permanent city progress,
    // thirty percent remains as the next-cycle starting reserve.
    if (Number.isFinite(state.reputation) && state.reputation > 0) {
      const reputation = Math.floor(state.reputation);
      const cityPart = Math.floor(reputation * 0.70);
      const carryPart = reputation - cityPart;
      state.cityReserve = Math.max(0, Math.floor(state.cityReserve || 0)) + cityPart;
      state.reputation = carryPart;
      if (state.city && typeof state.city === "object") state.city.reputation = state.cityReserve;
    }
    state.goldenPaws += gain;
    state.totalGoldenPaws += gain;
    state.prestigeCount += 1;
    if (state.prestigeCount === 1) triggerShopHighlight("post_prestige", true);
    state.coins = 25 + (state.talents.paw_start || 0) * 500;
    state.runEarned = state.coins;
    state.tech = {};
    state.orders = [];
    state.vipOrder = null;
    state.activeBoosts = { incomeUntil: 0, speedUntil: 0 };
    state.labSlots = [null, null, null];
    state.labIncomeBonus = 0;
    state.labSpeedBonus = 0;
    for (const z of data.ZONES) {
      state.zones[z.id] = { unlocked: z.id === "wheat", level: z.id === "wheat" ? 1 : 0, progress: 0, isWorking: false };
      state.stock[z.id] = 0;
    }
    ensureOrders();
    playSfx("milestone");
    saveGame(true);
    maybeSubmitScore();
    notify("rebuild");
    return true;
  }

  function buyPawBoost() {
    const now = Date.now();
    if (state.goldenPaws < 3 || state.activeBoosts.incomeUntil > now) return false;
    state.goldenPaws -= 3;
    state.activeBoosts.incomeUntil = now + 15 * 60000;
    saveGame(true);
    return true;
  }

  function buyTalent(id) {
    const tDef = data.TALENTS.find(x => x.id === id);
    if (!tDef) return false;
    const cur = state.talents[id] || 0;
    const cost = getTalentCost(id);
    if (!Number.isFinite(cost) || state.goldenPaws < cost) return false;
    state.goldenPaws -= cost;
    state.talents[id] = cur + 1;
    playSfx("buy");
    saveGame(true);
    return true;
  }

  function claimMapEvent(event, method, onError) {
    if (!event || event !== activeEvent || event.pending) return false;
    if (state.noAds) return grantMapEvent();
    if (method === 'ad') {
      event.pending = true;
      GM.get('sdk').showRewarded(() => {
        if (event === activeEvent && event.pending) grantMapEvent();
      }, () => { event.pending = false; }, onError, 'map_bonus');
      return true;
    }
    if (method === 'exchange' && !state.bonusPasses && state.crystals >= 1) {
      state.crystals--;
      state.bonusPasses = 5;
    } else if (method !== 'pass' || !state.bonusPasses) return false;
    state.bonusPasses--;
    return grantMapEvent();
  }

  function grantMapEvent() {
    const kind = activeEvent.kind;
    activeEvent = null;
    let msg = "";
    if (kind === "fish") {
      const reward = Math.max(120, Math.round(state.runEarned * 0.08));
      addCoins(reward);
      msg = `🐟 +${fmt(reward)}`;
    } else if (kind === "airship") {
      state.activeBoosts.incomeUntil = Math.max(Date.now(), state.activeBoosts.incomeUntil) + 60000;
      msg = i18n.t("ev_toast_income");
    } else {
      state.activeBoosts.speedUntil = Math.max(Date.now(), state.activeBoosts.speedUntil) + 60000;
      msg = i18n.t("ev_toast_speed");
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

  function canShowInterstitial() {
    if (!state || state.noAds || state.popupAdsOff) return false;
    if ((state.prestigeCount || 0) >= 1) return true;
    let unlocked = 0;
    for (const z of data.ZONES) {
      if (state.zones[z.id] && state.zones[z.id].unlocked) unlocked++;
    }
    return unlocked >= 5;
  }

  function hashDayKey(dayKey) {
    let h = 2166136261;
    for (let i = 0; i < dayKey.length; i++) {
      h ^= dayKey.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function ensureDailyQuests(dayKey = getTodayKey()) {
    if (!state) return null;
    if (!state.dailyQuests || typeof state.dailyQuests !== "object") {
      state.dailyQuests = defaultState().dailyQuests;
    }
    const dq = state.dailyQuests;
    // Ignore clock rollback (earlier dates never reset quests).
    if (dq.lastDayKey && dayKey <= dq.lastDayKey) return dq;

    const h = hashDayKey(dayKey);
    const scale = Math.max(1, Math.min(200, Math.round(Math.max(1, state.runEarned || state.totalEarned || 100) / 1000)));
    const coinTarget = Math.max(300, scale * 400 + (h % 3) * 150);
    const tapTarget = 25 + ((h >> 3) % 4) * 10;
    const orderTarget = 2 + ((h >> 6) % 3);
    const sq = Math.min(12, Math.sqrt(scale));

    dq.lastDayKey = dayKey;
    dq.baseline = {
      totalEarned: Math.floor(state.totalEarned || 0),
      taps: Math.floor((state.stats && state.stats.taps) || 0),
      ordersDone: Math.floor((state.stats && state.stats.ordersDone) || 0)
    };
    dq.targets = { coins: coinTarget, taps: tapTarget, orders: orderTarget };
    dq.rewards = {
      coins: Math.max(100, Math.round(coinTarget * 0.25)),
      taps: Math.max(120, Math.round(tapTarget * 6 * sq)),
      orders: Math.max(250, Math.round(orderTarget * 140 * sq))
    };
    dq.claimed = { coins: false, taps: false, orders: false };
    dq.allBonusClaimed = false;
    return dq;
  }

  function getDailyQuests() {
    const dq = ensureDailyQuests();
    if (!dq) return null;
    const pCoins = Math.max(0, Math.floor((state.totalEarned || 0) - dq.baseline.totalEarned));
    const pTaps = Math.max(0, Math.floor(((state.stats && state.stats.taps) || 0) - dq.baseline.taps));
    const pOrders = Math.max(0, Math.floor(((state.stats && state.stats.ordersDone) || 0) - dq.baseline.ordersDone));
    const items = [
      { id: "coins", kind: "coins", progress: pCoins, target: dq.targets.coins, rewardCoins: dq.rewards.coins, done: pCoins >= dq.targets.coins, claimed: dq.claimed.coins },
      { id: "taps", kind: "taps", progress: pTaps, target: dq.targets.taps, rewardCoins: dq.rewards.taps, done: pTaps >= dq.targets.taps, claimed: dq.claimed.taps },
      { id: "orders", kind: "orders", progress: pOrders, target: dq.targets.orders, rewardCoins: dq.rewards.orders, done: pOrders >= dq.targets.orders, claimed: dq.claimed.orders }
    ];
    const allClaimed = items.every(x => x.claimed);
    const bonusCoins = Math.max(300, Math.round(dq.rewards.coins * 0.75));
    const nextDayIsWeekly = dq.weeklyCompletedDays + 1 >= 7;
    return {
      dayKey: dq.lastDayKey,
      items,
      allDone: items.every(x => x.done),
      allClaimed,
      allBonusClaimed: dq.allBonusClaimed || dq.weeklyClaimedDay === dq.lastDayKey,
      weeklyCompletedDays: dq.weeklyCompletedDays,
      weeklyTarget: 7,
      bonusCoins,
      bonusPaws: nextDayIsWeekly ? 2 : 0
    };
  }

  function claimDailyQuest(id) {
    const q = getDailyQuests();
    if (!q) return { ok: false, reason: "no_state" };
    const dq = state.dailyQuests;

    if (id === "bonus") {
      if (!q.allClaimed) return { ok: false, reason: "not_done" };
      if (dq.allBonusClaimed || dq.weeklyClaimedDay === dq.lastDayKey) return { ok: false, reason: "already_claimed" };
      dq.allBonusClaimed = true;
      dq.weeklyClaimedDay = dq.lastDayKey;
      dq.weeklyCompletedDays = (dq.weeklyCompletedDays || 0) + 1;
      if (dq.weeklyCompletedDays >= 7) {
        dq.weeklyCompletedDays = 0;
        addGoldenPaws(2);
        trackEvent("quest_complete", { quest_id: "weekly_bonus", kind: "weekly" });
        playSfx("milestone");
        saveGame(true);
        return { ok: true, id: "bonus", paws: 2, weeklyCompletedDays: 0 };
      }
      addCoins(q.bonusCoins);
      trackEvent("quest_complete", { quest_id: "daily_bonus", kind: "daily_bonus" });
      playSfx("milestone");
      saveGame(true);
      return { ok: true, id: "bonus", coins: q.bonusCoins, weeklyCompletedDays: dq.weeklyCompletedDays };
    }

    const item = q.items.find(x => x.id === id);
    if (!item) return { ok: false, reason: "unknown" };
    if (item.claimed) return { ok: false, reason: "already_claimed" };
    if (!item.done) return { ok: false, reason: "not_done" };
    dq.claimed[id] = true;
    addCoins(item.rewardCoins);
    trackEvent("quest_complete", { quest_id: id, kind: item.kind });
    triggerShopHighlight("quest", false);
    playSfx("milestone");
    saveGame(true);
    return { ok: true, id, coins: item.rewardCoins };
  }

  function ensureSeasonalEventProgress(ev, dayKey = getTodayKey()) {
    if (!state || !ev || !ev.id) return null;
    if (!state.eventProgress || typeof state.eventProgress !== "object") {
      state.eventProgress = {};
    }
    let ep = state.eventProgress[ev.id];
    if (!ep) {
      ep = {
        startDayKey: dayKey,
        lastDayKey: dayKey,
        baseline: {
          totalEarned: Math.floor(state.totalEarned || 0),
          taps: Math.floor((state.stats && state.stats.taps) || 0),
          ordersDone: Math.floor((state.stats && state.stats.ordersDone) || 0)
        },
        claimed: {},
        allBonusClaimed: false
      };
      state.eventProgress[ev.id] = ep;
    } else {
      if (!ep.lastDayKey || dayKey > ep.lastDayKey) ep.lastDayKey = dayKey;
      if (!ep.baseline) {
        ep.baseline = {
          totalEarned: Math.floor(state.totalEarned || 0),
          taps: Math.floor((state.stats && state.stats.taps) || 0),
          ordersDone: Math.floor((state.stats && state.stats.ordersDone) || 0)
        };
      }
      if (!ep.claimed || typeof ep.claimed !== "object") ep.claimed = {};
    }
    if (ev.winterBakery) ensureBakeryState(ep, ev.winterBakery);
    return ep;
  }

  function ensureBakeryState(ep, cfg) {
    if (!cfg || !Array.isArray(cfg.nodes)) return null;
    if (!ep.bakery || typeof ep.bakery !== "object") {
      ep.bakery = {
        snowflakes: Number.isFinite(cfg.startSnowflakes) ? Math.max(0, Math.floor(cfg.startSnowflakes)) : 30,
        hub: {},
        distWeights: {},
        nodes: {},
        completedFinale: false
      };
    }
    const b = ep.bakery;
    if (!Number.isFinite(b.snowflakes) || b.snowflakes < 0) b.snowflakes = 0;
    if (!b.hub || typeof b.hub !== "object") b.hub = {};
    for (const r of (cfg.rawResources || [])) {
      if (!Number.isFinite(b.hub[r]) || b.hub[r] < 0) b.hub[r] = 0;
    }
    for (const r of Object.keys(cfg.hubRoutes || {})) {
      if (!Number.isFinite(b.hub[r]) || b.hub[r] < 0) b.hub[r] = 0;
    }
    if (!b.distWeights || typeof b.distWeights !== "object") b.distWeights = {};
    const routes = cfg.hubRoutes || {};
    const defW = cfg.defaultWeights || {};
    for (const [resId, targets] of Object.entries(routes)) {
      if (!b.distWeights[resId] || typeof b.distWeights[resId] !== "object") b.distWeights[resId] = {};
      for (const tid of targets) {
        const cur = b.distWeights[resId][tid];
        if (!Number.isFinite(cur) || cur < 0) {
          b.distWeights[resId][tid] = (defW[resId] && Number.isFinite(defW[resId][tid])) ? defW[resId][tid] : 1;
        }
      }
    }
    if (!b.nodes || typeof b.nodes !== "object") b.nodes = {};
    for (const nDef of cfg.nodes) {
      if (!b.nodes[nDef.id] || typeof b.nodes[nDef.id] !== "object") {
        b.nodes[nDef.id] = {
          unlocked: Boolean(nDef.unlockedByDefault),
          level: nDef.unlockedByDefault ? 1 : 0,
          progress: 0,
          outBuf: 0,
          totalCrafted: 0,
          inputBuf: {}
        };
      } else {
        const ns = b.nodes[nDef.id];
        if (nDef.unlockedByDefault) ns.unlocked = true;
        if (!Number.isFinite(ns.level) || ns.level < 0) ns.level = ns.unlocked ? 1 : 0;
        if (ns.unlocked && ns.level < 1) ns.level = 1;
        if (!Number.isFinite(ns.progress) || ns.progress < 0) ns.progress = 0;
        if (!Number.isFinite(ns.outBuf) || ns.outBuf < 0) ns.outBuf = 0;
        if (!Number.isFinite(ns.totalCrafted) || ns.totalCrafted < 0) ns.totalCrafted = 0;
        if (!ns.inputBuf || typeof ns.inputBuf !== "object") ns.inputBuf = {};
      }
      for (const reqId of Object.keys(nDef.recipe || {})) {
        if (!Number.isFinite(b.nodes[nDef.id].inputBuf[reqId]) || b.nodes[nDef.id].inputBuf[reqId] < 0) {
          b.nodes[nDef.id].inputBuf[reqId] = 0;
        }
      }
    }
    return b;
  }

  function getNormalizedDistShares(bakery, cfg, resId) {
    const targets = (cfg.hubRoutes && cfg.hubRoutes[resId]) || [];
    const wObj = (bakery.distWeights && bakery.distWeights[resId]) || {};
    let sum = 0;
    const raw = {};
    for (const tid of targets) {
      const w = Number.isFinite(wObj[tid]) && wObj[tid] > 0 ? wObj[tid] : 0;
      raw[tid] = w;
      sum += w;
    }
    const shares = {};
    const pcts = {};
    if (sum <= 0) {
      for (const tid of targets) { shares[tid] = 0; pcts[tid] = 0; }
      return { shares, pcts, sum: 0 };
    }
    let pctSum = 0;
    let maxTid = targets[0];
    let maxW = -1;
    for (const tid of targets) {
      shares[tid] = raw[tid] / sum;
      const p = Math.round(shares[tid] * 100);
      pcts[tid] = p;
      pctSum += p;
      if (raw[tid] > maxW) { maxW = raw[tid]; maxTid = tid; }
    }
    if (pctSum !== 100 && maxTid) {
      pcts[maxTid] = Math.max(0, pcts[maxTid] + (100 - pctSum));
    }
    return { shares, pcts, sum };
  }

  function distributeHubResources(bakery, cfg) {
    const nodeMap = {};
    for (const n of cfg.nodes) nodeMap[n.id] = n;
    const routes = cfg.hubRoutes || {};

    for (const [resId, targets] of Object.entries(routes)) {
      let pool = bakery.hub[resId] || 0;
      if (pool <= 1e-9) continue;

      const { shares, sum } = getNormalizedDistShares(bakery, cfg, resId);
      if (sum <= 0) continue;

      // Only unlocked targets that need resId and have remaining buffer room receive shares.
      // Any unallocated remainder stays safely on the hub (zero loss, zero duplication).
      let spent = 0;
      for (const tid of targets) {
        const share = shares[tid] || 0;
        if (share <= 0) continue;
        const nDef = nodeMap[tid];
        const ns = bakery.nodes[tid];
        if (!nDef || !ns || !ns.unlocked) continue;
        const cap = nDef.bufCap || 25;
        const cur = ns.inputBuf[resId] || 0;
        const room = Math.max(0, cap - cur);
        if (room <= 1e-9) continue;
        const want = pool * share;
        const give = Math.min(want, room);
        ns.inputBuf[resId] = cur + give;
        spent += give;
      }
      bakery.hub[resId] = Math.max(0, pool - spent);
    }
  }

  const recipes = {
    aurora: { flour:{}, sauce:{tomato:1,milk:1}, dough:{flour:1,egg:1,sugar:1},
      veggie:{rice:1,tomato:1}, pasta:{egg:1,herb:1,fish:1}, pie:{dough:1,sauce:1,pasta:1}, cheese:{fish:1,milk:1}, bun:{wheat:2,fish:1}, sushi:{nori:1,rice:1,milk:1},
      pizza:{bun:1,cheese:1,rice:2}, ramen:{sushi:1,cheese:2}, cake:{pizza:1,ramen:1,wheat:2} },
    cherry: { flour:{}, sauce:{nori:1,sugar:1}, dough:{rice:1,flour:1},
      veggie:{dough:1,herb:1}, pasta:{egg:1,sugar:1}, pie:{tomato:1,pasta:1,sauce:1}, cheese:{milk:1,wheat:1}, bun:{wheat:2,cheese:1}, sushi:{fish:1,rice:1,milk:1},
      pizza:{milk:1,cheese:1,nori:1}, ramen:{sushi:1,nori:2}, cake:{bun:1,pizza:1,rice:2} }
  };
  function recipeFor(z) { return recipes[state.theme]?.[z.id] || z.req; }
  function zoneName(id) {
    return i18n.t((recipes[state.theme] && data.ZONES.some(z => z.id === id && z.region === 'farm') ? 'fresh_' + state.theme + '_' : 'zones.') + id);
  }
  const coats = {ginger:0, scout:4, baker:6, wizard:8, luna:12, blossom:12, postman:null, plush:null};
  function selectCoat(id) {
    if (!Object.hasOwn(coats,id)) return false;
    if (id==='plush' && !club.rights.includes('plush')) return false;
    if (id==='postman' && !club.rights.includes('channel')) return false;
    if (!state.coats.includes(id)) {
      if (state.crystals < coats[id]) return false;
      state.crystals -= coats[id];
      state.coats.push(id);
    }
    state.plushSelected=id==='plush';
    state.postmanSelected=id==='postman';
    state.coat = id;
    saveGame(true);
    return true;
  }
  const pets = {cat:0, rabbit:3, fox:5, panda:7};
  function selectPet(id) {
    if (!Object.hasOwn(pets,id)) return false;
    if (!state.pets.includes(id)) {
      if (state.crystals < pets[id]) return false;
      state.crystals -= pets[id];
      state.pets.push(id);
    }
    state.pet = id;
    saveGame(true);
    return true;
  }
  const hour = 3600000;
  const durations = () => state.stages.map(level => (24 - 2*level)*hour);
  const cycle = () => durations().reduce((a,b) => a+b,0);
  function phases(now = Date.now()) {
    let elapsed = now - (state.crystalSince || now);
    return durations().map(duration => {
      const progress = Math.max(0, Math.min(1, elapsed/duration));
      elapsed -= duration;
      return progress;
    });
  }
  function improveStage(i) {
    if (![0,1,2].includes(i) || !isBranchUnlocked('winter_greenhouse') || state.stages[i]>=3) return false;
    const now = Date.now();
    harvestCrystals(now);
    const cost = 2*(state.stages[i]+1);
    if (state.crystals < cost) return false;
    state.crystals -= cost;
    state.crystalSince += Math.round(phases(now)[i]*2*hour);
    state.stages[i]++;
    saveGame(true);
    return true;
  }
  const themes = { classic: 0, aurora: 8, cherry: 12 };

  function creditMailMilestones(player, count) {
    const previous = player.mailAwards;
    if (count >= 30) player.mailAwards = Math.max(player.mailAwards, 1);
    if (count >= 60) player.mailAwards = 2;
    const amount = (player.mailAwards - previous) * 10;
    player.crystals += amount;
    return amount;
  }

  function harvestCrystals(now = Date.now()) {
    if (!isBranchUnlocked('winter_greenhouse') || !Number.isSafeInteger(now)) return 0;
    if (!state.crystalSince) state.crystalSince = now;
    const crystalPeriod = cycle();
    const periods = Math.floor((now - state.crystalSince) / crystalPeriod);
    if (periods < 1) return 0;
    const amount = Math.min(3, periods);
    state.crystalSince += periods * crystalPeriod;
    state.crystals += amount;
    saveGame();
    return amount;
  }

  function selectTheme(id) {
    if (!Object.hasOwn(themes, id)) return false;
    if (!state.themes.includes(id)) {
      if (state.crystals < themes[id]) return false;
      state.crystals -= themes[id];
      state.themes.push(id);
    }
    state.theme = id;
    saveGame(true);
    return true;
  }

  function buyHints() {
    if (state.crystals < 1) return false;
    state.crystals--;
    addHints();
    return true;
  }

  function addHints() {
    state.hints += 3;
    saveGame(true);
  }

  const iceRoutes = [
    {"start":6,"end":5,"star":23,"items":[8],"walls":[4,3,20,24],"limit":4},
    {"start":15,"end":6,"star":16,"items":[10],"walls":[7,17,0,20],"limit":4},
    {"start":11,"end":0,"star":18,"items":[3],"walls":[8,23,22,13],"limit":5},
    {"start":24,"end":4,"star":3,"items":[22],"walls":[6,7,21,18],"limit":5},
    {"start":6,"end":0,"star":18,"items":[14,4],"walls":[5,16,7,22],"limit":6},
    {"start":0,"end":22,"star":1,"items":[17,7],"walls":[9,23,11,14],"limit":6},
    {"start":5,"end":15,"star":0,"items":[1,6],"walls":[14,7,19,10],"limit":7},
    {"start":11,"end":5,"star":0,"items":[1,7],"walls":[21,18,24,2],"limit":7},
    {"start":7,"end":3,"star":6,"items":[14,24,1],"walls":[22,12,0,20],"limit":8},
    {"start":1,"end":0,"star":9,"items":[5,12,7],"walls":[11,8,17,4],"limit":8},
    {"start":18,"end":2,"star":20,"items":[4,3,1],"walls":[10,19,8,22],"limit":9},
    {"start":17,"end":10,"star":20,"items":[5,19,22],"walls":[0,16,7,15],"limit":9},
    {"size":6,"start":4,"end":17,"star":6,"items":[21,9,14],"walls":[12,22,30,24,2,5,19,18],"limit":9},
    {"size":6,"start":32,"end":31,"star":11,"items":[13,0,3],"walls":[23,24,33,35,18,15,10,30],"limit":9},
    {"size":6,"start":12,"end":23,"star":25,"items":[0,1,14],"walls":[16,34,24,26,10,2,3,8],"limit":9},
    {"size":6,"start":11,"end":7,"star":17,"items":[4,3,34],"walls":[8,12,24,31,14,5,15,32],"limit":10},
    {"size":6,"start":8,"end":5,"star":18,"items":[13,19,14],"walls":[28,3,12,20,25,31,26,4],"limit":10},
    {"size":6,"start":27,"end":24,"star":5,"items":[13,34,3],"walls":[7,2,23,31,22,6,10,16],"limit":10},
    {"size":6,"start":14,"end":0,"star":1,"items":[10,5,8],"walls":[20,9,3,26,21,19,17,11],"limit":11},
    {"size":6,"start":16,"end":6,"star":5,"items":[25,10,34],"walls":[17,29,9,0,8,22,3,1],"limit":11},
    {"size":6,"start":1,"end":20,"star":30,"items":[31,23,0],"walls":[18,6,32,26,33,3,11,5],"limit":11},
    {"size":7,"start":15,"end":41,"star":17,"items":[5,27,45,6],"walls":[4,23,33,20,13,0,40,47,48],"limit":12},
    {"size":7,"start":30,"end":20,"star":48,"items":[29,33,1,44],"walls":[0,9,45,18,27,38,17,16,35],"limit":12},
    {"size":7,"start":34,"end":0,"star":31,"items":[1,2,23,19],"walls":[15,26,25,22,6,7,48,24,4],"limit":12},
    {"size":7,"start":19,"end":8,"star":26,"items":[16,31,13,18],"walls":[0,39,28,24,21,15,35,12,40],"limit":13},
    {"size":7,"start":37,"end":0,"star":39,"items":[33,1,3,36],"walls":[17,16,25,46,28,35,2,23,19],"limit":13},
    {"size":7,"start":47,"end":7,"star":18,"items":[37,0,8,1],"walls":[4,13,45,2,19,5,10,22,41],"limit":13},
    {"size":7,"start":6,"end":20,"star":21,"items":[37,10,41,40],"walls":[16,3,29,25,31,48,9,44,8],"limit":14},
    {"size":7,"start":13,"end":3,"star":43,"items":[22,16,24,41],"walls":[34,11,6,46,2,45,47,28,38],"limit":14},
    {"size":7,"start":4,"end":3,"star":31,"items":[48,8,39,12],"walls":[34,13,45,23,35,5,14,2,24],"limit":14},
    {"size":7,"start":25,"end":16,"star":15,"items":[48,46,3,38],"walls":[19,35,28,45,41,43,23,10,22,34,14],"limit":13},
    {"size":7,"start":14,"end":26,"star":46,"items":[35,2,42,15],"walls":[7,19,37,38,47,32,6,25,39,41,30],"limit":13},
    {"size":7,"start":45,"end":0,"star":41,"items":[29,40,18,1],"walls":[38,9,31,32,48,12,42,5,33,8,15],"limit":13},
    {"size":7,"start":17,"end":0,"star":41,"items":[6,19,46,21],"walls":[34,12,9,31,43,11,40,8,22,36,29],"limit":13},
    {"size":7,"start":14,"end":28,"star":43,"items":[15,0,1,18],"walls":[46,2,34,27,3,25,44,42,45,26,6],"limit":13},
    {"size":7,"start":31,"end":11,"star":35,"items":[12,48,1,43],"walls":[14,15,20,9,23,39,10,28,36,40,32],"limit":14},
    {"size":7,"start":27,"end":1,"star":34,"items":[42,7,35,23],"walls":[10,14,47,28,11,39,33,20,29,40,22],"limit":14},
    {"size":7,"start":17,"end":15,"star":2,"items":[33,12,34,1],"walls":[47,22,30,7,18,16,0,25,20,28,4],"limit":14},
    {"size":7,"start":16,"end":42,"star":4,"items":[25,7,6,39],"walls":[3,15,9,30,36,28,32,37,41,47,29],"limit":14},
    {"size":7,"start":9,"end":18,"star":43,"items":[24,0,42,22],"walls":[6,46,45,7,19,32,41,8,44,36,27],"limit":14},
    {"size":7,"start":48,"end":21,"star":3,"items":[30,42,40,44],"walls":[1,35,20,4,7,19,38,18,26,0,34],"limit":15},
    {"size":7,"start":35,"end":2,"star":21,"items":[10,7,32,13],"walls":[23,24,16,33,1,17,28,11,25,0,46],"limit":15},
    {"size":7,"start":28,"end":26,"star":48,"items":[0,1,5,31],"walls":[2,43,27,35,40,7,3,16,17,4,33],"limit":15},
    {"size":7,"start":41,"end":28,"star":1,"items":[23,44,40,0],"walls":[21,6,47,30,8,48,9,20,10,13,3],"limit":15},
    {"size":7,"start":14,"end":6,"star":31,"items":[15,41,39,12],"walls":[45,0,40,23,20,27,11,32,5,25,10],"limit":15},
    {"size":8,"start":20,"end":26,"star":33,"items":[43,39,3,32,2],"walls":[63,45,14,48,11,7,17,12,57,35,22,25],"limit":16},
    {"size":8,"start":29,"end":12,"star":24,"items":[23,15,21,56,5],"walls":[41,4,59,18,34,30,55,10,48,45,17,3],"limit":16},
    {"size":8,"start":2,"end":1,"star":5,"items":[46,10,17,49,23],"walls":[16,52,42,36,35,57,34,30,12,24,38,3],"limit":16},
    {"size":8,"start":47,"end":3,"star":12,"items":[42,2,56,23,9],"walls":[43,35,24,26,1,8,41,16,13,20,22,30],"limit":17},
    {"size":8,"start":62,"end":10,"star":0,"items":[4,39,26,58,19],"walls":[35,12,13,18,60,49,48,42,29,1,30,32],"limit":17},
    {"size":8,"start":61,"end":58,"star":55,"items":[34,60,30,8,44],"walls":[6,25,17,37,57,31,12,62,49,47,23,24],"limit":17},
    {"size":8,"start":62,"end":63,"star":45,"items":[50,24,7,26,8],"walls":[28,55,35,58,34,20,46,13,42,17,23,43],"limit":17},
    {"size":8,"start":21,"end":15,"star":26,"items":[55,0,1,41,23],"walls":[5,57,46,25,61,22,51,2,60,17,63,8],"limit":18},
    {"size":8,"start":0,"end":5,"star":57,"items":[30,21,27,53,48],"walls":[1,50,15,45,46,16,41,38,55,28,59,18],"limit":18},
    {"size":8,"start":44,"end":32,"star":57,"items":[40,10,45,3,7],"walls":[19,52,59,29,25,42,24,43,47,60,4,28],"limit":18},
    {"size":8,"start":60,"end":32,"star":21,"items":[54,56,33,0,50],"walls":[37,40,6,49,28,22,20,47,41,51,48,34],"limit":18},
    {"size":8,"start":38,"end":56,"star":62,"items":[35,34,57,53,1],"walls":[14,28,2,58,55,61,41,13,20,37,29],"limit":16},
    {"size":8,"start":47,"end":37,"star":59,"items":[2,34,1,31,43],"walls":[33,20,19,23,9,25,58,14,55,45,17],"limit":17},
    {"size":8,"start":57,"end":25,"star":45,"items":[53,7,15,26,58],"walls":[1,27,44,23,50,37,17,38,61,40,55],"limit":16},
    {"size":8,"start":52,"end":23,"star":27,"items":[6,37,14,3,38],"walls":[47,16,5,43,57,49,15,36,30,51,54],"limit":16}
  ];

  function traceRoute(index, moves) {
    const route = iceRoutes[index];
    if (!Number.isInteger(index) || !route || typeof moves !== 'string' || moves.length > route.limit) return null;
    const size = route.size || 5;
    let position = route.start;
    const visited = new Set([position]);
    const delivered = () => position === route.end && route.items.every(item => visited.has(item));
    for (const move of moves) {
      const step = { U: -size, D: size, L: -1, R: 1 }[move];
      if (!step || delivered()) return null;
      const from = position;
      while (true) {
        const next = position + step;
        if (next < 0 || next >= size * size || Math.abs(next % size - position % size) > 1 || route.walls.includes(next)) break;
        position = next;
        visited.add(position);
      }
      if (position === from) return null;
    }
    return { route, position, visited, delivered: delivered(), star: visited.has(route.star) };
  }

  function iceHint(index, moves) {
    const game = getSeasonalBakeryState();
    if (!game || index > (game.bakery.deliveries || 0) || state.hints < 1) return null;
    const queue = [moves];
    const seen = new Set();
    let direct = null;
    for (const path of queue) {
      const state = traceRoute(index, path);
      if (!state) continue;
      if (state.delivered) {
        direct ||= path[moves.length];
        if (state.star) {
          direct = path[moves.length];
          break;
        }
        continue;
      }
      const key = [state.position, state.star, ...state.route.items.map(n => state.visited.has(n))].join(':');
      if (seen.has(key) || path.length === state.route.limit) continue;
      seen.add(key);
      for (const dir of 'UDLR') queue.push(path + dir);
    }
    if (direct) {
      state.hints--;
      saveGame();
    }
    return direct;
  }

  function finishRoute(index, moves) {
    const game = getSeasonalBakeryState();
    const result = traceRoute(index, moves);
    if (!game || game.event.id !== 'newyear_2027' || !result?.delivered) return null;
    const b = game.bakery;
    const count = b.deliveries || 0;
    if (index > count) return null;
    const first = index === count;
    const field = index < 30 ? 'medals' : 'extraMedals';
    const bit = 1 << (index % 30);
    const bonus = result.star && !(b[field] & bit);
    if (!first && !bonus) return null;
    if (bonus) b[field] |= bit;
    const reward = creditMailMilestones(state, index + 1);
    if (first) {
      b.deliveries = count + 1;
      if (b.deliveries === 12) {
        state.crystalSince ||= Date.now();
        state.unlockedBranches ||= {};
        state.unlockedBranches[game.event.permanentUnlock.id] = true;
      }
    }
    saveGame(true);
    return { reward };
  }

  function tickSeasonalBakery(dtSec, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || !ev.winterBakery || !state) return null;
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 10) : 0;
    if (dt <= 0) return null;

    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const cfg = ev.winterBakery;
    const b = ep.bakery;
    const nodeMap = {};
    for (const n of cfg.nodes) nodeMap[n.id] = n;
    const rawSet = new Set(cfg.rawResources || []);

    // 1. Floor 1 raw production -> central hub
    for (const nDef of cfg.nodes) {
      if (nDef.floor !== 1) continue;
      const ns = b.nodes[nDef.id];
      if (!ns || !ns.unlocked) continue;
      const lvlMult = 1 + (ns.level - 1) * 0.35;
      const cycles = (dt / Math.max(0.5, nDef.cycleSec)) * lvlMult;
      const prod = ns.progress + cycles;
      const whole = Math.floor(prod);
      ns.progress = prod - whole;
      if (whole > 0) {
        const gained = whole * (nDef.baseRate || 1);
        b.hub[nDef.id] = (b.hub[nDef.id] || 0) + gained;
        ns.totalCrafted = (ns.totalCrafted || 0) + whole;
        b.snowflakes += whole * (nDef.snowflakeReward || 1);
      }
    }

    // 2. Proportional hub distribution to consumer input buffers
    distributeHubResources(b, cfg);

    // 3. Floor 2..4 crafted nodes (pull non-raw ingredients from upstream outBuf into inputBuf)
    for (const floor of [2, 3, 4]) {
      for (const nDef of cfg.nodes) {
        if (nDef.floor !== floor) continue;
        const ns = b.nodes[nDef.id];
        if (!ns || !ns.unlocked) continue;
        const recipe = nDef.recipe || {};
        const reqEntries = Object.entries(recipe);
        const cap = nDef.bufCap || 20;

        // Legacy compatibility: move any crafted output remaining in outBuf to Winter Plaza (hub)
        if (nDef.floor < 4 && ns.outBuf > 0) {
          b.hub[nDef.id] = (b.hub[nDef.id] || 0) + ns.outBuf;
          ns.outBuf = 0;
        }
        // Move any upstream non-raw output into hub and dispatch only non-raw resources
        let movedCrafted = false;
        for (const [reqId] of reqEntries) {
          if (rawSet.has(reqId)) continue;
          const up = b.nodes[reqId];
          if (up && up.outBuf > 0) {
            b.hub[reqId] = (b.hub[reqId] || 0) + up.outBuf;
            up.outBuf = 0;
            movedCrafted = true;
          }
        }
        if (movedCrafted || reqEntries.some(([rid]) => !rawSet.has(rid) && (b.hub[rid] || 0) > 0)) {
          for (const [reqId] of reqEntries) {
            if (rawSet.has(reqId)) continue;
            const pool = b.hub[reqId] || 0;
            if (pool <= 0) continue;
            const room = Math.max(0, cap - (ns.inputBuf[reqId] || 0));
            const give = Math.min(pool, room);
            ns.inputBuf[reqId] = (ns.inputBuf[reqId] || 0) + give;
            b.hub[reqId] = Math.max(0, pool - give);
          }
        }

        // Check if ingredients are available to run a craft cycle
        const hasInputs = reqEntries.every(([reqId, qty]) => (ns.inputBuf[reqId] || 0) >= qty);
        if (!hasInputs) continue;

        const lvlMult = 1 + (ns.level - 1) * 0.3;
        ns.progress += (dt / Math.max(0.5, nDef.cycleSec)) * lvlMult;
        while (ns.progress >= 1) {
          const canCraft = reqEntries.every(([reqId, qty]) => (ns.inputBuf[reqId] || 0) >= qty);
          if (!canCraft) { ns.progress = 0.999; break; }
          ns.progress -= 1;
          for (const [reqId, qty] of reqEntries) {
            ns.inputBuf[reqId] = Math.max(0, (ns.inputBuf[reqId] || 0) - qty);
          }
          if (nDef.floor < 4) {
            b.hub[nDef.id] = (b.hub[nDef.id] || 0) + 1;
          } else {
            ns.outBuf = (ns.outBuf || 0) + 1;
          }
          ns.totalCrafted = (ns.totalCrafted || 0) + 1;
          b.snowflakes += (nDef.snowflakeReward || 1);

          if (nDef.isFinale && !b.completedFinale) {
            b.completedFinale = true;
            if (ev.permanentUnlock && ev.permanentUnlock.id) {
              if (!state.unlockedBranches || typeof state.unlockedBranches !== "object") {
                state.unlockedBranches = {};
              }
              state.unlockedBranches[ev.permanentUnlock.id] = true;
              trackEvent("seasonal_finale_complete", { event_id: ev.id, branch: ev.permanentUnlock.id, preview: Boolean(ev.isPreview) });
            }
            playSfx("milestone");
            saveGame(true);
            notify("rebuild");
          }
        }
      }
    }
    return b;
  }

  function getSeasonalBakeryState(dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || !ev.winterBakery || !state) return null;
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const cfg = ev.winterBakery;
    const b = ep.bakery;
    const routes = cfg.hubRoutes || {};
    const sharesByRes = {};
    const flowPerMin = {};
    const rawRatePerMin = {};
    for (const rId of (cfg.rawResources || [])) {
      const rDef = cfg.nodes.find(x => x.id === rId);
      const rNs = b.nodes[rId];
      const lvlMult = rNs && rNs.unlocked ? (1 + (rNs.level - 1) * 0.35) : 0;
      const rateMin = rDef ? (60 / Math.max(0.5, rDef.cycleSec)) * (rDef.baseRate || 1) * lvlMult : 0;
      rawRatePerMin[rId] = rateMin;
      const norm = getNormalizedDistShares(b, cfg, rId);
      sharesByRes[rId] = norm;
      flowPerMin[rId] = {};
      for (const tid of (routes[rId] || [])) {
        flowPerMin[rId][tid] = Math.round(rateMin * (norm.shares[tid] || 0) * 10) / 10;
      }
    }
    return {
      event: ev,
      config: cfg,
      bakery: b,
      sharesByRes,
      flowPerMin,
      rawRatePerMin,
      permanentUnlocked: Boolean(ev.permanentUnlock && isBranchUnlocked(ev.permanentUnlock.id))
    };
  }

  function setSeasonalDistWeight(eventId, resId, targetId, value, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || ev.id !== eventId || !ev.winterBakery) return { ok: false, reason: "event_inactive" };
    const targets = (ev.winterBakery.hubRoutes && ev.winterBakery.hubRoutes[resId]) || [];
    if (!targets.includes(targetId)) return { ok: false, reason: "invalid_route" };
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(Number(value)) ? Number(value) : 0)));
    ep.bakery.distWeights[resId][targetId] = clamped;
    saveGame(false);
    return { ok: true, value: clamped, norm: getNormalizedDistShares(ep.bakery, ev.winterBakery, resId) };
  }

  function applySeasonalDistPreset(eventId, preset, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || ev.id !== eventId || !ev.winterBakery) return { ok: false, reason: "event_inactive" };
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const cfg = ev.winterBakery;
    const src = preset === "top" ? (cfg.topPresetWeights || cfg.defaultWeights) : cfg.defaultWeights;
    for (const [resId, targets] of Object.entries(cfg.hubRoutes || {})) {
      ep.bakery.distWeights[resId] = {};
      for (const tid of targets) {
        ep.bakery.distWeights[resId][tid] = (src && src[resId] && Number.isFinite(src[resId][tid])) ? src[resId][tid] : 33;
      }
    }
    saveGame(false);
    return { ok: true, preset };
  }

  function unlockSeasonalBakeryNode(eventId, nodeId, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || ev.id !== eventId || !ev.winterBakery) return { ok: false, reason: "event_inactive" };
    const nDef = ev.winterBakery.nodes.find(x => x.id === nodeId);
    if (!nDef) return { ok: false, reason: "unknown_node" };
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const ns = ep.bakery.nodes[nodeId];
    if (ns.unlocked) return { ok: false, reason: "already_unlocked" };
    const cost = Math.max(0, Math.floor(nDef.unlockCost || 0));
    if (ep.bakery.snowflakes < cost) return { ok: false, reason: "no_snowflakes" };
    ep.bakery.snowflakes -= cost;
    ns.unlocked = true;
    ns.level = 1;
    playSfx("unlock");
    saveGame(true);
    return { ok: true, nodeId, cost };
  }

  function upgradeSeasonalBakeryNode(eventId, nodeId, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || ev.id !== eventId || !ev.winterBakery) return { ok: false, reason: "event_inactive" };
    const nDef = ev.winterBakery.nodes.find(x => x.id === nodeId);
    if (!nDef) return { ok: false, reason: "unknown_node" };
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const ns = ep.bakery.nodes[nodeId];
    if (!ns.unlocked) return { ok: false, reason: "locked" };
    const cost = Math.max(1, Math.round((nDef.upgradeBaseCost || 45) * Math.pow(1.65, ns.level - 1)));
    if (ep.bakery.snowflakes < cost) return { ok: false, reason: "no_snowflakes" };
    ep.bakery.snowflakes -= cost;
    ns.level += 1;
    playSfx("upgrade");
    saveGame(true);
    return { ok: true, nodeId, level: ns.level, cost };
  }

  function collectSeasonalBakeryNode(eventId, nodeId, dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || ev.id !== eventId || !ev.winterBakery) return { ok: false, reason: "event_inactive" };
    const nDef = ev.winterBakery.nodes.find(x => x.id === nodeId);
    if (!nDef) return { ok: false, reason: "unknown_node" };
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const ns = ep.bakery.nodes[nodeId];
    if (!ns.unlocked) return { ok: false, reason: "locked" };
    if (nDef.floor === 1) {
      ep.bakery.hub[nDef.id] = (ep.bakery.hub[nDef.id] || 0) + 1;
      ep.bakery.snowflakes += 1;
      distributeHubResources(ep.bakery, ev.winterBakery);
      playSfx("tap");
      saveGame(false);
      return { ok: true, nodeId, snowflakes: 1 };
    }
    if (nDef.floor === 2 || nDef.floor === 3) {
      return { ok: false, reason: "auto_to_plaza" };
    }
    if (ns.outBuf >= 1) {
      const bonus = Math.max(1, nDef.snowflakeReward || 1) * Math.floor(ns.outBuf);
      ep.bakery.snowflakes += bonus;
      // Keep crafted items for upstream consumption if floor < 4
      if (nDef.floor === 4) ns.outBuf = 0;
      playSfx("sell");
      saveGame(false);
      return { ok: true, nodeId, snowflakes: bonus };
    }
    return { ok: false, reason: "empty" };
  }

  function getSeasonalEventState(dayKey = getTodayKey()) {
    const ev = getActiveSeasonalEvent(dayKey);
    if (!ev || !state) return null;
    const ep = ensureSeasonalEventProgress(ev, dayKey);
    const pCoins = Math.max(0, Math.floor((state.totalEarned || 0) - ep.baseline.totalEarned));
    const pTaps = Math.max(0, Math.floor(((state.stats && state.stats.taps) || 0) - ep.baseline.taps));
    const pOrders = Math.max(0, Math.floor(((state.stats && state.stats.ordersDone) || 0) - ep.baseline.ordersDone));
    const progressByKind = { coins: pCoins, taps: pTaps, orders: pOrders };
    const rewardsList = Array.isArray(ev.rewards) ? ev.rewards : [];
    const items = rewardsList.map(r => {
      const target = Math.max(1, Math.floor(r.target || 1));
      const prog = progressByKind[r.kind] || 0;
      return {
        id: r.id,
        kind: r.kind,
        target,
        progress: prog,
        rewardCoins: Math.max(0, Math.floor(r.rewardCoins || 0)),
        boostIncomeSec: Math.max(0, Math.floor(r.boostIncomeSec || 0)),
        label: r.label || {},
        done: prog >= target,
        claimed: Boolean(ep.claimed[r.id])
      };
    });
    const allDone = items.length > 0 && items.every(x => x.done);
    const allClaimed = items.length > 0 && items.every(x => x.claimed);
    const acb = ev.allCompleteBonus || { paws: 0, boostIncomeSec: 0 };
    return {
      event: ev,
      isPreview: Boolean(ev.isPreview),
      items,
      allDone,
      allClaimed,
      allBonusClaimed: Boolean(ep.allBonusClaimed),
      allCompleteBonus: {
        paws: Math.max(0, Math.floor(acb.paws || 0)),
        boostIncomeSec: Math.max(0, Math.floor(acb.boostIncomeSec || 0))
      },
      permanentUnlocked: Boolean(ev.permanentUnlock && isBranchUnlocked(ev.permanentUnlock.id)),
      hasUnclaimed: items.some(x => x.done && !x.claimed) || (allClaimed && !ep.allBonusClaimed)
    };
  }

  function claimSeasonalEventGoal(eventId, goalId, dayKey = getTodayKey()) {
    const es = getSeasonalEventState(dayKey);
    if (!es || es.event.id !== eventId) return { ok: false, reason: "event_inactive" };
    const ep = state.eventProgress[eventId];
    if (goalId === "bonus") {
      if (!es.allClaimed) return { ok: false, reason: "not_done" };
      if (ep.allBonusClaimed) return { ok: false, reason: "already_claimed" };
      ep.allBonusClaimed = true;
      const paws = es.allCompleteBonus.paws || 0;
      const boostSec = es.allCompleteBonus.boostIncomeSec || 0;
      if (paws > 0) addGoldenPaws(paws);
      if (boostSec > 0) {
        const now = Date.now();
        state.activeBoosts.incomeUntil = Math.max(state.activeBoosts.incomeUntil || now, now) + boostSec * 1000;
      }
      trackEvent("seasonal_event_claim", { event_id: eventId, goal_id: "bonus", preview: es.isPreview });
      playSfx("milestone");
      saveGame(true);
      notify("rebuild");
      return { ok: true, id: "bonus", paws, boostIncomeSec: boostSec };
    }
    const item = es.items.find(x => x.id === goalId);
    if (!item) return { ok: false, reason: "unknown" };
    if (item.claimed) return { ok: false, reason: "already_claimed" };
    if (!item.done) return { ok: false, reason: "not_done" };
    ep.claimed[goalId] = true;
    if (item.rewardCoins > 0) addCoins(item.rewardCoins);
    if (item.boostIncomeSec > 0) {
      const now = Date.now();
      state.activeBoosts.incomeUntil = Math.max(state.activeBoosts.incomeUntil || now, now) + item.boostIncomeSec * 1000;
    }
    trackEvent("seasonal_event_claim", { event_id: eventId, goal_id: goalId, preview: es.isPreview });
    playSfx("milestone");
    saveGame(true);
    notify("rebuild");
    return { ok: true, id: goalId, coins: item.rewardCoins, boostIncomeSec: item.boostIncomeSec };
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
    if (r.paws) { state.goldenPaws += r.paws * m; state.totalGoldenPaws += r.paws * m; maybeSubmitScore(); }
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
  function trackEvent(name, props) {
    try { notify("track", { name, props: props || {} }); } catch (_) {}
  }

  function boot() {
    state = loadLocal();
    ensureOrders();
    // Offline income calculation (includes T2-T4 net economy; blocks clock-rollback farming)
    offlineAwarded = false;
    applyOfflineEarnings(Date.now());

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

    if (state && state.totalGoldenPaws > 0) {
      maybeSubmitScore(false);
    }
    if (!hourlyLeaderboardTimer) {
      hourlyLeaderboardTimer = setInterval(() => {
        if (!state) return;
        const isTg = sdk && typeof sdk.getPlatform === "function" && sdk.getPlatform() === "telegram";
        if (isTg && state.totalGoldenPaws > 0) {
          Promise.resolve(maybeSubmitScore(true)).finally(() => {
            notify("leaderboard_refresh");
          });
        } else if (isTg) {
          notify("leaderboard_refresh");
        }
      }, LEADERBOARD_HOURLY_MS);
    }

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
    setCloudLock,
    saveGame,
    applyRemoteSave,
    addGoldenPaws,
    processReferral,
    grantPurchase,
    applyGrants,
    syncGrants,
    syncCommunity, club,
    ackProcessedGrants,
    maybeSubmitScore,
    getLastScoreSubmitAt: () => lastScoreSubmitAt,
    setPaused,
    playSfx, syncMusic,
    getRotatingEvent,
    getActiveSeasonalEvent,
    getSeasonalEventState,
    claimSeasonalEventGoal,
    getSeasonalBakeryState,
    selectTheme, themes, harvestCrystals, get crystalPeriod() { return cycle(); }, phases, improveStage, pets, selectPet, coats, selectCoat, recipeFor, zoneName, addHints, buyHints,
    traceRoute, finishRoute, iceHint, iceRouteCount: iceRoutes.length,
    tickSeasonalBakery,
    setSeasonalDistWeight,
    applySeasonalDistPreset,
    unlockSeasonalBakeryNode,
    upgradeSeasonalBakeryNode,
    collectSeasonalBakeryNode,
    isBranchUnlocked,
    resetEventState,
    getMilestoneInfo,
    getLabCost,
    getHelperRecruitCount,
    getHelperRecruitCost,
    getZoneUnitPrice,
    
    getZoneCycleTime,
    calcUpgradeCost,
    ensureOrders,
    hasReq,
    getReserveFor, availableStock, orderReserve,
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
    buyPawBoost,
    getTalentCost,
    getPawMultiplier,
    pawProgress,
    claimMapEvent,
    canShowInterstitial,
    getDailyQuests,
    claimDailyQuest,
    migrateState,
    exportSaveCode,
    parseSaveCode,
    importSaveCode,
    consumeCorruptRecovered,
    triggerShopHighlight,
    markShopHighlightSeen,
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
