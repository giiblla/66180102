const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const RealDate = Date;

function createCore({ now = 1_800_000_000_000, save = null } = {}) {
  let clock = now;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const storage = new Map();
  if (save) storage.set("paws_patches_save_v8", JSON.stringify(save));
  const factories = {};
  const cloudCalls = [];
  const scoreCalls = [];
  const win = {
    GameModules: { register(name, factory) { factories[name] = factory; } },
    addEventListener() {}
  };
  const sandbox = {
    window: win,
    Date: FakeDate,
    console,
    localStorage: {
      getItem(k) { return storage.has(k) ? storage.get(k) : null; },
      setItem(k, v) { storage.set(k, String(v)); },
      removeItem(k) { storage.delete(k); }
    },
    document: { hidden: false, addEventListener() {} },
    requestAnimationFrame() { return 1; },
    setInterval() { return 1; },
    setTimeout() { return 1; }
  };
  const ctx = vm.createContext(sandbox);
  for (const f of ["js/data.js", "js/core.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  }
  const data = factories.data();
  const sdkStub = {
    saveCloud(state, force) { cloudCalls.push({ force: Boolean(force), state: JSON.parse(JSON.stringify(state)) }); return Promise.resolve({ written: true }); },
    submitScores(paws) { scoreCalls.push(paws); return Promise.resolve({ ok: true }); }
  };
  const i18nStub = { t: (k) => k, getLang: () => "ru" };
  const GM = {
    get(name) {
      if (name === "data") return data;
      if (name === "sdk") return sdkStub;
      if (name === "i18n") return i18nStub;
      return null;
    },
    log() {}
  };
  const core = factories.core(GM);
  core.boot();
  return { core, data, sdkStub, clock: { get value() { return clock; }, set value(v) { clock = v; } }, cloudCalls, scoreCalls, storage };
}

test("milestone info reports MAX after the last milestone", () => {
  const { core, data } = createCore();
  const top = data.MILESTONES[data.MILESTONES.length - 1];
  const atTop = core.getMilestoneInfo(top);
  assert.equal(atTop.stars, data.MILESTONES.length);
  assert.equal(atTop.maxed, true);
  assert.equal(atTop.next, null);

  const above = core.getMilestoneInfo(top + 250);
  assert.equal(above.maxed, true);
  assert.equal(above.next, null);

  const before = core.getMilestoneInfo(top - 1);
  assert.equal(before.maxed, false);
  assert.equal(before.next, top);
});

test("expired VIP order cannot be completed and is replaced by ensureOrders", () => {
  const { core, data } = createCore();
  const s = core.state;
  const oldVip = s.vipOrder;
  oldVip.expiresAt = Date.now() - 1;
  s.stock.wheat = 10;
  const before = { coins: s.coins, done: s.stats.ordersDone, stock: s.stock.wheat };

  assert.equal(core.completeOrder(null, true), false);
  assert.notEqual(s.vipOrder, oldVip);
  assert.ok(s.vipOrder.expiresAt > Date.now());
  assert.equal(s.coins, before.coins);
  assert.equal(s.stats.ordersDone, before.done);
  assert.equal(s.stock.wheat, before.stock);
  assert.ok(core.getZoneUnitPrice(data.getZone("wheat")) > 0);
});

test("VIP refresh workflow creates a fresh order", () => {
  const { core } = createCore();
  const s = core.state;
  const first = s.vipOrder;
  s.vipOrder = null;
  core.ensureOrders();
  assert.ok(s.vipOrder);
  assert.notEqual(s.vipOrder, first);
  assert.equal(s.orders.length, 3);
});

test("load migration removes invalid and duplicate helper assignments", () => {
  const { core } = createCore({
    save: {
      updatedAt: Date.now(),
      ownedHelpers: { milo: 1, luna: 2, ghost: 5, bad: -1 },
      assignedHelpers: { wheat: "milo", milk: "milo", fish: "luna", cheese: "ghost", cake: "bad" }
    }
  });
  const s = core.state;
  assert.deepEqual(JSON.parse(JSON.stringify(s.ownedHelpers)), { milo: 1, luna: 2 });
  // Only wheat is unlocked by default; duplicate milo and locked-zone luna are dropped.
  assert.deepEqual(JSON.parse(JSON.stringify(s.assignedHelpers)), { wheat: "milo" });
});

test("saveGame writes local storage and forwards explicit cloud force flag", () => {
  const { core, cloudCalls, storage } = createCore();
  core.state.coins = 1234;
  core.saveGame(true);
  assert.equal(JSON.parse(storage.get("paws_patches_save_v8")).coins, 1234);
  assert.equal(cloudCalls.length, 1);
  assert.equal(cloudCalls[0].force, true);
  assert.equal(cloudCalls[0].state.coins, 1234);
});

test("server grants are applied exactly once and survive reload deduplication", () => {
  const { core, cloudCalls, storage } = createCore();
  const s = core.state;
  const grants = [
    { chargeId: "tg_paw10", productId: "paws_10", ts: 1 },
    { chargeId: "tg_starter", productId: "starter_pack", ts: 2 },
    { chargeId: "tg_noads", productId: "no_ads", ts: 3 },
    { chargeId: "tg_unknown", productId: "bogus", ts: 4 },
    { productId: "paws_10", ts: 5 }
  ];
  const coins0 = s.coins;
  assert.equal(core.applyGrants(grants), 3);
  assert.equal(s.goldenPaws, 30);
  assert.equal(s.coins, coins0 + 25000);
  assert.equal(s.noAds, true);
  assert.ok(cloudCalls.some(c => c.force === true));
  // Re-delivery of the same grants must be a no-op.
  const snapshot = JSON.stringify({ g: s.goldenPaws, c: s.coins, n: s.noAds });
  assert.equal(core.applyGrants(grants), 0);
  assert.equal(JSON.stringify({ g: s.goldenPaws, c: s.coins, n: s.noAds }), snapshot);
  // Duplicate no_ads purchase is consumed without price/effect duplication.
  assert.equal(core.applyGrants([{ chargeId: "tg_noads2", productId: "no_ads", ts: 9 }]), 0);
  assert.equal(s.noAds, true);
  // State persisted for reload.
  const saved = JSON.parse(storage.get("paws_patches_save_v8") || "{}");
  assert.ok(saved.processedGrants, "expected persisted processedGrants");
  // Fresh instance loaded with the saved state treats the same grants as already applied.
  const reloaded = createCore({ save: saved });
  assert.equal(reloaded.core.applyGrants(grants), 0);
  assert.equal(reloaded.core.state.goldenPaws, s.goldenPaws);
});

test("applying grants does not mutate state without valid grants array", () => {
  const { core } = createCore();
  const before = core.state.goldenPaws;
  assert.equal(core.applyGrants(null), 0);
  assert.equal(core.applyGrants([null, {}, { chargeId: "", productId: "paws_10" }]), 0);
  assert.equal(core.state.goldenPaws, before);
});

test("cloudLock prevents cloud writes until released while keeping localStorage updated", () => {
  const { core, cloudCalls, storage } = createCore();
  core.setCloudLock(true);
  core.state.coins = 500;
  core.saveGame(true);
  assert.equal(cloudCalls.length, 0);
  assert.equal(JSON.parse(storage.get("paws_patches_save_v8")).coins, 500);
  core.setCloudLock(false);
  core.saveGame(true);
  assert.equal(cloudCalls.length, 1);
});

test("duplicate no_ads grant is recorded in processedGrants for server ack", () => {
  const { core } = createCore();
  assert.equal(core.applyGrants([{ chargeId: "na_1", productId: "no_ads", ts: 1 }]), 1);
  assert.equal(core.applyGrants([{ chargeId: "na_2", productId: "no_ads", ts: 2 }]), 0);
  assert.ok(core.state.processedGrants.na_1);
  assert.ok(core.state.processedGrants.na_2);
});

test("migrateState clamps tech and talents to max levels", () => {
  const { core, data } = createCore({
    save: {
      updatedAt: Date.now(),
      tech: { drip: 99, gold: -5 },
      talents: { paw_discount: 99, paw_auto: 10 }
    }
  });
  assert.equal(core.state.tech.drip, data.TECHS.find(t => t.id === "drip").max);
  assert.equal(core.state.tech.gold, undefined);
  assert.equal(core.state.talents.paw_discount, data.TALENTS.find(t => t.id === "paw_discount").max);
  assert.equal(core.state.talents.paw_auto, 1);
});

test("VIP order payout includes logis and paw_orders multipliers", () => {
  const { core, data } = createCore();
  const s = core.state;
  s.tech.logis = 2; // +40%
  s.talents.paw_orders = 2; // +50% -> total 1.9x
  s.vipOrder = null;
  core.ensureOrders();
  const z = data.getZone(s.vipOrder.zoneId);
  const expected = Math.round(core.getZoneUnitPrice(z) * 2 * 3.5 * 1.9);
  assert.equal(s.vipOrder.pay, expected);
});

test("offline income blocks clock-rollback farming and counts T2-T4 net economy", () => {
  const baseNow = 1_800_000_000_000;
  // Clock rollback: updatedAt in past, maxSeenAt in future -> no offline reward
  const rolled = createCore({
    now: baseNow,
    save: { updatedAt: baseNow - 3600_000, maxSeenAt: baseNow + 7200_000, coins: 100 }
  });
  assert.equal(rolled.core.state.coins, 100);

  // Normal forward gap with unlocked milk + cheese (autoSell on)
  const fwd = createCore({
    now: baseNow,
    save: {
      updatedAt: baseNow - 3600_000,
      maxSeenAt: baseNow - 3600_000,
      coins: 0,
      zones: {
        wheat: { unlocked: true, level: 1, progress: 0, isWorking: false },
        milk: { unlocked: true, level: 10, progress: 0, isWorking: false },
        cheese: { unlocked: true, level: 5, progress: 0, isWorking: false }
      },
      autoSell: { wheat: true, milk: true, cheese: true }
    }
  });
  assert.ok(fwd.core.state.coins > 100);
});

test("score submission is throttled to at most once every 30 seconds", () => {
  const env = createCore();
  env.core.boot();
  env.core.grantPurchase("paws_10");
  env.core.grantPurchase("paws_50");
  env.core.grantPurchase("starter_pack");
  assert.equal(env.scoreCalls.length, 1);
  assert.equal(env.scoreCalls[0], 10);
});

test("processReferral validates start_param, blocks self-referral, and is idempotent", () => {
  const env = createCore();
  env.core.boot();

  assert.equal(env.core.processReferral("", "777").reason, "invalid_param");
  assert.equal(env.core.processReferral("bad_123", "777").reason, "invalid_param");
  assert.equal(env.core.processReferral("ref_<script>", "777").reason, "invalid_param");
  assert.equal(env.core.processReferral("ref_" + "a".repeat(40), "777").reason, "invalid_param");
  assert.equal(env.core.processReferral("ref_777", "777").reason, "self_referral");
  assert.equal(env.core.state.goldenPaws, 0);

  const ok = env.core.processReferral("ref_12345", "777");
  assert.equal(ok.ok, true);
  assert.equal(ok.referrerId, "12345");
  assert.equal(ok.paws, 3);
  assert.equal(env.core.state.goldenPaws, 3);
  assert.equal(env.core.state.totalGoldenPaws, 3);
  assert.equal(env.core.state.referrerId, "12345");
  assert.equal(env.core.state.referralBonusClaimed, true);

  // Repeat call must NOT grant again
  const dup = env.core.processReferral("ref_99999", "777");
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, "already_claimed");
  assert.equal(env.core.state.goldenPaws, 3);
  assert.equal(env.core.state.referrerId, "12345");
});

test("canShowInterstitial respects soft start and noAds", () => {
  const env = createCore();
  env.core.boot();
  assert.equal(env.core.canShowInterstitial(), false);

  env.core.state.prestigeCount = 1;
  assert.equal(env.core.canShowInterstitial(), true);

  env.core.state.noAds = true;
  assert.equal(env.core.canShowInterstitial(), false);
});

test("dailyQuests migrates old save without dailyQuests and tracks from baseline", () => {
  const env = createCore({
    save: {
      updatedAt: 1_800_000_000_000,
      coins: 500,
      totalEarned: 2500,
      stats: { taps: 40, ordersDone: 5 }
    }
  });
  const q = env.core.getDailyQuests();
  assert.ok(q);
  assert.equal(q.items.length, 3);
  for (const item of q.items) {
    assert.equal(item.progress, 0);
    assert.equal(item.done, false);
    assert.equal(item.claimed, false);
  }
  assert.equal(q.weeklyCompletedDays, 0);
  assert.equal(q.allBonusClaimed, false);
});

test("dailyQuests pays rewards once, prevents repeat claims, and handles daily bonus", () => {
  const env = createCore();
  const s = env.core.state;
  const q0 = env.core.getDailyQuests();
  const coinsTarget = q0.items.find(x => x.id === "coins").target;
  const tapsTarget = q0.items.find(x => x.id === "taps").target;
  const ordersTarget = q0.items.find(x => x.id === "orders").target;
  const coinsReward = q0.items.find(x => x.id === "coins").rewardCoins;

  assert.equal(env.core.claimDailyQuest("coins").ok, false);
  assert.equal(env.core.claimDailyQuest("bonus").ok, false);

  s.totalEarned += coinsTarget;
  s.stats.taps += tapsTarget;
  s.stats.ordersDone += ordersTarget;

  const beforeCoins = s.coins;
  const c1 = env.core.claimDailyQuest("coins");
  assert.equal(c1.ok, true);
  assert.equal(c1.coins, coinsReward);
  assert.equal(s.coins, beforeCoins + coinsReward);

  // Repeat claim must be rejected and pay nothing
  const c1Dup = env.core.claimDailyQuest("coins");
  assert.equal(c1Dup.ok, false);
  assert.equal(c1Dup.reason, "already_claimed");
  assert.equal(s.coins, beforeCoins + coinsReward);

  assert.equal(env.core.claimDailyQuest("taps").ok, true);
  assert.equal(env.core.claimDailyQuest("orders").ok, true);

  const bonus = env.core.claimDailyQuest("bonus");
  assert.equal(bonus.ok, true);
  assert.equal(bonus.weeklyCompletedDays, 1);
  assert.ok(bonus.coins >= 300);

  const bonusDup = env.core.claimDailyQuest("bonus");
  assert.equal(bonusDup.ok, false);
  assert.equal(bonusDup.reason, "already_claimed");
});

test("dailyQuests resets on next day and ignores clock rollback", () => {
  const DAY = 86_400_000;
  const env = createCore({ now: 1_800_000_000_000 });
  const s = env.core.state;
  const day1 = env.core.getDailyQuests();
  const coinsTarget1 = day1.items.find(x => x.id === "coins").target;

  s.totalEarned += coinsTarget1;
  assert.equal(env.core.claimDailyQuest("coins").ok, true);

  // Advance clock +1 day -> must reset claimed & update dayKey/baseline
  env.clock.value += DAY;
  const day2 = env.core.getDailyQuests();
  assert.ok(day2.dayKey > day1.dayKey);
  assert.equal(day2.items.find(x => x.id === "coins").claimed, false);
  assert.equal(day2.items.find(x => x.id === "coins").progress, 0);

  // Roll clock back -1 day -> must NOT reset or allow re-farming
  const coinsTarget2 = day2.items.find(x => x.id === "coins").target;
  s.totalEarned += coinsTarget2;
  assert.equal(env.core.claimDailyQuest("coins").ok, true);

  env.clock.value -= DAY;
  const rolledBack = env.core.getDailyQuests();
  assert.equal(rolledBack.dayKey, day2.dayKey);
  assert.equal(rolledBack.items.find(x => x.id === "coins").claimed, true);
  const refarm = env.core.claimDailyQuest("coins");
  assert.equal(refarm.ok, false);
  assert.equal(refarm.reason, "already_claimed");
});

test("dailyQuests grants +2 Golden Paws on the 7th completed day", () => {
  const DAY = 86_400_000;
  const env = createCore({ now: 1_800_000_000_000 });
  const s = env.core.state;
  s.dailyQuests.weeklyCompletedDays = 6;

  const q = env.core.getDailyQuests();
  assert.equal(q.bonusPaws, 2);
  s.totalEarned += q.items.find(x => x.id === "coins").target;
  s.stats.taps += q.items.find(x => x.id === "taps").target;
  s.stats.ordersDone += q.items.find(x => x.id === "orders").target;
  assert.equal(env.core.claimDailyQuest("coins").ok, true);
  assert.equal(env.core.claimDailyQuest("taps").ok, true);
  assert.equal(env.core.claimDailyQuest("orders").ok, true);

  const bonus = env.core.claimDailyQuest("bonus");
  assert.equal(bonus.ok, true);
  assert.equal(bonus.paws, 2);
  assert.equal(bonus.weeklyCompletedDays, 0);
  assert.equal(s.goldenPaws, 2);
  assert.equal(s.totalGoldenPaws, 2);

  // Next day weekly streak starts fresh at 0/7
  env.clock.value += DAY;
  const next = env.core.getDailyQuests();
  assert.equal(next.weeklyCompletedDays, 0);
  assert.equal(next.bonusPaws, 0);
});

test("H1: starter_pack grants 25K coins and 20 Golden Paws", () => {
  const env = createCore();
  const beforeCoins = env.core.state.coins;
  assert.equal(env.core.grantPurchase("starter_pack"), true);
  assert.equal(env.core.state.coins, beforeCoins + 25000);
  assert.equal(env.core.state.goldenPaws, 20);
  assert.equal(env.core.state.totalGoldenPaws, 20);

  // The real Telegram Stars purchase path goes through applyGrants(), not
  // grantPurchase() (which is only used by the debug/demo flow). Both must match
  // the Worker description and the shop UI: 25,000 coins + 20 Golden Paws.
  const paid = createCore();
  const paidCoins = paid.core.state.coins;
  assert.equal(paid.core.applyGrants([{ chargeId: "tg_starter_paid", productId: "starter_pack", ts: 1 }]), 1);
  assert.equal(paid.core.state.coins, paidCoins + 25000);
  assert.equal(paid.core.state.goldenPaws, 20);
  assert.equal(paid.core.state.totalGoldenPaws, 20);
});

test("syncGrants acks a paid grant only after CloudStorage confirms the save", async () => {
  const { core, sdkStub } = createCore();
  let releaseCloudSave;
  let cloudSaveCalls = 0;
  sdkStub.saveCloud = () => {
    cloudSaveCalls++;
    return new Promise((resolve) => { releaseCloudSave = resolve; });
  };
  const ackCalls = [];
  sdkStub.claimGrants = async () => ({
    ok: true,
    grants: [{ chargeId: "tg_paid_1", productId: "paws_10", ts: 1 }]
  });
  sdkStub.ackGrants = async (ids) => {
    ackCalls.push(ids.slice());
    return { ok: true, acked: ids.length };
  };

  const sync = core.syncGrants();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(core.state.goldenPaws, 10);
  assert.ok(cloudSaveCalls >= 1, "expected a forced cloud save before ack");
  assert.equal(ackCalls.length, 0, "must not ack while the cloud save is still in flight");

  releaseCloudSave({ written: true });
  const res = await sync;
  assert.equal(res.ok, true);
  assert.equal(res.applied, 1);
  assert.equal(res.acked, 1);
  assert.deepEqual(ackCalls, [["tg_paid_1"]]);
});

test("syncGrants keeps the server grant unacked when the cloud save fails", async () => {
  const { core, sdkStub } = createCore();
  sdkStub.saveCloud = async () => ({ written: false, reason: "part_write_failed" });
  const ackCalls = [];
  sdkStub.claimGrants = async () => ({
    ok: true,
    grants: [{ chargeId: "tg_paid_2", productId: "paws_50", ts: 1 }]
  });
  sdkStub.ackGrants = async (ids) => {
    ackCalls.push(ids.slice());
    return { ok: true };
  };

  const res = await core.syncGrants();
  assert.equal(res.ok, true);
  assert.equal(res.applied, 1);
  assert.equal(core.state.goldenPaws, 50);
  assert.equal(core.state.processedGrants.tg_paid_2 > 0, true);
  assert.equal(ackCalls.length, 0, "server must keep the grant for a later retry");
});

test("H2/H5: shopHighlight triggers on first prestige and progress, clears once seen", () => {
  const env = createCore();
  const s = env.core.state;
  assert.equal(s.shopHighlight, false);

  env.core.triggerShopHighlight("quest", false);
  assert.equal(s.shopHighlight, true);
  assert.equal(s.shopHighlightReason, "quest");

  env.core.markShopHighlightSeen();
  assert.equal(s.shopHighlight, false);
  assert.equal(s.shopHighlightSeen, true);

  // Repeat progress trigger must NOT re-highlight once seen
  env.core.triggerShopHighlight("zone", false);
  assert.equal(s.shopHighlight, false);

  // First prestige forces post_prestige highlight
  s.runEarned = 200000;
  assert.equal(env.core.doPrestige(), true);
  assert.equal(s.prestigeCount, 1);
  assert.equal(s.shopHighlight, true);
  assert.equal(s.shopHighlightReason, "post_prestige");
});

test("helper recruit cost increases strictly with each hire (1st < 2nd < 3rd)", () => {
  const { core } = createCore();
  core.state.ownedHelpers = {};
  const c1 = core.getHelperRecruitCost();
  core.state.ownedHelpers["h_barista"] = 1;
  const c2 = core.getHelperRecruitCost();
  core.state.ownedHelpers["h_barista"] = 2;
  const c3 = core.getHelperRecruitCost();
  assert.equal(c1, 1500);
  assert.ok(c2 > c1, `Expected c2 (${c2}) > c1 (${c1})`);
  assert.ok(c3 > c2, `Expected c3 (${c3}) > c2 (${c2})`);
});

test("lab research costs are positive and scale gently with prestige", () => {
  const { core, data } = createCore();
  const opt = data.LAB_OPTIONS[0];
  core.state.prestigeCount = 0;
  const base = core.getLabCost(opt);
  assert.equal(base, 500);
  core.state.prestigeCount = 2;
  assert.ok(core.getLabCost(opt) > base);
});

test("processReferral increments referralEarnedPaws and migrateState preserves counters", () => {
  const { core } = createCore();
  const res = core.processReferral("ref_12345", "99999");
  assert.equal(res.ok, true);
  assert.equal(core.state.referralEarnedPaws, 3);
  const mig = core.migrateState({ version: 8, referralCount: 4, referralEarnedPaws: 12 });
  assert.equal(mig.referralCount, 4);
  assert.equal(mig.referralEarnedPaws, 12);
});

test("maybeSubmitScore updates lastScoreSubmitAt only on success and throttles without dropping", async () => {
  const { core, sdkStub } = createCore();
  core.state.totalGoldenPaws = 5;
  const origSubmit = sdkStub.submitScores;
  let calls = 0;
  let shouldSucceed = false;
  sdkStub.submitScores = async () => {
    calls++;
    return shouldSucceed ? { ok: true } : { ok: false, reason: "network" };
  };
  try {
    const r1 = await core.maybeSubmitScore(false);
    assert.equal(r1.ok, false);
    assert.equal(core.getLastScoreSubmitAt(), 0);
    assert.equal(calls, 1);

    // Because first failed, retry immediately succeeds without waiting 30s
    shouldSucceed = true;
    const r2 = await core.maybeSubmitScore(false);
    assert.equal(r2.ok, true);
    assert.ok(core.getLastScoreSubmitAt() > 0);
    assert.equal(calls, 2);

    // Inside 30s window, non-forced call is throttled (queued)
    const r3 = await core.maybeSubmitScore(false);
    assert.equal(r3.ok, false);
    assert.equal(r3.reason, "throttled");
    assert.equal(calls, 2);

    // Forced call bypasses throttle and clears pending timer
    const r4 = await core.maybeSubmitScore(true);
    assert.equal(r4.ok, true);
    assert.equal(calls, 3);
  } finally {
    sdkStub.submitScores = origSubmit;
  }
});

test('Paw thresholds, preview and reset agree', () => {
  const {core}=createCore();
  for(let n=1;n<=100;n++) {
    core.state.runEarned=75000*n*(n+1)-1;
    assert.equal(core.pawProgress().remaining,1);
    assert.equal(core.getPendingPaws(),n-1);
    core.state.runEarned++;
    assert.equal(core.pawProgress().fraction,0);
    assert.equal(core.getPendingPaws(),n);
  }
  assert.ok(core.doPrestige());
  assert.equal(core.state.goldenPaws,100);
  assert.equal(core.doPrestige(),false);
});

test('Legacy paw income survives repeated migration and prestige',()=>{
  const {core}=createCore({save:{totalGoldenPaws:48,goldenPaws:1,talents:{paw_income:10}}});
  assert.ok(Math.abs(core.getPawMultiplier()-(5+Math.log1p(48)*0.12))<1e-10);
  const carry=core.state.pawCarry;
  assert.equal(core.migrateState(core.migrateState(core.state)).pawCarry,carry);
  core.state.runEarned=150000;
  assert.ok(core.doPrestige());
  assert.equal(core.state.pawCarry,carry);
});

test('Talent prices, cap and lifetime totals',()=>{
  const {core,data}=createCore();
  core.addGoldenPaws(1000);
  assert.equal(core.getPawMultiplier(),1.5);
  for(const t of data.TALENTS){
    for(let i=0;i<t.max;i++){
      const before=core.state.goldenPaws;
      assert.equal(core.getTalentCost(t.id),t.cost+Math.floor(i/2));
      assert.ok(core.buyTalent(t.id));
      assert.equal(core.state.goldenPaws,before-t.cost-Math.floor(i/2));
    }
    assert.equal(core.buyTalent(t.id),false);
  }
  assert.equal(core.getPawMultiplier(),4);
  assert.equal(core.state.totalGoldenPaws,1000);
  assert.equal(core.state.goldenPaws,882);
});

test('Paw boost rejects insufficient balance and double spend',()=>{
  const {core}=createCore();
  assert.equal(core.buyPawBoost(),false);
  core.addGoldenPaws(6);
  assert.ok(core.buyPawBoost());
  assert.equal(core.state.activeBoosts.incomeUntil,1800000900000);
  assert.equal(core.buyPawBoost(),false);
  assert.equal(core.state.goldenPaws,3);
  assert.equal(core.state.totalGoldenPaws,6);
});

test('Music respects existing mute and persists independently',()=>{
  const {core}=createCore({save:{soundOn:false}});
  assert.equal(core.state.musicOn,false);
  core.state.musicOn=true;
  const restored=core.migrateState(JSON.parse(JSON.stringify(core.state)));
  assert.equal(restored.musicOn,true);
  assert.equal(restored.soundOn,false);
});

test('Plush is promotional only and restored from rights after reload',async()=>{
  const {core,sdkStub}=createCore({save:{coat:'plush',coats:['plush'],crystals:10}});
  assert.equal(core.selectCoat('plush'),false);
  sdkStub.syncCommunity=async()=>({ok:true,owned:['plush'],pending:[],stats:{}});
  await core.syncCommunity();
  assert.equal(core.state.coat,'plush');
  assert.equal(core.selectCoat('plush'),true);
  assert.equal(core.state.crystals,10);
});
test("V9 progression migration preserves legacy progress and sanitizes new fields", () => {
  const { core } = createCore();
  const migrated = core.migrateState({ version: 8, coins: 1234, zones: { wheat: { unlocked: true, level: 7, progress: 0.4 } }, reputation: 99, villages: { fishing: { unlocked: true, sourceRegion: "island" } }, restaurants: { roadside: { unlocked: true, contractsDone: 3 } }, city: { unlocked: true, reputation: 12, districts: { market: { unlocked: true, level: 2 } } }, localStores: { fishing: { fish: 4, bad: -1 } }, managers: { fishing: { character: "milo", enabled: true } } });
  assert.equal(migrated.version, 9);
  assert.equal(migrated.coins, 1234);
  assert.equal(migrated.zones.wheat.level, 7);
  assert.equal(migrated.reputation, 99);
  assert.equal(migrated.villages.fishing.unlocked, true);
  assert.equal(migrated.restaurants.roadside.contractsDone, 3);
  assert.equal(migrated.city.districts.market.level, 2);
  assert.equal(migrated.localStores.fishing.fish, 4);
  assert.equal(migrated.managers.fishing.character, "milo");
});

test("V9 prestige converts reputation 70/30", () => {
  const { core } = createCore();
  core.state.runEarned = 200000;
  core.state.reputation = 100;
  core.state.cityReserve = 5;
  core.state.city = { unlocked: true, reputation: 5, districts: {} };
  assert.equal(core.doPrestige(), true);
  assert.equal(core.state.cityReserve, 75);
  assert.equal(core.state.reputation, 30);
  assert.equal(core.state.city.reputation, 75);
});

test('V9 villages, manager catch-up, persistent lunch and market',()=>{
  const {core}=createCore();
  const mods={};
  const api={get:k=>mods[k],register:(k,f)=>mods[k]=f(api)};
  for(const name of ['progression-v9-data','routes']) vm.runInNewContext(fs.readFileSync(path.join(ROOT,'js',name+'.js'),'utf8'),{window:{GameModules:api}});
  const {act,tick,count}=mods.routes;
  let s=core.state, now=1800000000000;
  for(const i of [3,6,12,13]) assert.equal(act(s,i,now),false);
  for(let i=0;i<12;i++){
    assert.equal(act(s,i,now),true,'station '+i);
    assert.equal(act(s,i,now),false);
  }
  assert.ok(act(s,12,now));
  s=core.migrateState(JSON.parse(JSON.stringify(s)));
  assert.equal(act(s,12,now+74999),false);
  assert.ok(act(s,12,now+75000));
  assert.equal(act(s,12,now+75000),false);
  assert.equal(s.reputation,3);
  assert.ok(act(s,13,now+75000));
  assert.equal(s.reputation,0);
  assert.equal(act(s,13,now+75000),false);
  assert.ok(tick(s,now+86400000));
  assert.equal(tick(s,now+86400000),false);
  for(let i=0;i<12;i++) assert.ok(count(s,i)>0 && count(s,i)<=100,'stock '+i);
});

test('V9 returning market owner unlocks three villages and gets extras once',()=>{
  const {core}=createCore();
  const mods={};
  const api={get:k=>mods[k],register:(k,f)=>mods[k]=f(api)};
  for(const name of ['progression-v9-data','routes']) vm.runInNewContext(fs.readFileSync(path.join(ROOT,'js',name+'.js'),'utf8'),{window:{GameModules:api}});
  const {act,count}=mods.routes;
  let s=core.state, now=1800000000000;
  assert.equal(act(s,14,now),false);
  s.city.districts.market.level=1;
  assert.equal(act(s,20,now),false);
  for(let i=14;i<32;i++) assert.ok(act(s,i,now),'station '+i);
  assert.equal(count(s,14),3);
  for(let i=0;i<12;i++) assert.ok(act(s,i,now));
  assert.ok(act(s,12,now));
  s=core.migrateState(JSON.parse(JSON.stringify(s)));
  assert.ok(act(s,12,now+75000));
  assert.equal(s.reputation,6);
  assert.equal(act(s,12,now+75000),false);
  for(const i of [19,25,31]) assert.equal(count(s,i),0);
});

test('V9 parallel orders survive reload and only spend complete recipes',()=>{
  const {core}=createCore(),mods={};
  const api={get:k=>mods[k],register:(k,f)=>mods[k]=f(api)};
  for(const name of ['progression-v9-data','routes']) vm.runInNewContext(fs.readFileSync(path.join(ROOT,'js',name+'.js'),'utf8'),{window:{GameModules:api}});
  const {serve,kitchens:[fish,cake]}=mods.routes;
  let s=core.state, now=1800000000000;
  Object.assign(s.localStores.fishing,{fish:1,rice:1});
  assert.equal(serve(s,fish,now),false);
  s.managers.berry={enabled:true};s.managers.mountain={enabled:true};
  assert.equal(serve(s,fish,now),false);
  assert.equal(s.localStores.fishing.fish,1);
  s.localStores.fishing.nori=1;
  s.localStores.berry.jam=s.localStores.gingerbread.cocoa=s.localStores.mountain.honey=1;
  assert.ok(serve(s,fish,now));assert.ok(serve(s,cake,now));
  s=core.migrateState(JSON.parse(JSON.stringify(s)));
  assert.ok(serve(s,fish,now+90000));
  assert.equal(serve(s,cake,now+90000),false);
  assert.ok(serve(s,cake,now+120000));
  assert.equal(serve(s,cake,now+120000),false);
  assert.equal(s.reputation,12);
});
