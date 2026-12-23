const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const RealDate = Date;
const BASE = "paws_patches_save_v8";

function createSdk({ now = 1_800_000_000_000 } = {}) {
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
    GAME_CONFIG: { saveKey: BASE, cloudSaveIntervalMs: 30000, debug: false },
    GameModules: { register(name, factory) { if (name === "sdk") sdkFactory = factory; } }
  };
  const sandbox = {
    window: win,
    Date: FakeDate,
    console,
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
