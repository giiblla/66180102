const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function createEnv({ rawLocalStorage = null } = {}) {
  const storage = new Map();
  if (rawLocalStorage !== null) {
    storage.set("paws_patches_save_v8", rawLocalStorage);
  }
  const factories = {};
  const win = {
    GameModules: { register(name, factory) { factories[name] = factory; } },
    addEventListener() {}
  };
  const sandbox = {
    window: win,
    Date,
    Buffer,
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
  const sdkStub = { saveCloud() { return Promise.resolve({ written: true }); }, submitScores() { return Promise.resolve({ ok: true }); } };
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
  return { core, storage };
}

test("migrateState safely handles corrupt, primitive, array, NaN/Infinity, negative, and partial saves", () => {
  const { core } = createEnv();
  const inputs = [
    undefined,
    null,
    [],
    "oops",
    123,
    true,
    { coins: NaN, totalEarned: Infinity, runEarned: -999, goldenPaws: -5, extraUnknown: "junk" },
    { zones: { wheat: { unlocked: true, level: -10 } }, stats: null, dailyQuests: null, adStats: null, processedGrants: null }
  ];
  for (const inp of inputs) {
    const s = core.migrateState(inp);
    assert.ok(s && typeof s === "object");
    assert.ok(Number.isFinite(s.coins) && s.coins >= 0);
    assert.ok(Number.isFinite(s.totalEarned) && s.totalEarned >= 0);
    assert.ok(Number.isFinite(s.runEarned) && s.runEarned >= 0);
    assert.ok(Number.isFinite(s.goldenPaws) && s.goldenPaws >= 0);
    assert.ok(s.zones && s.zones.wheat && s.zones.wheat.level >= 0);
    assert.ok(s.stats && typeof s.stats === "object");
    assert.ok(s.dailyQuests && typeof s.dailyQuests === "object");
    assert.ok(s.adStats && typeof s.adStats === "object");
    assert.ok(s.processedGrants && typeof s.processedGrants === "object");
    assert.equal("extraUnknown" in s, false);
  }
});

test("corrupt localStorage save is backed up to paws_patches_save_corrupt_backup and sets recovery flag", () => {
  const broken = "{not-valid-json!!!";
  const { core, storage } = createEnv({ rawLocalStorage: broken });
  assert.equal(storage.get("paws_patches_save_corrupt_backup"), broken);
  assert.equal(core.consumeCorruptRecovered(), true);
  assert.equal(core.consumeCorruptRecovered(), false);
  assert.ok(core.state && Number.isFinite(core.state.coins));
});

test("exportSaveCode and importSaveCode round-trip progress without PII and reject bad codes", () => {
  const srcEnv = createEnv();
  srcEnv.core.state.coins = 12345;
  srcEnv.core.state.totalEarned = 55555;
  srcEnv.core.state.goldenPaws = 7;
  srcEnv.core.state.referrerId = "987654321";

  const code = srcEnv.core.exportSaveCode();
  assert.ok(code.startsWith("PP8:"));
  const decoded = JSON.parse(Buffer.from(code.slice(4), "base64").toString("utf8"));
  assert.equal(decoded.v, 8);
  assert.equal("referrerId" in decoded.state, false);
  assert.equal("initData" in decoded.state, false);
  assert.equal("username" in decoded.state, false);

  const dstEnv = createEnv();
  assert.equal(dstEnv.core.importSaveCode("").ok, false);
  assert.equal(dstEnv.core.importSaveCode("PP9:abc").ok, false);
  assert.equal(dstEnv.core.importSaveCode("PP8:!!!not-base64!!!").ok, false);
  assert.equal(dstEnv.core.importSaveCode("PP8:" + Buffer.from("not json").toString("base64")).ok, false);

  const ok = dstEnv.core.importSaveCode(code);
  assert.equal(ok.ok, true);
  assert.equal(dstEnv.core.state.coins, 12345);
  assert.equal(dstEnv.core.state.totalEarned, 55555);
  assert.equal(dstEnv.core.state.goldenPaws, 7);
  assert.equal(dstEnv.core.state.referrerId, null);
});
