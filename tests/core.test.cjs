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
    submitScores() {}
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
  return { core, data, clock: { get value() { return clock; }, set value(v) { clock = v; } }, cloudCalls, storage };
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
