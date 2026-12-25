// Tests for seasonal events system + Winter Bakery 4-floor graph + Distribution Hub
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadGame(search = "") {
  const storage = {};
  const ls = {
    getItem: (k) => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; }
  };
  const registry = {};
  const GM = {
    log: () => {},
    isDebug: false,
    register(name, factory) { registry[name] = { factory, instance: null }; },
    get(name) { return registry[name] ? registry[name].instance : null; }
  };
  const ctx = {
    console, Math, Date, JSON, Number, String, Boolean, Array, Object, RegExp, Error,
    URLSearchParams,
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    requestAnimationFrame: () => 1,
    navigator: { language: "ru" },
    localStorage: ls,
    document: { hidden: false, addEventListener: () => {}, getElementById: () => null },
    window: {
      location: { search },
      addEventListener: () => {},
      GameModules: GM,
      localStorage: ls
    },
    GameModules: GM
  };
  ctx.globalThis = ctx;
  ctx.window.window = ctx.window;
  vm.createContext(ctx);

  for (const rel of ["js/i18n.js", "js/data.js", "js/events-config.js", "js/core.js"]) {
    const code = fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
  }
  for (const name of ["i18n", "data", "core"]) {
    registry[name].instance = registry[name].factory(GM);
  }
  const core = GM.get("core");
  core.boot();
  return { core, data: GM.get("data"), ctx };
}

let passed = 0;
function test(name, fn) {
  fn();
  console.log("PASS", name);
  passed++;
}

test("newyear_2027 auto-activates within 2026-12-25..2027-01-10 and inactive outside", () => {
  const { core } = loadGame("");
  assert.ok(core.getActiveSeasonalEvent("2026-12-25")?.id === "newyear_2027");
  assert.ok(core.getActiveSeasonalEvent("2027-01-10")?.id === "newyear_2027");
  assert.equal(core.getActiveSeasonalEvent("2026-12-24"), null);
  assert.equal(core.getActiveSeasonalEvent("2027-01-11"), null);
});

test("?event=newyear_2027 activates preview outside dates", () => {
  const { core } = loadGame("?event=newyear_2027");
  const ev = core.getActiveSeasonalEvent("2026-06-15");
  assert.ok(ev && ev.id === "newyear_2027" && ev.isPreview === true);
});

test("Winter Bakery has exact 9 nodes across 4 floors and exact recipes", () => {
  const { core } = loadGame("?event=newyear_2027");
  const st = core.getSeasonalBakeryState("2026-12-26");
  assert.ok(st && st.config && Array.isArray(st.config.nodes));
  assert.equal(st.config.nodes.length, 9);
  const byId = Object.fromEntries(st.config.nodes.map(n => [n.id, n]));
  assert.deepEqual(Object.keys(byId).sort(), ["A", "AB", "ABC", "ABCAB", "AC", "ACB", "ACBABCAB", "B", "C"]);
  assert.deepEqual({ ...byId.AC.recipe }, { A: 1, C: 1 });
  assert.deepEqual({ ...byId.AB.recipe }, { A: 1, B: 1 });
  assert.deepEqual({ ...byId.ABC.recipe }, { A: 1, B: 1, C: 1 });
  assert.deepEqual({ ...byId.ACB.recipe }, { AC: 1, B: 1 });
  assert.deepEqual({ ...byId.ABCAB.recipe }, { ABC: 1, AB: 1 });
  assert.deepEqual({ ...byId.ACBABCAB.recipe }, { ACB: 1, ABCAB: 1 });
  assert.equal(byId.ACBABCAB.floor, 4);
  assert.equal(byId.ACBABCAB.isFinale, true);
});

test("Distribution Hub allocates A strictly 50%/25%/25% with zero loss and buffer conservation", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  let st = core.getSeasonalBakeryState(day);
  // Unlock all Floor 2 consumers
  st.bakery.snowflakes = 200;
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "AC", day).ok, true);
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "AB", day).ok, true);
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "ABC", day).ok, true);

  // Set weights for A: 50 / 25 / 25
  core.setSeasonalDistWeight("newyear_2027", "A", "AC", 50, day);
  core.setSeasonalDistWeight("newyear_2027", "A", "AB", 25, day);
  core.setSeasonalDistWeight("newyear_2027", "A", "ABC", 25, day);

  // Put 20 units of A on hub, clear consumer input buffers, pause Floor 1 with tiny dt
  st = core.getSeasonalBakeryState(day);
  st.bakery.hub.A = 20;
  st.bakery.nodes.A.progress = 0;
  st.bakery.nodes.AC.inputBuf.A = 0;
  st.bakery.nodes.AB.inputBuf.A = 0;
  st.bakery.nodes.ABC.inputBuf.A = 0;

  core.tickSeasonalBakery(0.01, day);
  st = core.getSeasonalBakeryState(day);
  assert.ok(Math.abs(st.bakery.nodes.AC.inputBuf.A - 10) < 0.001, `AC got ${st.bakery.nodes.AC.inputBuf.A}`);
  assert.ok(Math.abs(st.bakery.nodes.AB.inputBuf.A - 5) < 0.001, `AB got ${st.bakery.nodes.AB.inputBuf.A}`);
  assert.ok(Math.abs(st.bakery.nodes.ABC.inputBuf.A - 5) < 0.001, `ABC got ${st.bakery.nodes.ABC.inputBuf.A}`);
  assert.ok(Math.abs(st.bakery.hub.A) < 0.001, `hub.A remainder ${st.bakery.hub.A}`);

  // Buffer overflow conservation: fill AC buffer completely, remaining share stays on hub (no loss, no dup)
  st.bakery.nodes.AC.inputBuf.A = 25; // cap is 25
  st.bakery.nodes.AB.inputBuf.A = 0;
  st.bakery.nodes.ABC.inputBuf.A = 0;
  st.bakery.hub.A = 20;
  core.tickSeasonalBakery(0.01, day);
  assert.equal(st.bakery.nodes.AC.inputBuf.A, 25);
  assert.ok(Math.abs(st.bakery.nodes.AB.inputBuf.A - 5) < 0.001);
  assert.ok(Math.abs(st.bakery.nodes.ABC.inputBuf.A - 5) < 0.001);
  // Undistributed 10 units remain safely on hub
  assert.ok(Math.abs(st.bakery.hub.A - 10) < 0.001);
  const total = st.bakery.hub.A + (st.bakery.nodes.AC.inputBuf.A - 25) + st.bakery.nodes.AB.inputBuf.A + st.bakery.nodes.ABC.inputBuf.A;
  assert.ok(Math.abs(total - 20) < 0.001, `Conservation violated: total=${total}`);

  // Normalization check: preset "top" sums to 100%
  core.applySeasonalDistPreset("newyear_2027", "top", day);
  st = core.getSeasonalBakeryState(day);
  for (const resId of ["A", "B", "C"]) {
    const sum = Object.values(st.sharesByRes[resId].pcts).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100, `Preset top pcts for ${resId} summed to ${sum}`);
  }
});

test("Completing finale ACBABCAB permanently unlocks winter_greenhouse (idempotent)", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), false);

  const st = core.getSeasonalBakeryState(day);
  st.bakery.snowflakes = 500;
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "ACBABCAB", day).ok, true);
  // Supply required inputs ACB + ABCAB directly to test finale completion
  st.bakery.nodes.ACBABCAB.inputBuf.ACB = 1;
  st.bakery.nodes.ACBABCAB.inputBuf.ABCAB = 1;

  core.tickSeasonalBakery(5.5, day);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), true);
  assert.equal(st.bakery.completedFinale, true);
  assert.equal(st.bakery.nodes.ACBABCAB.totalCrafted, 1);

  // Crafting a second house stays idempotent (still unlocked, no crash)
  st.bakery.nodes.ACBABCAB.inputBuf.ACB = 1;
  st.bakery.nodes.ACBABCAB.inputBuf.ABCAB = 1;
  core.tickSeasonalBakery(5.5, day);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), true);
});

test("Mini-goals progress baseline, idempotent claim, and +3 paws finale bonus", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  core.state.stats.taps = 100;
  core.state.stats.ordersDone = 10;
  core.state.totalEarned = 5000;
  core.getSeasonalEventState(day);

  core.state.stats.taps += 55;
  core.state.stats.ordersDone += 5;
  core.state.totalEarned += 3100;
  assert.equal(core.claimSeasonalEventGoal("newyear_2027", "taps", day).ok, true);
  assert.equal(core.claimSeasonalEventGoal("newyear_2027", "taps", day).reason, "already_claimed");
  assert.equal(core.claimSeasonalEventGoal("newyear_2027", "orders", day).ok, true);
  assert.equal(core.claimSeasonalEventGoal("newyear_2027", "coins", day).ok, true);
  const pawsBefore = core.state.goldenPaws;
  const rb = core.claimSeasonalEventGoal("newyear_2027", "bonus", day);
  assert.equal(rb.ok, true);
  assert.equal(rb.paws, 3);
  assert.equal(core.state.goldenPaws, pawsBefore + 3);
});

test("migrateState handles old saves and sanitizes NaN/negative bakery values", () => {
  const { core } = loadGame("");
  const old = core.migrateState({ version: 7, coins: 123 });
  assert.deepEqual({ ...old.unlockedBranches }, {});
  assert.deepEqual({ ...old.eventProgress }, {});

  const bad = core.migrateState({
    version: 8,
    unlockedBranches: { winter_greenhouse: true, "bad key!": true },
    eventProgress: {
      newyear_2027: {
        startDayKey: "2026-12-25",
        lastDayKey: "2026-12-26",
        bakery: {
          snowflakes: -50,
          hub: { A: NaN, B: 5 },
          distWeights: { A: { AC: -10, AB: 200, ABC: NaN } },
          nodes: {
            AC: { unlocked: true, level: -3, outBuf: NaN, inputBuf: { A: -2, C: 4 } }
          },
          completedFinale: true
        }
      }
    }
  });
  assert.equal(bad.unlockedBranches.winter_greenhouse, true);
  assert.equal("bad key!" in bad.unlockedBranches, false);
  const bb = bad.eventProgress.newyear_2027.bakery;
  assert.equal(bb.snowflakes, 0);
  assert.equal(bb.hub.A, 0);
  assert.equal(bb.hub.B, 5);
  assert.equal(bb.distWeights.A.AC, 0);
  assert.equal(bb.distWeights.A.AB, 100);
  assert.equal(bb.distWeights.A.ABC, 0);
  assert.equal(bb.nodes.AC.level, 1);
  assert.equal(bb.nodes.AC.outBuf, 0);
  assert.equal(bb.nodes.AC.inputBuf.A, 0);
  assert.equal(bb.nodes.AC.inputBuf.C, 4);
  assert.equal(bb.completedFinale, true);
});

test("gentle +25% income bonus applies when seasonal event is active", () => {
  const { core: offCore, data, ctx: offCtx } = loadGame("");
  offCtx.window.GAME_EVENTS[0].enabled = false;
  const z = data.ZONES[0];
  const basePrice = offCore.getZoneUnitPrice(z);

  const { core: onCore } = loadGame("?event=newyear_2027");
  const eventPrice = onCore.getZoneUnitPrice(z);
  const ratio = eventPrice / basePrice;
  assert.ok(ratio >= 1.15 && ratio <= 1.35, `Expected ~1.25x ratio, got ${ratio}`);
});

console.log(`\nEvents tests: ${passed} pass, 0 fail`);
