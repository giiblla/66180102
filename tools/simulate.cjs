#!/usr/bin/env node
"use strict";

// Deterministic economy balance simulator for «Лапки и Грядки» (Paws & Patches).
// Loads the real js/data.js and js/core.js via Node vm — zero external deps,
// zero edits to game files, no Math.random.

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

function createSimEnv({ goldenPaws = 0, prestigeCount = 0, talents = null } = {}) {
  let clock = 1_800_000_000_000;
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }

  const storage = new Map();
  const factories = {};
  const win = {
    GameModules: {
      register(name, factory) { factories[name] = factory; },
      log() {}
    },
    addEventListener() {}
  };

  const sandbox = {
    window: win,
    Date: FakeDate,
    Math,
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
  for (const rel of ["js/data.js", "js/core.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), ctx, { filename: rel });
  }

  const data = factories.data();
  const i18nStub = { getLang: () => "ru", t: (k) => k };
  const sdkStub = { saveCloud: () => Promise.resolve({ written: false }), submitScore: () => Promise.resolve({ ok: false }), submitScores: () => Promise.resolve({ ok: false }) };
  const gm = {
    log() {},
    get(name) {
      if (name === "data") return data;
      if (name === "i18n") return i18nStub;
      if (name === "sdk") return sdkStub;
      return null;
    }
  };
  const core = factories.core(gm);
  core.boot();

  if (prestigeCount > 0 || goldenPaws > 0 || talents) {
    core.state.prestigeCount = prestigeCount;
    core.state.goldenPaws = goldenPaws;
    core.state.totalGoldenPaws = goldenPaws;
    if (talents) {
      for (const [k, v] of Object.entries(talents)) core.state.talents[k] = v;
    }
    if (talents && talents.paw_start) {
      core.state.coins = 25 + talents.paw_start * 500;
      core.state.runEarned = core.state.coins;
    }
  }

  return {
    core,
    data,
    advanceClock(sec) { clock += sec * 1000; },
    now: () => clock
  };
}

function fmtMin(sec) {
  if (sec === null || sec === undefined) return "—";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = sec / 60;
  return m >= 100 ? `${Math.round(m)}m` : `${m.toFixed(1)}m`;
}

function zoneNetMarginAudit(env) {
  const { core, data } = env;
  const rows = [];
  for (const z of data.ZONES) {
    // Compare base unit price (level 1, no prestige/tech) vs sum of ingredient base prices.
    const unitPrice = z.basePrice;
    let ingCost = 0;
    const reqEntries = Object.entries(z.req || {});
    for (const [rid, qty] of reqEntries) {
      const rz = data.ZONES.find(x => x.id === rid);
      if (rz) ingCost += rz.basePrice * qty;
    }
    const margin = unitPrice - ingCost;
    const marginPct = unitPrice > 0 ? (margin / unitPrice) * 100 : 0;
    const profitPerSec = margin / z.baseTime;
    rows.push({
      id: z.id,
      tier: z.tier,
      unlockCost: z.unlockCost,
      baseTime: z.baseTime,
      unitPrice,
      ingCost,
      margin,
      marginPct,
      profitPerSec,
      negative: margin < 0
    });
  }
  return rows;
}

function zonePaybackAudit(env) {
  const { core, data } = env;
  // Temporarily unlock all zones at lv 1 to inspect pure level 1 -> 2, 10 -> 11 payback.
  for (const z of data.ZONES) {
    core.state.zones[z.id] = { unlocked: true, level: 1, progress: 0, isWorking: false };
  }
  const out = [];
  for (const z of data.ZONES) {
    const p1 = core.getZoneUnitPrice(z);
    const t1 = core.getZoneCycleTime(z);
    const r1 = p1 / t1;
    const cost1to2 = core.calcUpgradeCost(z, 1).cost;

    core.state.zones[z.id].level = 2;
    const r2 = core.getZoneUnitPrice(z) / core.getZoneCycleTime(z);
    const d1 = r2 - r1;
    const payback1 = d1 > 0 ? cost1to2 / d1 : Infinity;

    core.state.zones[z.id].level = 10;
    const r10 = core.getZoneUnitPrice(z) / core.getZoneCycleTime(z);
    const cost10to11 = core.calcUpgradeCost(z, 1).cost;
    core.state.zones[z.id].level = 11;
    const r11 = core.getZoneUnitPrice(z) / core.getZoneCycleTime(z);
    const d10 = r11 - r10;
    const payback10 = d10 > 0 ? cost10to11 / d10 : Infinity;

    core.state.zones[z.id].level = 1;
    out.push({ id: z.id, tier: z.tier, cost1to2, incLv1: r1, delta1: d1, payback1, cost10to11, delta10: d10, payback10 });
  }
  return out;
}

function simulateRun({
  label,
  maxMinutes = 240,
  stepSec = 10,
  tapsPerSec = 0.8,
  efficiency = 1.0, // optimal = 1.0, average = 0.55 (less optimal upgrade timing)
  talents = null,
  prestigeCount = 0,
  goldenPaws = 0,
  stopAtPrestige = false
}) {
  const env = createSimEnv({ goldenPaws, prestigeCount, talents });
  const { core, data } = env;
  const maxSec = maxMinutes * 60;

  const unlockTimes = { wheat: 0 };
  let prestigeTime = null;
  let prestigePaws = 0;

  // For simplicity & exactness with core.js formulas:
  // Each step computes steady-state net income/sec across unlocked zones using core.getEconomyStats()
  // plus active tap boost (each tap shaves progress off the highest-value unlocked raw zone).
  // We greedily buy the best unlock or upgrade (or tech) available.
  const canAffordUnlock = (z) => !core.state.zones[z.id].unlocked && core.state.coins >= z.unlockCost;

  for (let t = stepSec; t <= maxSec; t += stepSec) {
    env.advanceClock(stepSec);

    // Compute real income rate using core.js getZoneUnitPrice / getZoneCycleTime
    let rawPerSec = 0;
    let chainBonus = 0;
    for (const z of data.ZONES) {
      const zs = core.state.zones[z.id];
      if (!zs || !zs.unlocked) continue;
      const p = core.getZoneUnitPrice(z);
      const cyc = core.getZoneCycleTime(z);
      const rate = p / cyc;
      if (Object.keys(z.req || {}).length === 0) {
        rawPerSec += rate;
      } else {
        // Check all direct ingredients are unlocked
        const allIngOk = Object.keys(z.req).every(rid => core.state.zones[rid] && core.state.zones[rid].unlocked);
        if (allIngOk) {
          // Approximate net profit contribution weighted by ingredient availability
          let ingCost = 0;
          let bottleneck = 1;
          for (const [rid, qty] of Object.entries(z.req)) {
            const rz = data.ZONES.find(x => x.id === rid);
            if (!rz) continue;
            ingCost += core.getZoneUnitPrice(rz) * qty;
            const rRate = 1 / core.getZoneCycleTime(rz);
            const needRate = qty / cyc;
            bottleneck = Math.min(bottleneck, rRate / Math.max(needRate, 1e-9));
          }
          const margin = Math.max(0, p - ingCost);
          chainBonus += (margin / cyc) * Math.min(1, bottleneck);
        }
      }
    }

    // Active tapping speeds up the best unlocked raw zone proportionally (each tap = +0.35s progress in real game)
    const tapBoost = tapsPerSec > 0 ? Math.min(rawPerSec * 0.65, rawPerSec * tapsPerSec * 0.35) : 0;
    const earned = (rawPerSec + chainBonus + tapBoost) * stepSec * efficiency;
    core.state.coins += earned;
    core.state.runEarned += earned;
    core.state.totalEarned += earned;

    // Decision step: try unlocks first (optimal buys soonest high-ROI unlock; average follows tier order)
    let bought = true;
    let guard = 0;
    while (bought && guard < 20) {
      bought = false;
      guard++;

      // Unlocks
      const unlockable = data.ZONES.filter(canAffordUnlock);
      if (unlockable.length > 0) {
        const pick = efficiency >= 0.9
          ? unlockable.sort((a, b) => (b.basePrice / b.baseTime / b.unlockCost) - (a.basePrice / a.baseTime / a.unlockCost))[0]
          : unlockable[0];
        if (core.unlockZone(pick.id)) {
          unlockTimes[pick.id] = t;
          bought = true;
          continue;
        }
      }

      // Tech upgrades (affordable & profitable)
      for (const td of data.TECH || []) {
        const cur = core.state.tech[td.id] || 0;
        if (cur >= td.max) continue;
        const cost = Math.round(td.baseCost * Math.pow(td.mult || 2.2, cur));
        if (core.state.coins >= cost * (efficiency >= 0.9 ? 1.0 : 1.5)) {
          if (core.buyTech(td.id)) { bought = true; break; }
        }
      }
      if (bought) continue;

      // Zone level upgrades: pick best ROI (marginal $/s per coin)
      let bestZ = null;
      let bestScore = 0;
      for (const z of data.ZONES) {
        const zs = core.state.zones[z.id];
        if (!zs || !zs.unlocked) continue;
        const cost = core.calcUpgradeCost(z, 1).cost;
        if (cost > core.state.coins) continue;
        // Avoid over-spending on upgrades if a cheap unlock is < 1.5x away
        const nextUnlock = data.ZONES.find(u => !core.state.zones[u.id].unlocked);
        if (efficiency >= 0.9 && nextUnlock && cost > nextUnlock.unlockCost * 0.6 && core.state.coins >= nextUnlock.unlockCost * 0.45) {
          continue;
        }
        const curRate = core.getZoneUnitPrice(z) / core.getZoneCycleTime(z);
        zs.level += 1;
        const nextRate = core.getZoneUnitPrice(z) / core.getZoneCycleTime(z);
        zs.level -= 1;
        const roi = (nextRate - curRate) / Math.max(1, cost);
        const score = efficiency >= 0.9 ? roi : (1 / Math.max(1, cost));
        if (score > bestScore) { bestScore = score; bestZ = z; }
      }
      if (bestZ && core.buyUpgrade(bestZ.id, 1)) {
        bought = true;
      }
    }

    // Check first prestige milestone (150,000 runEarned)
    if (prestigeTime === null && core.getPendingPaws() >= 1) {
      prestigeTime = t;
      prestigePaws = core.getPendingPaws();
      if (stopAtPrestige) break;
    }
  }

  // Detect walls (>30 min between consecutive unlocked zones in order)
  const ordered = data.ZONES.map(z => ({ id: z.id, t: unlockTimes[z.id] ?? null }));
  const walls = [];
  let prevT = 0;
  for (const item of ordered) {
    if (item.t === null) {
      walls.push({ id: item.id, gapMin: null, note: "not unlocked in window" });
      break;
    }
    const gapMin = (item.t - prevT) / 60;
    if (gapMin > 30) {
      walls.push({ id: item.id, gapMin: Number(gapMin.toFixed(1)), atMin: Number((item.t / 60).toFixed(1)) });
    }
    prevT = item.t;
  }

  return {
    label,
    maxMinutes,
    finalCoins: Math.round(core.state.coins),
    finalRunEarned: Math.round(core.state.runEarned),
    unlockTimes,
    prestigeTime,
    prestigePaws,
    walls
  };
}

function main() {
  const baseEnv = createSimEnv();
  const margins = zoneNetMarginAudit(baseEnv);
  const paybacks = zonePaybackAudit(createSimEnv());

  const opt = simulateRun({ label: "Optimal (active)", maxMinutes: 360, stepSec: 10, tapsPerSec: 1.5, efficiency: 1.0 });
  const avg = simulateRun({ label: "Average (casual)", maxMinutes: 360, stepSec: 10, tapsPerSec: 0.4, efficiency: 0.65 });

  // Prestige progression (1, 2, 3 prestiges): invest earned paws greedily into paw_income (cost 1), paw_speed (cost 1)
  const pStages = [
    { name: "Run 0 (0 prestiges)", prestigeCount: 0, goldenPaws: 0, talents: {} },
    { name: "After Prestige 1 (1 paw → paw_income lv1)", prestigeCount: 1, goldenPaws: 0, talents: { paw_income: 1 } },
    { name: "After Prestige 2 (2 paws → income lv1, speed lv1)", prestigeCount: 2, goldenPaws: 0, talents: { paw_income: 1, paw_speed: 1 } },
    { name: "After Prestige 3 (4 paws → income lv3, speed lv1)", prestigeCount: 3, goldenPaws: 0, talents: { paw_income: 3, paw_speed: 1 } }
  ];
  const prestigeResults = pStages.map(st =>
    simulateRun({
      label: st.name,
      maxMinutes: 180,
      stepSec: 5,
      tapsPerSec: 1.5,
      efficiency: 1.0,
      prestigeCount: st.prestigeCount,
      goldenPaws: st.goldenPaws,
      talents: st.talents,
      stopAtPrestige: true
    })
  );

  console.log("=== PAWS & PATCHES ECONOMY SIMULATION (deterministic) ===");
  console.log("\n-- 1. ZONE UNLOCK TIMES (no donation, no prestige, 6h window) --");
  console.log("zone       | tier | unlock   | optimal  | average");
  for (const z of baseEnv.data.ZONES) {
    console.log(
      `${z.id.padEnd(10)} | T${z.tier}   | ${String(z.unlockCost).padStart(8)} | ${fmtMin(opt.unlockTimes[z.id]).padStart(8)} | ${fmtMin(avg.unlockTimes[z.id]).padStart(8)}`
    );
  }

  console.log("\n-- 2. FIRST PRESTIGE (threshold 150,000 runEarned) --");
  console.log(`Optimal: ${fmtMin(opt.prestigeTime)} -> ${opt.prestigePaws} paw(s)`);
  console.log(`Average: ${fmtMin(avg.prestigeTime)} -> ${avg.prestigePaws} paw(s)`);

  console.log("\n-- 3. WALLS (>30m gap or not unlocked in 6h) --");
  console.log("Optimal walls:", JSON.stringify(opt.walls));
  console.log("Average walls:", JSON.stringify(avg.walls));

  console.log("\n-- 4. CRAFT CHAIN MARGIN AUDIT (lv1 base price vs ingredient base sum) --");
  const neg = margins.filter(m => m.negative);
  console.log(`Negative-margin zones: ${neg.length}`);
  for (const m of margins) {
    if (m.ingCost > 0) {
      console.log(`  ${m.id.padEnd(8)} T${m.tier}: price=${String(m.unitPrice).padStart(6)} ing=${String(m.ingCost).padStart(5)} margin=${String(m.margin).padStart(6)} (${m.marginPct.toFixed(1)}%) $/s=${m.profitPerSec.toFixed(1)}`);
    }
  }

  console.log("\n-- 5. UPGRADE PAYBACK TIME (lv1->2 and lv10->11) --");
  for (const p of paybacks) {
    console.log(`  ${p.id.padEnd(8)} T${p.tier}: lv1->2 cost=${String(p.cost1to2).padStart(8)} payback=${fmtMin(p.payback1).padStart(7)} | lv10->11 cost=${String(p.cost10to11).padStart(9)} payback=${fmtMin(p.payback10).padStart(7)}`);
  }

  console.log("\n-- 6. PRESTIGE ACCELERATION (optimal, to next prestige) --");
  for (const pr of prestigeResults) {
    console.log(`  ${pr.label}: ${fmtMin(pr.prestigeTime)} (${pr.prestigePaws} paw)`);
  }

  if (process.argv.includes("--json")) {
    console.log("\nJSON_SUMMARY:" + JSON.stringify({ opt, avg, margins, paybacks, prestigeResults }));
  }
}

main();
