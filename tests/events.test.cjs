// Tests for seasonal events system + Winter Bakery v2 (icons, sled, snowdrifts, Winter Plaza routing, multi-day balance)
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
    requestAnimationFrame: fn => { ctx.frame = fn; return 1; },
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

test("All 9 nodes have human RU/EN/TR names, valid PNG icons, sled PNG, and exact recipes", () => {
  const { core } = loadGame("?event=newyear_2027");
  const st = core.getSeasonalBakeryState("2026-12-26");
  const cfg = st.config;
  assert.equal(cfg.nodes.length, 9);
  assert.ok(fs.existsSync(path.join(__dirname, "..", cfg.sledImage)), `Missing ${cfg.sledImage}`);
  assert.ok(fs.existsSync(path.join(__dirname, "..", cfg.bgImage)), `Missing ${cfg.bgImage}`);

  const byId = Object.fromEntries(cfg.nodes.map(n => [n.id, n]));
  assert.deepEqual(Object.keys(byId).sort(), ["A", "AB", "ABC", "ABCAB", "AC", "ACB", "ACBABCAB", "B", "C"]);
  for (const n of cfg.nodes) {
    assert.ok(n.title.ru && n.title.en && n.title.tr, `Missing localized title on ${n.id}`);
    assert.notEqual(n.title.ru, n.id, `Raw code leaked in RU title for ${n.id}`);
    assert.notEqual(n.title.en, n.id, `Raw code leaked in EN title for ${n.id}`);
    assert.notEqual(n.title.tr, n.id, `Raw code leaked in TR title for ${n.id}`);
    assert.ok(n.image && n.image.startsWith("assets/event/"), `Bad image path on ${n.id}`);
    assert.ok(fs.existsSync(path.join(__dirname, "..", n.image)), `Missing icon file ${n.image}`);
  }
  assert.deepEqual({ ...byId.AC.recipe }, { A: 2, C: 2 });
  assert.deepEqual({ ...byId.AB.recipe }, { A: 2, B: 2 });
  assert.deepEqual({ ...byId.ABC.recipe }, { A: 2, B: 2, C: 2 });
  assert.deepEqual({ ...byId.ACB.recipe }, { AC: 2, B: 3 });
  assert.deepEqual({ ...byId.ABCAB.recipe }, { ABC: 2, AB: 2 });
  assert.deepEqual({ ...byId.ACBABCAB.recipe }, { ACB: 3, ABCAB: 3 });
});

test("Winter Plaza hub allocates raw A 50%/25%/25% and routes crafted items through hub", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  let st = core.getSeasonalBakeryState(day);
  st.bakery.snowflakes = 2000;
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "AC", day).ok, true);
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "AB", day).ok, true);
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "ABC", day).ok, true);
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "ACB", day).ok, true);

  core.setSeasonalDistWeight("newyear_2027", "A", "AC", 50, day);
  core.setSeasonalDistWeight("newyear_2027", "A", "AB", 25, day);
  core.setSeasonalDistWeight("newyear_2027", "A", "ABC", 25, day);

  st = core.getSeasonalBakeryState(day);
  st.bakery.hub.A = 20;
  st.bakery.nodes.A.progress = 0;
  st.bakery.nodes.AC.inputBuf.A = 0;
  st.bakery.nodes.AB.inputBuf.A = 0;
  st.bakery.nodes.ABC.inputBuf.A = 0;

  core.tickSeasonalBakery(0.01, day);
  assert.ok(Math.abs(st.bakery.nodes.AC.inputBuf.A - 10) < 0.001);
  assert.ok(Math.abs(st.bakery.nodes.AB.inputBuf.A - 5) < 0.001);
  assert.ok(Math.abs(st.bakery.nodes.ABC.inputBuf.A - 5) < 0.001);
  assert.ok(Math.abs(st.bakery.hub.A) < 0.001);

  // Buffer overflow stays safely on Winter Plaza (conservation)
  st.bakery.nodes.AC.inputBuf.A = 30; // cap is 30
  st.bakery.nodes.AB.inputBuf.A = 0;
  st.bakery.nodes.ABC.inputBuf.A = 0;
  st.bakery.hub.A = 20;
  core.tickSeasonalBakery(0.01, day);
  assert.equal(st.bakery.nodes.AC.inputBuf.A, 30);
  assert.ok(Math.abs(st.bakery.hub.A - 10) < 0.001);

  // Crafted AC goes into hub.AC and dispatches to ACB inputBuf.AC
  st.bakery.nodes.AC.outBuf = 3;
  st.bakery.nodes.ACB.inputBuf.AC = 0;
  core.tickSeasonalBakery(0.01, day);
  assert.equal(st.bakery.nodes.AC.outBuf, 0);
  assert.ok(Math.abs(st.bakery.nodes.ACB.inputBuf.AC - 3) < 0.001);
});

test("Multi-day pacing: clearing T2, T3, and finale takes hours/days, not 10 minutes", () => {
  const { core } = loadGame("?event=newyear_2027");
  const st = core.getSeasonalBakeryState("2026-12-26");
  const byId = Object.fromEntries(st.config.nodes.map(n => [n.id, n]));
  const f1SfPerSec = 3 * (1 / byId.A.cycleSec); // 0.25 sf/s at Lv1
  const t2UnlockMin = (byId.AC.unlockCost + byId.AB.unlockCost + byId.ABC.unlockCost) / f1SfPerSec / 60;
  const totalUnlockSf = byId.AC.unlockCost + byId.AB.unlockCost + byId.ABC.unlockCost + byId.ACB.unlockCost + byId.ABCAB.unlockCost + byId.ACBABCAB.unlockCost;
  assert.ok(byId.ACBABCAB.cycleSec >= 300, `Finale cycle too fast: ${byId.ACBABCAB.cycleSec}s`);
  assert.ok(t2UnlockMin >= 40, `T2 unlocks too fast: ${t2UnlockMin.toFixed(1)} min at base Lv1`);
  assert.ok(totalUnlockSf >= 5000, `Total snowdrift unlock cost too low: ${totalUnlockSf}`);
});

test("Completing finale ACBABCAB permanently unlocks winter_greenhouse (idempotent)", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), false);
  const st = core.getSeasonalBakeryState(day);
  st.bakery.snowflakes = 5000;
  assert.equal(core.unlockSeasonalBakeryNode("newyear_2027", "ACBABCAB", day).ok, true);
  st.bakery.nodes.ACBABCAB.inputBuf.ACB = 3;
  st.bakery.nodes.ACBABCAB.inputBuf.ABCAB = 3;

  // Tick in 10s chunks to reach 360s cycle
  for (let i = 0; i < 37; i++) core.tickSeasonalBakery(10, day);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), true);
  assert.equal(st.bakery.completedFinale, true);
  assert.equal(st.bakery.nodes.ACBABCAB.totalCrafted, 1);

  // Idempotent on 2nd craft
  st.bakery.nodes.ACBABCAB.inputBuf.ACB = 3;
  st.bakery.nodes.ACBABCAB.inputBuf.ABCAB = 3;
  for (let i = 0; i < 37; i++) core.tickSeasonalBakery(10, day);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), true);
});

test("migrateState preserves winter_yard/winter_greenhouse region and sanitizes NaN/negative values", () => {
  const { core } = loadGame("");
  const migYard = core.migrateState({ version: 8, activeMapRegion: "winter_yard" });
  assert.equal(migYard.activeMapRegion, "winter_yard");
  const migGh = core.migrateState({ version: 8, activeMapRegion: "winter_greenhouse", unlockedBranches: { winter_greenhouse: true } });
  assert.equal(migGh.activeMapRegion, "winter_greenhouse");
  assert.equal(migGh.unlockedBranches.winter_greenhouse, true);

  const bad = core.migrateState({
    version: 8,
    eventProgress: {
      newyear_2027: {
        bakery: {
          snowflakes: -50,
          hub: { A: NaN, B: 5 },
          distWeights: { A: { AC: -10, AB: 200, ABC: NaN } },
          nodes: { AC: { unlocked: true, level: -3, outBuf: NaN, inputBuf: { A: -2, C: 4 } } }
        }
      }
    }
  });
  const bb = bad.eventProgress.newyear_2027.bakery;
  assert.equal(bb.snowflakes, 0);
  assert.equal(bb.hub.A, 0);
  assert.equal(bb.distWeights.A.AB, 100);
  assert.equal(bb.nodes.AC.level, 1);
  assert.equal(bb.nodes.AC.inputBuf.C, 4);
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


test("resetEventState resets event progress and optionally winter_greenhouse while keeping main farm intact", () => {
  const { core } = loadGame("?event=newyear_2027");
  const day = "2026-12-26";
  core.state.coins = 123456;
  core.state.goldenPaws = 42;
  core.state.totalGoldenPaws = 50;
  core.state.prestigeCount = 2;
  core.state.noAds = true;
  core.state.processedGrants = { tx_1: 1234 };
  core.state.zones.wheat.level = 15;
  core.state.referralCount = 5;
  core.state.ownedHelpers = { h_barista: 3 };

  let st = core.getSeasonalBakeryState(day);
  st.bakery.snowflakes = 9999;
  core.unlockSeasonalBakeryNode("newyear_2027", "AC", day);
  st.bakery.hub.A = 55;
  st.bakery.completedFinale = true;
  core.state.unlockedBranches.winter_greenhouse = true;
  core.state.activeMapRegion = "winter_greenhouse";

  const r1 = core.resetEventState("newyear_2027", { resetBranchUnlock: false });
  assert.equal(r1.ok, true);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), true);
  st = core.getSeasonalBakeryState(day);
  assert.equal(st.bakery.snowflakes, st.config.startSnowflakes);
  assert.equal(st.bakery.nodes.AC.unlocked, false);
  assert.equal(st.bakery.hub.A, 0);
  assert.equal(st.bakery.completedFinale, false);

  const r2 = core.resetEventState("newyear_2027", { resetBranchUnlock: true });
  assert.equal(r2.ok, true);
  assert.equal(core.isBranchUnlocked("winter_greenhouse"), false);
  assert.equal(core.state.activeMapRegion, "farm");

  assert.equal(core.state.coins, 123456);
  assert.equal(core.state.goldenPaws, 42);
  assert.equal(core.state.totalGoldenPaws, 50);
  assert.equal(core.state.prestigeCount, 2);
  assert.equal(core.state.noAds, true);
  assert.equal(core.state.processedGrants.tx_1, 1234);
  assert.equal(core.state.zones.wheat.level, 15);
  assert.equal(core.state.referralCount, 5);
  assert.equal(core.state.ownedHelpers.h_barista, 3);
});

test('Moon crystals, hint spending, prestige, offline cap and legacy awards', () => {
  const {core} = loadGame('?event=newyear_2027');
  const s = core.state;
  const grant = {chargeId:'moon-test',productId:'moon_20'};
  assert.equal(core.applyGrants([grant, grant]), 1);
  assert.equal(s.crystals, 20);
  assert.ok(core.selectTheme('aurora'));
  core.selectTheme('aurora');
  assert.equal(s.crystals, 12);
  assert.equal(core.iceHint(0,''), null);
  assert.ok(core.buyHints());
  assert.equal(core.iceHint(0,'X'), null);
  assert.equal(s.hints, 3);
  assert.equal(core.iceHint(0,''), 'D');
  s.runEarned = 150000;
  assert.ok(core.doPrestige());
  assert.equal(s.crystals, 11);
  assert.equal(s.hints, 2);
  assert.equal(s.theme, 'aurora');
  s.unlockedBranches.winter_greenhouse = true;
  const start = Date.now();
  assert.equal(core.harvestCrystals(start), 0);
  assert.equal(core.harvestCrystals(start + core.crystalPeriod - 1), 0);
  assert.equal(core.harvestCrystals(start + core.crystalPeriod), 1);
  assert.equal(core.harvestCrystals(start + core.crystalPeriod * 9), 3);
  assert.equal(core.harvestCrystals(start + core.crystalPeriod * 9), 0);
  const legacy = JSON.parse(JSON.stringify(s));
  legacy.eventProgress.newyear_2027.bakery.deliveries = 30;
  const migrated = core.migrateState(legacy);
  assert.equal(migrated.crystals, 25);
  assert.equal(core.migrateState(migrated).crystals, 25);
});

test('Ice Mail: normal and star paths, replay safety, unlocks and migration', () => {
  const { core } = loadGame('?event=newyear_2027');
  const game = core.getSeasonalBakeryState();
  const solutions = [["RL","DRUL"],["UR","RLUR"],["URL","RDRUL"],["LRU","LULUR"],["DRUL","URDLUL"],["DRUD","DRULDR"],["RUDLU","UDRUDLU"],["UDRUL","ULRDRUL"],["ULRDLU","ULDURDLU"],["DLRDUL","DRDRUDLU"],["URULDRU","LDRURLDRU"],["RLDULUD","DLRULDLUD"],["LDURDLR","LDRULURDR"],["URLDRDL","URDULDRDL"],["RLURLDR","RLURDULDR"],["LURDULDR","DULURDULDR"],["DLDULDRU","DLDLRULDRU"],["LURUDRUL","LURURLDRUL"],["UDRURLDLU","ULRDRURLDLU"],["UDLURDRLU","URLDLURDRLU"],["LRDRLDURD","LRDRLDLRURD"],["DRURURLDRD","URDLURURLDRD"],["DURDULDURD","DURDRULURURD"],["ULURDRLDUL","LRULURDRLDUL"],["LULDRDLRULD","DULULDRDLRULD"],["URULDLURDUL","LRDLURULDLURL"],["ULULURLDRUL","ULULURDRLDRUL"],["LDLURDLRULDR","LDLUDLDRURULDR"],["LDRLULDRULUL","LDRLULURDRURDU"],["DRULULDRDLUL","DRULUDRURUDLUL"],["LDRDRLULDRD","LDULRDRLULDRD"],["DURULRDRDLU","DRLURULRDRDLU"],["RUDLULURDUL","RURLDLULURDUL"],["DLDRLURULDU","DLDRUDLURULDU"],["RLURLDRDLUL","RLURDULDRDLUL"],["DLRULURULRDL","DLUDRULURULRDL"],["LULDRDLURULU","DULULDRDLURULU"],["DRURULURDLUD","ULRDRURULURDLD"],["DLUDRUDLDLDL","DLUDRULRDLDLDL"],["ULRDLDRULDUR","ULRDLDRULDRLUR"],["ULULDRDLRULUL","ULULURULDLRULUL"],["DRURDRULDLRUL","DRURDRULDLDURUL"],["RULULRDRURULD","RULULRDRDRLURUD"],["ULULUDRDULDLU","ULULURLDRDULDLU"],["RDRDLUDRULURU","RLDRURDRDRULURU"],["RULDRURDRLDRUL","RDRDLULURLDRDRUL"],["URDLULDLDLRURU","LRURDLULDLDLRURU"],["DLDRURUDLULURU","DLDRURULRDLULURU"],["ULDLUDRDLRULDRU","ULDLURLDRDLRULDRU"],["ULULDLRDLDURULD","ULULDLUDRDLDURULD"],["ULURDLULDURDRLD","ULURDLULDURDRDRLD"],["ULUDRURURDLDLDR","ULUDRURURDLDRULDR"],["ULULRDRDLULDLRUR","LDULULRDRDLULDLRUR"],["DRDLDLDURDRDLURU","DRDLDLDRLURDRDLURU"],["RULDLULURDRUDLDU","RULDLULURDRUDLDRLU"],["ULDLDLRULULULDRL","LRULULDLDURULULDRL"],["RDLDRLURDRLDRL","DURDLDRLURDRLDRL"],["ULULDRURULDRULD","ULULDRURDLULDRULD"],["RURLURURDULDLU","RURULRULURDULDLU"],["URULULURLDRUDR","URULULURDLRURUDR"]];
  assert.equal(core.finishRoute(1, solutions[1][0]), null);
  assert.equal(core.finishRoute(0, 'X'), null);
  assert.equal(core.finishRoute(0, 'RLUDU'), null);
  solutions.forEach(([direct, detour], i) => {
    assert.equal(core.finishRoute(i, direct).reward, [29, 59].includes(i) ? 10 : 0);
    assert.equal(core.finishRoute(i, detour).reward, 0);
    assert.equal(core.finishRoute(i, detour), null);
    assert.equal(game.bakery.deliveries, i + 1);
    assert.equal(core.isBranchUnlocked("winter_greenhouse"), i >= 11);
  });
  assert.ok(core.isBranchUnlocked('winter_greenhouse'));
  assert.equal(game.bakery.nodes.AC.unlocked, false);
  const restored = core.migrateState(JSON.parse(JSON.stringify(core.state)));
  assert.equal(restored.eventProgress.newyear_2027.bakery.medals, 2 ** 30 - 1);
  assert.equal(restored.eventProgress.newyear_2027.bakery.deliveries, solutions.length);
  assert.equal(restored.eventProgress.newyear_2027.bakery.extraMedals, 2 ** 30 - 1);
  assert.equal(restored.crystals, 20);
});

test('Workshop keeps phase progress and companions through migration', () => {
  const {core} = loadGame('?event=newyear_2027');
  const s = core.state;
  s.crystals = 50;
  assert.equal(core.improveStage(0), false);
  s.unlockedBranches.winter_greenhouse = true;
  s.crystalSince = Date.now()-36*3600000;
  for(const i of [0,1,2]) {
    for(let n=0;n<3;n++) assert.ok(core.improveStage(i));
    assert.equal(core.improveStage(i), false);
    assert.ok(Math.abs(core.phases()[1]-.5)<.001);
  }
  assert.equal(core.crystalPeriod,54*3600000);
  assert.ok(core.selectPet('fox') && core.selectPet('fox'));
  assert.equal(s.crystals,9);
  const restored = core.migrateState(JSON.parse(JSON.stringify(s)));
  assert.equal(restored.pet,'fox');
  assert.equal(restored.stages.join(','),'3,3,3');
});

test('Map bonus exchange, persistence, no ads and expired claims', () => {
  const {core,ctx} = loadGame();
  const s = core.state;
  const next = () => { s.mapEventCooldown=0; ctx.frame(); return core.activeEvent; };
  const first = next();
  assert.equal(core.claimMapEvent(first,'exchange'),false);
  s.crystals = 1;
  assert.ok(core.claimMapEvent(first,'exchange'));
  assert.equal(s.crystals,0);
  assert.equal(core.claimMapEvent(first,'pass'),false);
  assert.equal(core.migrateState(JSON.parse(JSON.stringify(s))).bonusPasses,4);
  s.runEarned=150000;
  assert.ok(core.doPrestige());
  assert.equal(s.bonusPasses,4);
  s.noAds = true;
  assert.ok(core.claimMapEvent(next()));
  s.noAds = false;
  for(let n=4;n>0;n--) assert.ok(core.claimMapEvent(next(),'pass'));
  assert.equal(core.claimMapEvent(next(),'pass'),false);
});

test('Map bonus requires completed ad and blocks concurrent spends', () => {
  const {core,ctx} = loadGame();
  let reward,close;
  const gm=ctx.GameModules, get=gm.get;
  gm.get=id=>id==='sdk'?{showRewarded(r,c){reward=r;close=c;}}:get(id);
  core.state.mapEventCooldown=0;
  core.state.bonusPasses=1;
  ctx.frame();
  const event=core.activeEvent;
  assert.ok(core.claimMapEvent(event,'ad'));
  assert.equal(core.claimMapEvent(event,'pass'),false);
  close();
  assert.equal(core.activeEvent,event);
  assert.ok(core.claimMapEvent(event,'ad'));
  reward(); close();
  assert.equal(core.activeEvent,null);
  assert.equal(core.state.bonusPasses,1);
});

test('All themed kitchens have reachable inputs and complete at least one batch in 20 minutes', () => {
  for(const theme of ['classic','aurora','cherry']) {
    const {core,ctx,data}=loadGame();
    let now=Date.now();
    ctx.Date=class extends Date { static now(){return now;} };
    const s=core.state;
    s.theme=theme;
    const seen=new Set();
    for (const z of data.ZONES) {
      assert.ok(!seen.has(z.id));
      for(const id of Object.keys(core.recipeFor(z))) assert.ok(seen.has(id),theme+' '+z.id+' <- '+id);
      seen.add(z.id);
      Object.assign(s.zones[z.id], {unlocked:true,level:1});
      const skin=z.region==='farm'?theme:'classic';
      for(const file of ['fresh/'+skin+'_'+z.id,'village/'+(z.region==='farm'?theme:'island')+'_'+z.id])
        assert.ok(fs.existsSync(path.join(__dirname,'../assets/'+file+'.webp')),file);
    }
    assert.equal(data.ZONES.filter(z=>z.region==='farm').length,21);
    for(let i=0;i<2400;i++){now+=500;ctx.frame();}
    for(const id of seen) assert.ok(s.craftedCounts[id]>0,theme+' '+id);
  }
});

test('Returning pizza and ramen kitchens get missing suppliers once',()=>{
  const {core,data}=loadGame();
  const old=JSON.parse(JSON.stringify(core.state));
  for(const id of ['tomato','herb','flour','egg','sauce','dough','pasta','veggie'])delete old.zones[id];
  old.zones.pizza.unlocked=old.zones.ramen.unlocked=true;
  const next=core.migrateState(old);
  for(const id of ['dough','sauce','herb','veggie','pasta'])assert.ok(next.zones[id].unlocked);
  assert.equal(core.recipeFor(data.getZone('pizza')).fish,undefined);
  next.zones.dough.level=7;
  assert.equal(core.migrateState(next).zones.dough.level,7);
});

console.log(`\nEvents tests: ${passed} pass, 0 fail`);
