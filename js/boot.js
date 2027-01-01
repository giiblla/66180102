(function () {
  const logs = [];
  const registry = {};
  const loadOrder = [
    "js/i18n.js",
    "js/data.js",
    "js/progression-v9-data.js",
    "js/sdk.js",
    "js/svg-assets.js",
    "js/events-config.js",
    "js/core.js",
    "js/analytics.js",
    "js/routes.js", "js/routes-ui.js", "js/ui.js"
  ];

  const isDebug = (() => {
    try {
      const qs = new URLSearchParams(window.location.search).get("debug") === "1";
      const cfgDbg = Boolean(window.GAME_CONFIG && window.GAME_CONFIG.debug);
      return qs || cfgDbg;
    } catch (_) {
      return false;
    }
  })();

  function ts() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  function log(level, message, err) {
    const detail = err ? " | " + (err.stack || err.message || String(err)) : "";
    const line = `[${ts()}] [${level}] ${message}${detail}`;
    logs.push(line);
    if (isDebug) {
      if (level === "ERROR") console.error(line);
      else if (level === "WARN") console.warn(line);
      else console.log(line);
    }
    const el = document.getElementById("boot-log-content");
    if (el) el.textContent = logs.join("\n");
  }

  function showLogPanel() {
    if (!isDebug) return;
    const p = document.getElementById("boot-log-panel");
    const c = document.getElementById("boot-log-content");
    if (c) c.textContent = logs.join("\n");
    if (p) p.classList.remove("hidden");
  }

  function hideLogPanel() {
    const p = document.getElementById("boot-log-panel");
    if (p) p.classList.add("hidden");
  }

  window.GameModules = {
    logs,
    isDebug,
    log,
    showLogPanel,
    hideLogPanel,
    register(name, factory) {
      if (registry[name]) {
        log("WARN", `Module "${name}" overwritten`);
      }
      registry[name] = { name, factory, instance: null, status: "registered" };
      log("INFO", `Registered module "${name}"`);
    },
    get(name) {
      return registry[name] ? registry[name].instance : null;
    },
    status() {
      return Object.values(registry).map(m => ({ name: m.name, status: m.status }));
    }
  };

  window.addEventListener("error", (ev) => {
    log("ERROR", `Unhandled error: ${ev.message} (${ev.filename}:${ev.lineno})`);
    if (isDebug) showLogPanel();
  });

  window.addEventListener("unhandledrejection", (ev) => {
    log("ERROR", "Unhandled promise rejection", ev.reason);
    if (isDebug) showLogPanel();
  });

  function loadScript(src, timeoutMs = 8000) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (ok) log("INFO", `Loaded file: ${src}`);
        else log("ERROR", `Failed to load file: ${src}`, err);
        resolve({ ok, src });
      };
      const timer = setTimeout(() => done(false, new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
      const s = document.createElement("script");
      const versioned = /^(blob:|https?:|data:)/.test(src) ? src : src + "?v=9.03";
      s.src = versioned;
      s.async = false;
      s.onload = () => done(true);
      s.onerror = (e) => done(false, e);
      document.body.appendChild(s);
    });
  }

  async function initAll() {
    const order = ["i18n", "data", "progressionV9Data", "sdk", "svg", "core", "analytics", "routes", "routesUI", "ui"];
    let failed = 0;

    for (const src of loadOrder) {
      const res = await loadScript(src);
      if (!res.ok) failed++;
    }

    for (const name of order) {
      const entry = registry[name];
      if (!entry) {
        log("ERROR", `Module "${name}" is missing`);
        failed++;
        continue;
      }
      try {
        const res = entry.factory(window.GameModules);
        entry.instance = res;
        entry.status = "ok";
        log("INFO", `Initialized module "${name}" -> OK`);
      } catch (err) {
        entry.status = "error";
        failed++;
        log("ERROR", `Init failed for module "${name}"`, err);
      }
    }

    const i18n = window.GameModules.get("i18n");
    const core = window.GameModules.get("core");
    const ui = window.GameModules.get("ui");
    const sdk = window.GameModules.get("sdk");
    const analytics = window.GameModules.get("analytics");

    if (sdk && typeof sdk.init === "function") {
      try {
        await sdk.init();
        log("INFO", `SDK initialized: platform=${sdk.getPlatform ? sdk.getPlatform() : "unknown"}`);
      } catch (err) {
        log("WARN", "SDK init warning", err);
      }
    }

    if (i18n && typeof i18n.initLang === "function") {
      const platformLang = sdk && typeof sdk.getPlatformLang === "function" ? sdk.getPlatformLang() : null;
      i18n.initLang(platformLang);
    }

    let cloudLocked = false;
    if (core && ui) {
      try {
        if (sdk && typeof sdk.loadCloud === "function" && typeof core.setCloudLock === "function") {
          core.setCloudLock(true);
          cloudLocked = true;
        }
        core.boot();
        ui.boot();
        log("INFO", "Game started successfully.");
        if (analytics && typeof analytics.boot === "function") analytics.boot();
      } catch (err) {
        failed++;
        log("ERROR", "Game boot failed", err);
      }
    } else {
      log("ERROR", "Cannot start game: core or ui module unavailable.");
    }

    if (sdk) {
      try {
        if (typeof sdk.loadCloud === "function" && core && typeof core.applyRemoteSave === "function") {
          const remote = await Promise.race([
            sdk.loadCloud(),
            new Promise((resolve) => setTimeout(() => resolve(null), 4000))
          ]);
          if (remote && typeof remote === "object") {
            const localTs = (core.state && core.state.updatedAt) || 0;
            const remoteTs = Number.isFinite(remote.updatedAt) ? remote.updatedAt : 0;
            if (remoteTs > localTs) {
              core.applyRemoteSave(remote);
              log("INFO", "Applied newer cloud save.");
            }
          }
        }
      } catch (err) {
        log("WARN", "Cloud save load skipped", err);
      } finally {
        if (cloudLocked && core && typeof core.setCloudLock === "function") {
          core.setCloudLock(false);
        }
      }

      try {
        if (typeof sdk.ready === "function") sdk.ready();
        if (typeof sdk.gameplayStart === "function") sdk.gameplayStart();
      } catch (_) {}

      // Recover any purchases confirmed by the Telegram webhook while the game was closed
      // or on another device. Failures are non-fatal and never block the game.
      try {
        if (core && typeof core.syncCommunity === "function") await core.syncCommunity();
      } catch (err) { log("WARN", "Community sync skipped", err); }
      try {
        if (core && typeof core.syncGrants === "function" && typeof sdk.claimGrants === "function") {
          const sync = await core.syncGrants();
          if (sync && sync.ok) log("INFO", `Applied ${sync.applied} server-confirmed purchase grant(s).`);
          // Telegram may deliver the webhook after the first boot claim. Keep a
          // short recovery window so an old paid grant cannot remain pending
          // just because the Mini App opened during that race.
          if (sync && sync.ok && sync.applied === 0) {
            [2500, 7000, 15000].forEach((delay) => setTimeout(async () => {
              try {
                const retry = await core.syncGrants();
                if (retry && retry.applied > 0) log("INFO", `Recovered ${retry.applied} delayed purchase grant(s).`);
              } catch (err) { log("WARN", "Delayed purchase sync skipped", err); }
            }, delay));
          }
        }
      } catch (err) {
        log("WARN", "Purchase sync skipped", err);
      }
    }

    if (failed > 0 && isDebug) showLogPanel();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const closeBtn = document.getElementById("boot-log-close");
    const copyBtn = document.getElementById("boot-log-copy");
    if (closeBtn) closeBtn.onclick = hideLogPanel;
    if (copyBtn) {
      copyBtn.onclick = () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(logs.join("\n")).catch(() => {});
        }
      };
    }
    log("INFO", "Bootloader started. Loading modules...");
    initAll();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (!window.core || typeof core.syncGrants !== "function" || !window.sdk || typeof sdk.claimGrants !== "function") return;
    core.syncGrants().catch((err) => log("WARN", "Resume purchase sync skipped", err));
  });
})();





