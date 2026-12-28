window.GameModules.register("sdk", (GM) => {
  const cfg = Object.assign({
    starsBackendUrl: "",
    channelUrl: "",
    adsgramRewardedBlockId: "",
    adsgramInterstitialBlockId: "",
    debug: false,
    interstitialCooldownMs: 150000,
    rewardedCooldownMs: 20000,
    rewardedDailyLimit: 20,
    cloudSaveIntervalMs: 30000,
    cloudTimeoutMs: 3500,
    saveKey: "paws_patches_save_v8"
  }, window.GAME_CONFIG || {});

  const isDebug = Boolean(GM.isDebug || cfg.debug);

  function detectTelegram() {
    try {
      const tgApp = window.Telegram && window.Telegram.WebApp;
      if (tgApp && typeof tgApp.initData === "string" && tgApp.initData.length > 0) {
        return true;
      }
      const query = (window.location.search || "") + "&" + (window.location.hash || "");
      return /tgWebAppData=/.test(query);
    } catch (_) {
      return false;
    }
  }

  const PLATFORM = detectTelegram() ? "telegram" : "standalone";
  let isRealSdk = false;
  let readyCalled = false;
  let lastInterstitialAt = 0;
  let lastRewardedAtMem = 0;
  let rewardedDayMem = "";
  let rewardedCountMem = 0;
  let lastCloudWriteAt = 0;
  let lastCloudSignature = "";
  let cloudWriteChain = Promise.resolve();
  let platformLang = null;
  let tg = null;
  let adsgramRewarded = null;
  let adsgramInterstitial = null;

  function safeStorageGet(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }

  function pauseGame(on) {
    const core = GM.get("core");
    if (core && typeof core.setPaused === "function") {
      core.setPaused(on, "ad");
    }
  }

  function ensureAdsgramInit() {
    if (PLATFORM !== "telegram") return;
    if (!window.Adsgram || typeof window.Adsgram.init !== "function") {
      if (isDebug && GM.log) GM.log("WARN", "Adsgram SDK not_loaded (window.Adsgram missing)");
      return;
    }
    const rewId = cfg.adsgramRewardedBlockId ? String(cfg.adsgramRewardedBlockId).trim() : "";
    const intId = cfg.adsgramInterstitialBlockId ? String(cfg.adsgramInterstitialBlockId).trim() : "";
    try {
      if (!adsgramRewarded && rewId) {
        adsgramRewarded = window.Adsgram.init({ blockId: rewId });
        if (isDebug && GM.log) GM.log("INFO", "Adsgram rewarded initialized: " + rewId);
      }
      if (!adsgramInterstitial && intId) {
        adsgramInterstitial = window.Adsgram.init({ blockId: intId });
        if (isDebug && GM.log) GM.log("INFO", "Adsgram interstitial initialized: " + intId);
      }
    } catch (e) {
      if (GM.log) GM.log("WARN", "Adsgram init warning", e);
    }
  }

  function trackAnalytics(name, props) {
    const analytics = GM.get("analytics");
    if (analytics && typeof analytics.track === "function") {
      try { analytics.track(name, props || {}); } catch (_) {}
    }
  }

  function applyTelegramSafeArea(webApp) {
    try {
      const sa = webApp.safeAreaInset || {};
      const csa = webApp.contentSafeAreaInset || {};
      const top = Math.max(sa.top || 0, csa.top || 0);
      const bot = Math.max(sa.bottom || 0, csa.bottom || 0);
      document.documentElement.style.setProperty("--tg-safe-top", top + "px");
      document.documentElement.style.setProperty("--tg-safe-bottom", bot + "px");
    } catch (_) {}
  }

  function getCatalogSync() {
    const i18n = GM.get("i18n");
    const t = (k, fb) => (i18n && typeof i18n.t === "function" ? i18n.t(k) : fb);
    return [
      { id: "moon_20", icon: "◆", stars: 25, price: "25 ★", title: t("moon_pack", "20 Moon Crystals"), desc: t("moon_desc", "") },
      { id: "paws_10",      icon: "🐾", stars: 15, price: "15 ★", title: t("products.paws_10.title", "10 Golden Paws"),      desc: t("products.paws_10.desc", "") },
      { id: "starter_pack", icon: "🎁", stars: 25, price: "25 ★", title: t("products.starter_pack.title", "Starter Pack"),   desc: t("products.starter_pack.desc", "") },
      { id: "paws_50",      icon: "💎", stars: 50, price: "50 ★", title: t("products.paws_50.title", "50 Golden Paws"),      desc: t("products.paws_50.desc", "") },
      { id: "no_ads",       icon: "✨", stars: 75, price: "75 ★", title: t("products.no_ads.title", "Remove Ads"),           desc: t("products.no_ads.desc", "") }
    ];
  }

  async function init() {
    if (PLATFORM === "telegram" && window.Telegram && window.Telegram.WebApp) {
      tg = window.Telegram.WebApp;
      isRealSdk = true;
      try {
        tg.ready();
        tg.expand();
        if (tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code) {
          platformLang = tg.initDataUnsafe.user.language_code;
        }
        applyTelegramSafeArea(tg);
        if (typeof tg.onEvent === "function") {
          tg.onEvent("safeAreaChanged", () => applyTelegramSafeArea(tg));
          tg.onEvent("contentSafeAreaChanged", () => applyTelegramSafeArea(tg));
        }
      } catch (e) {
        GM.log && GM.log("WARN", "Telegram WebApp init warning", e);
      }

      ensureAdsgramInit();
    }
    return isRealSdk;
  }

  function ready() {
    if (readyCalled) return;
    readyCalled = true;
    try {
      if (PLATFORM === "telegram" && tg && typeof tg.ready === "function") {
        tg.ready();
      }
    } catch (_) {}
  }

  function gameplayStart() {}
  function gameplayStop() {}

  // Telegram CloudStorage caps a single value at 4096 chars. Saves are split into
  // chunks; the small manifest is written last, so a broken write never replaces
  // a previously complete cloud save.
  const CLOUD_CHUNK_SIZE = 3800;
  const cloudPartKey = (i) => `${cfg.saveKey}__p${i}`;
  const cloudMetaKey = `${cfg.saveKey}__meta`;

  function parseSave(raw) {
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      return obj && typeof obj === "object" ? obj : null;
    } catch (_) {
      return null;
    }
  }

  function tgCloudGet(key) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        if (t) clearTimeout(t);
        resolve(val);
      };
      const t = typeof setTimeout === "function" ? setTimeout(() => done(null), Math.max(500, Number(cfg.cloudTimeoutMs) || 3500)) : null;
      try {
        tg.CloudStorage.getItem(key, (err, val) => done(err || !val ? null : String(val)));
      } catch (_) {
        done(null);
      }
    });
  }

  function tgCloudSet(key, val) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        if (t) clearTimeout(t);
        resolve(ok);
      };
      const t = typeof setTimeout === "function" ? setTimeout(() => done(false), Math.max(500, Number(cfg.cloudTimeoutMs) || 3500)) : null;
      try {
        tg.CloudStorage.setItem(key, val, (err, ok) => done(!err && ok !== false));
      } catch (_) {
        done(false);
      }
    });
  }

  async function readCloudSave() {
    if (PLATFORM !== "telegram" || !tg || !tg.CloudStorage) return null;

    const manifestRaw = await tgCloudGet(cloudMetaKey);
    if (manifestRaw) {
      let manifest = null;
      try { manifest = JSON.parse(manifestRaw); } catch (_) {}
      const parts = manifest && manifest.v === 1 ? manifest.parts : 0;
      if (Number.isInteger(parts) && parts > 0 && parts <= 32) {
        let joined = "";
        let complete = true;
        for (let i = 0; i < parts; i++) {
          const part = await tgCloudGet(cloudPartKey(i));
          if (part === null || part.length > CLOUD_CHUNK_SIZE) { complete = false; break; }
          joined += part;
        }
        const obj = complete && manifest.len === joined.length ? parseSave(joined) : null;
        if (obj) return obj;
        GM.log && GM.log("WARN", "Chunked cloud save is incomplete; trying legacy key");
      }
    }

    // Backward compatibility with saves written before chunking was added.
    return parseSave(await tgCloudGet(cfg.saveKey));
  }

  async function writeCloudSave(raw) {
    if (PLATFORM !== "telegram" || !tg || !tg.CloudStorage) return { written: false, reason: "not_telegram" };
    const parts = [];
    for (let i = 0; i < raw.length; i += CLOUD_CHUNK_SIZE) {
      parts.push(raw.slice(i, i + CLOUD_CHUNK_SIZE));
    }
    if (!parts.length || parts.length > 32) return { written: false, reason: "invalid_size" };

    for (let i = 0; i < parts.length; i++) {
      if (!(await tgCloudSet(cloudPartKey(i), parts[i]))) {
        return { written: false, reason: "part_write_failed" };
      }
    }
    const manifest = JSON.stringify({ v: 1, parts: parts.length, len: raw.length });
    if (!(await tgCloudSet(cloudMetaKey, manifest))) return { written: false, reason: "manifest_write_failed" };
    return { written: true, parts: parts.length };
  }

  function cloudSignature(state) {
    try {
      const copy = Object.assign({}, state);
      delete copy.updatedAt;
      return JSON.stringify(copy);
    } catch (_) {
      return "";
    }
  }

  async function saveCloud(state, forceCloud = false) {
    if (!state) return { written: false, reason: "no_state" };
    if (PLATFORM !== "telegram" || !tg || !tg.CloudStorage) return { written: false, reason: "not_telegram" };

    const raw = JSON.stringify(state);
    const signature = cloudSignature(state);
    const force = Boolean(forceCloud);
    const interval = Math.max(0, Number(cfg.cloudSaveIntervalMs) || 30000);

    cloudWriteChain = cloudWriteChain.then(async () => {
      const now = Date.now();
      if (!force && lastCloudWriteAt > 0 && now - lastCloudWriteAt < interval) {
        return { written: false, reason: "throttled" };
      }
      if (!force && signature === lastCloudSignature) return { written: false, reason: "unchanged" };

      lastCloudWriteAt = now;
      const result = await writeCloudSave(raw);
      if (result.written) {
        lastCloudSignature = signature;
      } else {
        lastCloudWriteAt = 0;
        GM.log && GM.log("WARN", `Cloud save skipped: ${result.reason}`);
      }
      return result;
    }).catch((err) => {
      lastCloudWriteAt = 0;
      GM.log && GM.log("WARN", "Cloud save failed", err);
      return { written: false, reason: "exception" };
    });
    return cloudWriteChain;
  }

  async function loadCloud() {
    const localObj = parseSave(safeStorageGet(cfg.saveKey));
    const cloudObj = await readCloudSave();
    if (cloudObj && localObj) {
      const cTs = Number.isFinite(cloudObj.updatedAt) ? cloudObj.updatedAt : 0;
      const lTs = Number.isFinite(localObj.updatedAt) ? localObj.updatedAt : 0;
      return cTs >= lTs ? cloudObj : localObj;
    }
    return cloudObj || localObj;
  }

  function leaderboardEndpoint(path) {
    const custom = cfg.leaderboardUrl && String(cfg.leaderboardUrl).trim();
    if (custom) {
      const base = custom.replace(/\/+$/, "").replace(/\/leaderboard$/i, "");
      return base + path;
    }
    if (hasStarsBackend()) return starsEndpoint(path);
    return "";
  }

  function hasLeaderboardBackend() {
    return Boolean(leaderboardEndpoint("/leaderboard"));
  }

  async function submitScore(totalGoldenPaws) {
    const score = Number(totalGoldenPaws);
    if (!Number.isFinite(score) || score < 0) return { ok: false, reason: "bad_score" };
    if (PLATFORM !== "telegram" || !tg || !tg.initData || !hasLeaderboardBackend()) {
      return { ok: false, reason: "offline" };
    }
    try {
      const resp = await fetch(leaderboardEndpoint("/leaderboard/submit"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tg.initData || "",
          totalGoldenPaws: Math.floor(score)
        })
      });
      if (!resp.ok) {
        let code = "";
        try { const e = await resp.json(); code = (e && (e.code || e.error)) || ""; } catch (_) {}
        if (resp.status === 403 && code === "init_data_expired") {
          return { ok: false, reason: "init_data_expired" };
        }
        return { ok: false, reason: "http_" + resp.status };
      }
      const data = await resp.json();
      return data && data.ok === true ? data : { ok: false, reason: "bad_response" };
    } catch (_) {
      return { ok: false, reason: "network" };
    }
  }

  async function getLeaderboard() {
    if (!hasLeaderboardBackend()) return { ok: false, reason: "offline" };
    const initData = PLATFORM === "telegram" && tg && tg.initData ? tg.initData : "";
    try {
      const url = leaderboardEndpoint("/leaderboard");
      const resp = initData
        ? await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ initData })
          })
        : await fetch(url, { method: "GET" });
      if (!resp.ok) return { ok: false, reason: "http_" + resp.status };
      const data = await resp.json();
      if (!data || data.ok !== true || !Array.isArray(data.entries)) {
        return { ok: false, reason: "bad_response" };
      }
      return { ok: true, entries: data.entries };
    } catch (_) {
      return { ok: false, reason: "network" };
    }
  }

  function submitScores(paws) {
    return submitScore(paws);
  }

  function getLocalDayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function getAdStats(core) {
    const today = getLocalDayKey();
    if (core && core.state) {
      if (!core.state.adStats || typeof core.state.adStats !== "object") {
        core.state.adStats = { day: today, rewardedCount: 0, lastRewardedAt: 0 };
      }
      if (core.state.adStats.day !== today) {
        core.state.adStats.day = today;
        core.state.adStats.rewardedCount = 0;
      }
      return core.state.adStats;
    }
    if (rewardedDayMem !== today) {
      rewardedDayMem = today;
      rewardedCountMem = 0;
    }
    return {
      day: rewardedDayMem,
      get rewardedCount() { return rewardedCountMem; },
      set rewardedCount(v) { rewardedCountMem = v; },
      get lastRewardedAt() { return lastRewardedAtMem; },
      set lastRewardedAt(v) { lastRewardedAtMem = v; }
    };
  }

  function recordRewardedShown(core, now) {
    const stats = getAdStats(core);
    stats.rewardedCount = (Number(stats.rewardedCount) || 0) + 1;
    stats.lastRewardedAt = now;
    if (core && typeof core.saveGame === "function") {
      try { core.saveGame(); } catch (_) {}
    }
  }

  function showRewarded(onReward, onClose, onError, placement) {
    const core = GM.get("core");
    const place = placement || "unknown";
    const fail = (reason) => {
      if (typeof onError === "function") onError(reason || "unavailable");
      if (typeof onClose === "function") onClose();
    };

    if (core && core.state && core.state.noAds) {
      if (typeof onReward === "function") onReward();
      if (typeof onClose === "function") onClose();
      return;
    }

    const now = Date.now();
    const stats = getAdStats(core);
    if (stats.lastRewardedAt > 0 && now - stats.lastRewardedAt < cfg.rewardedCooldownMs) {
      trackAnalytics("ad_limit_reached", { placement: place, reason: "cooldown" });
      fail("cooldown");
      return;
    }
    if ((Number(stats.rewardedCount) || 0) >= cfg.rewardedDailyLimit) {
      trackAnalytics("ad_limit_reached", { placement: place, reason: "daily_limit" });
      fail("daily_limit");
      return;
    }

    ensureAdsgramInit();
    if (PLATFORM === "telegram" && adsgramRewarded) {
      let rewarded = false;
      let errReason = null;
      pauseGame(true);
      Promise.resolve()
        .then(() => adsgramRewarded.show())
        .then((res) => {
          if (res && res.done === true) {
            rewarded = true;
            recordRewardedShown(core, Date.now());
            trackAnalytics("ad_watch", { placement: place });
          } else {
            errReason = "not_done";
            if (isDebug && GM.log) {
              const detail = res ? (res.description || (res.error ? String(res.error) : "not_done")) : "empty_response";
              GM.log("WARN", "Adsgram rewarded not_done: " + detail);
            }
            trackAnalytics("ad_error", { placement: place, reason: "not_done" });
          }
        })
        .catch((err) => {
          errReason = "sdk_error";
          if (isDebug && GM.log) {
            const detail = err ? (err.description || err.message || String(err)) : "unknown_error";
            GM.log("WARN", "Adsgram rewarded error: " + detail);
          }
          trackAnalytics("ad_error", { placement: place, reason: "sdk_error" });
        })
        .finally(() => {
          pauseGame(false);
          if (rewarded) {
            if (typeof onReward === "function") onReward();
          } else if (typeof onError === "function") {
            onError(errReason || "unavailable");
          }
          if (typeof onClose === "function") onClose();
        });
      return;
    }

    if (isDebug) {
      recordRewardedShown(core, now);
      if (typeof onReward === "function") onReward();
      if (typeof onClose === "function") onClose();
      return;
    }

    fail("unavailable");
  }

  function showInterstitial(onClose) {
    const core = GM.get("core");
    if (core && core.state && core.state.noAds) {
      if (typeof onClose === "function") onClose();
      return;
    }
    if (core && typeof core.canShowInterstitial === "function" && !core.canShowInterstitial()) {
      if (typeof onClose === "function") onClose();
      return;
    }
    const now = Date.now();
    if (now - lastInterstitialAt < cfg.interstitialCooldownMs) {
      if (typeof onClose === "function") onClose();
      return;
    }

    ensureAdsgramInit();
    if (PLATFORM === "telegram" && adsgramInterstitial) {
      lastInterstitialAt = now;
      pauseGame(true);
      Promise.resolve()
        .then(() => adsgramInterstitial.show())
        .then(() => { trackAnalytics("ad_watch", { placement: "interstitial" }); })
        .catch((err) => {
          if (isDebug && GM.log) {
            const detail = err ? (err.description || err.message || String(err)) : "unknown_error";
            GM.log("WARN", "Adsgram interstitial error: " + detail);
          }
          trackAnalytics("ad_error", { placement: "interstitial", reason: "sdk_error" });
        })
        .finally(() => {
          pauseGame(false);
          if (typeof onClose === "function") onClose();
        });
      return;
    }

    if (typeof onClose === "function") onClose();
  }

  async function getCatalog() {
    return getCatalogSync();
  }

  function hasStarsBackend() {
    return Boolean(cfg.starsBackendUrl && String(cfg.starsBackendUrl).trim().length > 0);
  }

  function starsEndpoint(path) {
    let base = String(cfg.starsBackendUrl || "").trim().replace(/\/+$/, "");
    if (/\/create-invoice$/i.test(base)) base = base.slice(0, -"/create-invoice".length);
    return base + path;
  }

  async function claimGrants() {
    if (PLATFORM !== "telegram" || !hasStarsBackend() || !tg) return { ok: false, grants: [], reason: "unavailable" };
    try {
      const resp = await fetch(starsEndpoint("/claim"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: tg.initData || "" })
      });
      if (!resp.ok) return { ok: false, grants: [], reason: "http_" + resp.status };
      const data = await resp.json();
      if (!data || data.ok !== true || !Array.isArray(data.grants)) return { ok: false, grants: [], reason: "bad_response" };
      return { ok: true, grants: data.grants };
    } catch (_) {
      return { ok: false, grants: [], reason: "network" };
    }
  }

  async function redeemPromo(code) {
    if (PLATFORM !== "telegram" || !hasStarsBackend() || !tg) return { ok:false, reason:"unavailable" };
    try {
      const resp = await fetch(starsEndpoint("/promo"), { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ initData:tg.initData || "", code:String(code || "") }) });
      const data = await resp.json();
      return resp.ok ? data : { ok:false, reason:"http_"+resp.status };
    } catch (_) { return { ok:false, reason:"network" }; }
  }

  async function syncCommunity(startParam) {
    if (PLATFORM !== "telegram" || !hasStarsBackend() || !tg) return { ok:false, reason:"unavailable" };
    try {
      const resp = await fetch(starsEndpoint("/promo"), { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ initData:tg.initData || "", action:"sync", startParam:String(startParam || getStartParam() || "") }) });
      const data = await resp.json();
      return resp.ok ? data : { ok:false, reason:"http_"+resp.status };
    } catch (_) { return { ok:false, reason:"network" }; }
  }
  async function ackCommunity(ids) {
    if (PLATFORM !== "telegram" || !hasStarsBackend() || !tg) return {ok:false,reason:"unavailable"};
    try { const resp=await fetch(starsEndpoint("/promo"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData||"",action:"community_ack",ids})}); return await resp.json(); } catch (_) { return {ok:false,reason:"network"}; }
  }

  async function ackGrants(chargeIds) {
    if (PLATFORM !== "telegram" || !hasStarsBackend() || !tg) return { ok: false, reason: "unavailable" };
    if (!Array.isArray(chargeIds) || !chargeIds.length) return { ok: true, acked: 0 };
    try {
      const resp = await fetch(starsEndpoint("/claim-ack"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: tg.initData || "", chargeIds: chargeIds.slice(0, 100) })
      });
      if (!resp.ok) return { ok: false, reason: "http_" + resp.status };
      const data = await resp.json();
      return data && data.ok === true ? { ok: true, acked: Number(data.acked) || 0 } : { ok: false, reason: "bad_response" };
    } catch (_) {
      return { ok: false, reason: "network" };
    }
  }

  async function buyItem(productId) {
    if (PLATFORM === "telegram") {
      if (!hasStarsBackend()) {
        return { ok: false, reason: "coming_soon" };
      }
      if (!tg || typeof tg.openInvoice !== "function") {
        return { ok: false, reason: "unavailable" };
      }
      try {
        const resp = await fetch(cfg.starsBackendUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId,
            initData: tg.initData || ""
          })
        });
        if (!resp.ok) {
          let errCode = "";
          try { const e = await resp.json(); errCode = (e && (e.code || e.error)) || ""; } catch (_) {}
          if (resp.status === 403 && errCode === "init_data_expired") {
            trackAnalytics("iap_unavailable", { product: productId, http: resp.status, code: "init_data_expired" });
            return { ok: false, reason: "init_data_expired" };
          }
          trackAnalytics("iap_unavailable", { product: productId, http: resp.status });
          return { ok: false, reason: "unavailable" };
        }
        const data = await resp.json();
        if (!data || !data.invoiceUrl) { trackAnalytics("iap_unavailable", { product: productId, http: 200 }); return { ok: false, reason: "unavailable" }; }
        return await new Promise((resolve) => {
          tg.openInvoice(data.invoiceUrl, async (status) => {
            if (status === "paid") {
              trackAnalytics("iap_paid", { product: productId });
              // Fulfillment is server-authoritative: fetch grants recorded by the Telegram webhook.
              // A short retry covers the race where openInvoice reports "paid" before the webhook lands.
              let claimed = { ok: false, grants: [] };
              for (let attempt = 0; attempt < 4; attempt++) {
                claimed = await claimGrants();
                if (claimed.ok && claimed.grants.length > 0) break;
                if (attempt < 3) await new Promise(r => setTimeout(r, 1500));
              }
              // Single clean polling loop; UI applies returned grants directly without re-polling.
              const hasGrants = claimed.ok && claimed.grants.length > 0;
              resolve({ ok: true, demo: false, productId, grants: hasGrants ? claimed.grants : [], pending: !hasGrants });
            } else {
              trackAnalytics("iap_not_paid", { product: productId, status: String(status || "cancelled").slice(0, 24) });
              resolve({ ok: false, reason: status || "cancelled" });
            }
          });
        });
      } catch (_) {
        trackAnalytics("iap_unavailable", { product: productId, http: 0 });
        return { ok: false, reason: "unavailable" };
      }
    }

    if (isDebug) {
      return { ok: true, demo: true, productId };
    }
    return { ok: false, reason: "unavailable" };
  }


  const REF_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

  function parseStartParam(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const m = /^ref_([A-Za-z0-9_-]{1,32})$/.exec(trimmed);
    if (!m) return null;
    return { referrerId: m[1] };
  }

  function getStartParam() {
    try {
      const sp = tg && tg.initDataUnsafe && typeof tg.initDataUnsafe.start_param === "string"
        ? tg.initDataUnsafe.start_param
        : "";
      if (sp) return sp;
    } catch (_) {}
    try {
      const params = new URLSearchParams(window.location.search || "");
      const tgParam = params.get("tgWebAppStartParam") || params.get("startapp") || "";
      if (tgParam) return tgParam;
      const ref = params.get("ref") || "";
      if (ref && REF_ID_RE.test(ref)) return "ref_" + ref;
    } catch (_) {}
    return "";
  }

  function getReferralId() {
    try {
      const id = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id;
      if (id !== undefined && id !== null && REF_ID_RE.test(String(id))) return String(id);
    } catch (_) {}
    return "";
  }

  const CHANNEL_URL_RE = /^https:\/\/t\.me\/[A-Za-z0-9_]{3,}$/;

  function getChannelUrl() {
    const raw = cfg.channelUrl ? String(cfg.channelUrl).trim() : "";
    return CHANNEL_URL_RE.test(raw) ? raw : "";
  }

  function openChannel() {
    const url = getChannelUrl();
    if (!url) return { ok: false, reason: "not_configured" };
    try {
      if (PLATFORM === "telegram" && tg && typeof tg.openTelegramLink === "function") {
        tg.openTelegramLink(url);
        return { ok: true, mode: "telegram", url };
      }
      if (typeof window !== "undefined" && typeof window.open === "function") {
        window.open(url, "_blank", "noopener,noreferrer");
        return { ok: true, mode: "browser", url };
      }
    } catch (_) {
      return { ok: false, reason: "open_failed" };
    }
    return { ok: false, reason: "unavailable" };
  }

  function getShareUrl(userId) {
    const uid = userId !== undefined && userId !== null && REF_ID_RE.test(String(userId)) ? String(userId) : getReferralId();
    const rawBot = cfg.botUsername ? String(cfg.botUsername).trim().replace(/^@+/, "") : "";
    if (/^[A-Za-z0-9_]{3,64}$/.test(rawBot)) {
      return uid ? `https://t.me/${rawBot}?startapp=ref_${encodeURIComponent(uid)}` : `https://t.me/${rawBot}`;
    }
    try {
      const base = window.location.origin + window.location.pathname;
      return uid ? `${base}?startapp=ref_${encodeURIComponent(uid)}` : base;
    } catch (_) {
      return "";
    }
  }

  async function copyText(text) {
    const str = String(text == null ? "" : text);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_) {}
    try {
      if (typeof document !== "undefined" && document.createElement) {
        const ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand && document.execCommand("copy");
        document.body.removeChild(ta);
        return Boolean(ok);
      }
    } catch (_) {}
    return false;
  }

  async function shareFarm(text, url) {
    const shareUrl = url || getShareUrl();
    const shareText = String(text || "");
    if (PLATFORM === "telegram") {
      const tgShare = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
      try {
        if (tg && typeof tg.openTelegramLink === "function") {
          tg.openTelegramLink(tgShare);
          return { ok: true, mode: "telegram", url: shareUrl };
        }
        if (typeof window !== "undefined" && typeof window.open === "function") {
          window.open(tgShare, "_blank", "noopener,noreferrer");
          return { ok: true, mode: "telegram", url: shareUrl };
        }
      } catch (_) {}
    }
    const copied = await copyText(shareUrl ? `${shareText}
${shareUrl}` : shareText);
    return { ok: copied, mode: copied ? "clipboard" : "manual", url: shareUrl };
  }

  async function restorePurchases() {
    const claimed = await claimGrants();
    return claimed.ok ? claimed.grants : [];
  }

  return {
    init,
    initAsync: init, // Alias for compatibility with older boot.js
    ready,
    gameplayStart,
    gameplayStop,
    isReal: () => isRealSdk,
    isTelegram: () => PLATFORM === "telegram",
    hasStarsBackend,
    claimGrants,
    redeemPromo, syncCommunity, ackCommunity,
    ackGrants,
    getPlatform: () => PLATFORM,
    getPlatformLang: () => platformLang,
    saveCloud,
    loadCloud,
    submitScores,
    submitScore,
    getLeaderboard,
    hasLeaderboardBackend,
    parseStartParam,
    getStartParam,
    getReferralId,
    getChannelUrl,
    openChannel,
    getShareUrl,
    copyText,
    shareFarm,
    showRewarded,
    showInterstitial,
    getCatalog,
    buyItem,
    purchase: buyItem,
    restorePurchases
  };
});
