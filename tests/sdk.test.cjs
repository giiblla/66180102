const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const RealDate = Date;
const BASE = "paws_patches_save_v8";

function createSdk({ now = 1_800_000_000_000, starsUrl = "" } = {}) {
  let clock = now;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const cloud = new Map();
  const writes = [];
  const local = new Map();
  const logs = [];
  const tg = {
    initData: "query_id=test",
    initDataUnsafe: { user: { id: 42, language_code: "ru" } },
    safeAreaInset: { top: 0, bottom: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0 },
    ready() {},
    expand() {},
    onEvent() {},
    CloudStorage: {
      getItem(key, cb) { cb(null, cloud.has(key) ? cloud.get(key) : ""); },
      setItem(key, val, cb) { cloud.set(key, val); writes.push({ key, val }); cb(null, true); }
    }
  };
  let sdkFactory = null;
  const win = {
    Telegram: { WebApp: tg },
    GAME_CONFIG: { saveKey: BASE, cloudSaveIntervalMs: 30000, debug: false, starsBackendUrl: starsUrl },
    GameModules: { register(name, factory) { if (name === "sdk") sdkFactory = factory; } }
  };
  const sandbox = {
    window: win,
    Date: FakeDate,
    console,
    fetch: (...args) => globalThis.fetch(...args),
    Blob,
    localStorage: {
      getItem(k) { return local.has(k) ? local.get(k) : null; },
      setItem(k, v) { local.set(k, String(v)); }
    },
    document: { documentElement: { style: { setProperty() {} } } }
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/sdk.js"), "utf8"), vm.createContext(sandbox), { filename: "js/sdk.js" });
  const GM = {
    isDebug: false,
    log(level, msg) { logs.push([level, msg]); },
    get(name) {
      if (name === "core") return { state: { noAds: false }, setPaused() {} };
      if (name === "i18n") return { t: (k, fallback) => fallback || k };
      return null;
    }
  };
  const sdk = sdkFactory(GM);
  return {
    sdk, tg, cloud, writes, local, logs,
    now: () => clock,
    advance: (ms) => { clock += ms; }
  };
}

test("cloud save is split into <=3800 char parts with manifest written last", async () => {
  const { sdk, cloud, writes } = createSdk();
  await sdk.init();
  assert.equal(sdk.getPlatform(), "telegram");
  const state = { version: 8, updatedAt: Date.now(), coins: 12345, blob: "x".repeat(9000) };
  const result = await sdk.saveCloud(state, true);
  assert.equal(result.written, true);
  assert.equal(result.parts, 3);
  assert.deepEqual(writes.slice(-1).map((w) => w.key), [`${BASE}__meta`]);
  assert.deepEqual(writes.slice(-4, -1).map((w) => w.key), [`${BASE}__p0`, `${BASE}__p1`, `${BASE}__p2`]);
  for (let i = 0; i < 3; i++) {
    assert.ok(cloud.get(`${BASE}__p${i}`).length <= 3800);
    assert.ok(cloud.get(`${BASE}__p${i}`).length > 0);
  }
  const manifest = JSON.parse(cloud.get(`${BASE}__meta`));
  assert.deepEqual(manifest, { v: 1, parts: 3, len: JSON.stringify(state).length });
  const loaded = await sdk.loadCloud();
  assert.deepEqual(JSON.parse(JSON.stringify(loaded)), state);
});

test("cloud writes are throttled, unchanged states are skipped, force bypasses both", async () => {
  const { sdk, writes, advance } = createSdk();
  await sdk.init();
  const state = { version: 8, updatedAt: Date.now(), coins: 1, blob: "a" };
  let res = await sdk.saveCloud(state, true);
  assert.equal(res.written, true);
  const afterFirst = writes.length;

  state.coins = 2;
  state.blob = "b";
  res = await sdk.saveCloud(state, false);
  assert.deepEqual(JSON.parse(JSON.stringify(res)), { written: false, reason: "throttled" });
  assert.equal(writes.length, afterFirst);

  res = await sdk.saveCloud(state, true);
  assert.equal(res.written, true);
  assert.ok(writes.length > afterFirst);
  const afterForce = writes.length;

  advance(31000);
  state.updatedAt = Date.now();
  res = await sdk.saveCloud(state, false);
  assert.deepEqual(JSON.parse(JSON.stringify(res)), { written: false, reason: "unchanged" });
  assert.equal(writes.length, afterForce);

  state.coins = 3;
  state.blob = "c";
  res = await sdk.saveCloud(state, false);
  assert.equal(res.written, true);
  assert.ok(writes.length > afterForce);
});

test("legacy single-key cloud saves still load and damaged chunks fall back to legacy", async () => {
  const { sdk, cloud, logs } = createSdk();
  await sdk.init();
  const legacy = { version: 8, updatedAt: Date.now() - 1000, coins: 777 };
  cloud.set(BASE, JSON.stringify(legacy));
  let loaded = await sdk.loadCloud();
  assert.equal(loaded.coins, 777);

  const state = { version: 8, updatedAt: Date.now(), coins: 555, blob: "y".repeat(5000) };
  const res = await sdk.saveCloud(state, true);
  assert.equal(res.parts, 2);
  cloud.delete(`${BASE}__p1`); // simulate interrupted/partial cloud write
  loaded = await sdk.loadCloud();
  // Manifest cannot be assembled -> legacy key is used as safe fallback.
  assert.equal(loaded.coins, 777);
  assert.ok(logs.some(([, msg]) => String(msg).includes("incomplete")));
});

test("standalone mode never touches Telegram CloudStorage", async () => {
  const { sdk, cloud, local, writes } = createSdk();
  sdk.tg && (sdk.tg.initData = "");
  // Re-create without Telegram.WebApp to exercise standalone detection.
  let factory = null;
  const win = {
    GAME_CONFIG: { saveKey: BASE },
    GameModules: { register(name, f) { if (name === "sdk") factory = f; } }
  };
  const sandbox = { window: win, console, localStorage: { getItem() { return null; }, setItem() {} }, document: {} };
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/sdk.js"), "utf8"), vm.createContext(sandbox), { filename: "js/sdk.js" });
  const standalone = factory({ isDebug: false, log() {}, get: () => null });
  assert.equal(standalone.getPlatform(), "standalone");
  assert.equal(standalone.hasStarsBackend(), false);
  const res = await standalone.saveCloud({ updatedAt: Date.now(), coins: 1 }, true);
  assert.equal(res.written, false);
  assert.equal(res.reason, "not_telegram");
  assert.equal(cloud.size, 0);
  assert.equal(writes.length, 0);
  assert.equal(local.size, 0);
});

test("claimGrants posts initData to /claim and buyItem fulfils only from server grants", async () => {
  const { sdk, tg } = createSdk({ starsUrl: "https://paws.example.workers.dev/create-invoice" });
  await sdk.init();
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    if (String(url).endsWith("/create-invoice")) return new Response(JSON.stringify({ invoiceUrl: "https://t.me/$inv" }), { status: 200 });
    if (String(url).endsWith("/claim")) return new Response(JSON.stringify({ ok: true, grants: [{ chargeId: "tg_1", productId: "paws_10", ts: 1 }] }), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  const opened = [];
  tg.openInvoice = (url, cb) => { opened.push(url); setTimeout(() => cb("paid"), 5); };
  try {
    assert.equal(sdk.hasStarsBackend(), true);
    const res = await sdk.buyItem("paws_10");
    assert.equal(opened[0], "https://t.me/$inv");
    assert.equal(res.ok, true);
    assert.equal(res.demo, false);
    assert.deepEqual(JSON.parse(JSON.stringify(res.grants)), [{ chargeId: "tg_1", productId: "paws_10", ts: 1 }]);
    assert.equal(calls[0].url, "https://paws.example.workers.dev/create-invoice");
    assert.equal(calls[0].body.initData, "query_id=test");
    assert.equal(calls[1].url, "https://paws.example.workers.dev/claim");
    assert.equal(calls[1].body.initData, "query_id=test");
  } finally { globalThis.fetch = original; }
});

test("claimGrants reports unavailable without a backend or on network failure", async () => {
  const off = createSdk();
  await off.sdk.init();
  const res0 = await off.sdk.claimGrants();
  assert.equal(res0.ok, false);
  const on = createSdk({ starsUrl: "https://paws.example.workers.dev/create-invoice" });
  await on.sdk.init();
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const res = await on.sdk.claimGrants();
    assert.deepEqual(JSON.parse(JSON.stringify(res)), { ok: false, grants: [], reason: "network" });
  } finally { globalThis.fetch = original; }
});

test("tgCloudGet times out instead of hanging when CloudStorage never calls back", async () => {
  const { sdk, tg } = createSdk();
  await sdk.init();
  tg.CloudStorage.getItem = () => { /* intentionally never calls cb */ };
  const start = RealDate.now();
  // Create fresh SDK with short timeout
  let sdkFactory = null;
  const win = {
    Telegram: { WebApp: tg },
    GAME_CONFIG: { saveKey: BASE, cloudTimeoutMs: 500 },
    GameModules: { register(name, f) { if (name === "sdk") sdkFactory = f; } }
  };
  const sandbox = {
    window: win, Date: RealDate, console, setTimeout, clearTimeout,
    localStorage: { getItem() { return null; }, setItem() {} },
    document: { documentElement: { style: { setProperty() {} } } }
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/sdk.js"), "utf8"), vm.createContext(sandbox), { filename: "js/sdk.js" });
  const fastSdk = sdkFactory({ isDebug: false, log() {}, get: () => null });
  await fastSdk.init();
  const loaded = await fastSdk.loadCloud();
  assert.equal(loaded, null);
  assert.ok(RealDate.now() - start >= 450);
});

test("ackGrants posts chargeIds to /claim-ack", async () => {
  const { sdk } = createSdk({ starsUrl: "https://paws.example.workers.dev/create-invoice" });
  await sdk.init();
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ ok: true, acked: 2 }), { status: 200 });
  };
  try {
    const res = await sdk.ackGrants(["tg_1", "tg_2"]);
    assert.deepEqual(JSON.parse(JSON.stringify(res)), { ok: true, acked: 2 });
    assert.equal(calls[0].url, "https://paws.example.workers.dev/claim-ack");
    assert.deepEqual(calls[0].body.chargeIds, ["tg_1", "tg_2"]);
    assert.equal(calls[0].body.initData, "query_id=test");
  } finally { globalThis.fetch = original; }
});

test("submitScore and getLeaderboard use leaderboard endpoint and handle offline/errors", async () => {
  const calls = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    if (String(url).endsWith("/leaderboard/submit")) {
      return { ok: true, status: 200, async json() { return { ok: true, rank: 1, score: 25, nickname: "Cat", ts: 1 }; } };
    }
    return { ok: true, status: 200, async json() { return { ok: true, entries: [{ rank: 1, nickname: "Cat", score: 25, ts: 1, isMe: true }] }; } };
  };
  try {
    const offEnv = createSdk({ starsUrl: "" });
    await offEnv.sdk.init();
    assert.equal((await offEnv.sdk.submitScore(10)).reason, "offline");
    assert.equal((await offEnv.sdk.getLeaderboard()).reason, "offline");

    const onEnv = createSdk({ starsUrl: "https://w.example.com/create-invoice" });
    await onEnv.sdk.init();
    const bad = await onEnv.sdk.submitScore(-1);
    assert.equal(bad.reason, "bad_score");
    const sub = await onEnv.sdk.submitScore(25.9);
    assert.equal(sub.ok, true);
    assert.equal(sub.score, 25);
    assert.equal(calls[0].url, "https://w.example.com/leaderboard/submit");
    assert.equal(JSON.parse(calls[0].opts.body).totalGoldenPaws, 25);

    const lb = await onEnv.sdk.getLeaderboard();
    assert.equal(lb.ok, true);
    assert.equal(lb.entries.length, 1);
    assert.equal(lb.entries[0].isMe, true);
    assert.equal(calls[1].url, "https://w.example.com/leaderboard");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("parseStartParam validates ref_<id> safely", async () => {
  const env = createSdk();
  await env.sdk.init();
  assert.equal(env.sdk.parseStartParam("ref_12345").referrerId, "12345");
  assert.equal(env.sdk.parseStartParam("ref_user-A_9").referrerId, "user-A_9");
  assert.equal(env.sdk.parseStartParam(""), null);
  assert.equal(env.sdk.parseStartParam("promo_1"), null);
  assert.equal(env.sdk.parseStartParam("ref_<bad>"), null);
  assert.equal(env.sdk.parseStartParam("ref_" + "x".repeat(33)), null);
});

test("Adsgram rewarded enforces done===true, 20s cooldown, 20/day limit, and no_ads bypass", async () => {
  const vm = require("node:vm");
  const fs = require("node:fs");
  const path = require("node:path");
  let clock = 1_800_000_000_000;
  let showImpl = async () => ({ done: true });
  const events = [];
  const pauseCalls = [];
  const coreState = { noAds: false, adStats: { day: "", rewardedCount: 0, lastRewardedAt: 0 } };
  const coreMock = { state: coreState, saveGame() {}, setPaused(on) { pauseCalls.push(on); }, canShowInterstitial() { return false; } };
  const analyticsMock = { track(name, props) { events.push({ name, props }); } };

  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const win = {
    location: { search: "", hash: "", origin: "https://example.com", pathname: "/" },
    GAME_CONFIG: { adsgramRewardedBlockId: "blk_r", adsgramInterstitialBlockId: "blk_i", rewardedCooldownMs: 20000, rewardedDailyLimit: 20 },
    Telegram: { WebApp: { initData: "hash=ok", ready() {}, expand() {}, CloudStorage: { getItem(k, cb) { cb(null, ""); }, setItem(k, v, cb) { cb(null, true); } } } },
    Adsgram: { init() { return { show: () => showImpl() }; } },
    GameModules: {
      isDebug: false,
      log() {},
      register(name, factory) { this._f = factory; },
      get(name) { if (name === "core") return coreMock; if (name === "analytics") return analyticsMock; return null; }
    }
  };
  const ctx = vm.createContext({ window: win, Date: FakeDate, console, localStorage: { getItem() { return null; }, setItem() {} }, document: { documentElement: { style: { setProperty() {} } } }, setTimeout, clearTimeout, URLSearchParams, Promise });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js/sdk.js"), "utf8"), ctx, { filename: "js/sdk.js" });
  const sdk = win.GameModules._f(win.GameModules);
  await sdk.init();

  const runRewarded = (placement) => new Promise((resolve) => {
    let rewarded = false, err = null;
    sdk.showRewarded(
      () => { rewarded = true; },
      () => resolve({ rewarded, err }),
      (reason) => { err = reason; },
      placement
    );
  });

  // 1) done === false -> no reward, ad_error tracked, game unpaused
  showImpl = async () => ({ done: false });
  let res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, false);
  assert.equal(res.err, "not_done");
  assert.deepEqual(pauseCalls.slice(-2), [true, false]);

  // 2) rejected promise -> no reward, ad_error tracked, game unpaused
  showImpl = async () => { throw new Error("boom"); };
  res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, false);
  assert.equal(res.err, "sdk_error");
  assert.deepEqual(pauseCalls.slice(-2), [true, false]);

  // 3) done === true -> rewarded, ad_watch tracked
  showImpl = async () => ({ done: true });
  res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, true);
  assert.equal(res.err, null);
  assert.equal(coreState.adStats.rewardedCount, 1);

  // 4) immediate retry within 20s -> blocked by cooldown
  res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, false);
  assert.equal(res.err, "cooldown");
  assert.ok(events.some(e => e.name === "ad_limit_reached" && e.props.reason === "cooldown"));

  // 5) after 20s and at 20/day limit -> blocked by daily_limit
  clock += 25000;
  coreState.adStats.rewardedCount = 20;
  res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, false);
  assert.equal(res.err, "daily_limit");
  assert.ok(events.some(e => e.name === "ad_limit_reached" && e.props.reason === "daily_limit"));

  // 6) no_ads -> immediate reward without calling Adsgram even at daily limit
  let adCalled = false;
  showImpl = async () => { adCalled = true; return { done: true }; };
  coreState.noAds = true;
  res = await runRewarded("vip_refresh");
  assert.equal(res.rewarded, true);
  assert.equal(adCalled, false);
});

test("getChannelUrl validates https://t.me/<handle> safely and rejects unsafe URLs", () => {
  function initWithChannel(channelUrl) {
    let factory;
    const ctx = {
      window: {
        GAME_CONFIG: { channelUrl },
        GameModules: { register(name, fn) { if (name === "sdk") factory = fn; } },
        location: { search: "", hash: "" }
      },
      localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
      setTimeout, clearTimeout, Date, Math, Object, String, Boolean, RegExp, URLSearchParams
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/sdk.js"), "utf8"), ctx);
    return factory({ get() { return null; }, log() {} });
  }
  assert.equal(initWithChannel("https://t.me/paws_patches_news").getChannelUrl(), "https://t.me/paws_patches_news");
  for (const bad of ["", "http://t.me/paws", "javascript:alert(1)", "https://evil.example/ch", "https://t.me/ab"]) {
    assert.equal(initWithChannel(bad).getChannelUrl(), "", `Expected empty for ${bad}`);
  }
});
