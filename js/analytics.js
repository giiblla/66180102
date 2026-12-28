window.GameModules.register("analytics", (GM) => {
  const cfg = Object.assign({ analyticsUrl: "" }, window.GAME_CONFIG || {});
  const ENDPOINT = String(cfg.analyticsUrl || "").trim();
  const QUEUE_KEY = "paws_patches_analytics_q";
  const CLIENT_ID_KEY = "paws_patches_anon_id_v1";
  const LEGACY_ANON_KEY = "paws_patches_analytics_id";
  const INSTALL_KEY = "paws_patches_install_day";
  const LAST_DAY_KEY = "paws_patches_last_open_day";
  const FLUSH_DELAY_MS = 5000;
  const HEARTBEAT_MS = 600000;
  const MAX_QUEUE = 100;
  const MAX_BATCH = 25;

  let started = false;
  let queue = [];
  let timer = null;
  let heartbeatTimer = null;
  let flushing = false;
  const sessionId = randomId();
  let campaign = "";

  // Active-time tracking (pauses when tab/window is hidden).
  let activeAccumMs = 0;
  let activeSinceMs = null;
  let sessionEndSentForHide = false;

  function randomId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        const a = new Uint8Array(16);
        window.crypto.getRandomValues(a);
        return Array.from(a, b => b.toString(16).padStart(2, "0")).join("");
      }
    } catch (_) {}
    return "a" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (_) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (_) {} }
  function lsRemove(k) { try { window.localStorage.removeItem(k); } catch (_) {} }

  function isHidden() {
    try {
      return typeof document !== "undefined" && document.hidden === true;
    } catch (_) {
      return false;
    }
  }

  function resumeActiveTimer() {
    if (activeSinceMs === null && !isHidden()) {
      activeSinceMs = Date.now();
    }
  }

  function pauseActiveTimer() {
    if (activeSinceMs !== null) {
      const delta = Date.now() - activeSinceMs;
      if (delta > 0 && delta < 24 * 60 * 60 * 1000) activeAccumMs += delta;
      activeSinceMs = null;
    }
  }

  function getActiveDurationSec() {
    let totalMs = activeAccumMs;
    if (activeSinceMs !== null) {
      const delta = Date.now() - activeSinceMs;
      if (delta > 0 && delta < 24 * 60 * 60 * 1000) totalMs += delta;
    }
    return Math.max(0, Math.round(totalMs / 1000));
  }

  function todayKey(now) {
    const d = new Date(now);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Random anonymous clientId stored in localStorage; never includes Telegram ID, name, or email.
  function clientId() {
    let id = lsGet(CLIENT_ID_KEY);
    if (!id) {
      id = lsGet(LEGACY_ANON_KEY) || randomId();
      lsSet(CLIENT_ID_KEY, id);
    }
    return id;
  }

  // Only flat primitive properties; never send tokens, initData, names or contacts.
  function sanitize(props) {
    const out = {};
    if (!props || typeof props !== "object") return out;
    for (const [k, v] of Object.entries(props)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(k)) continue;
      if (/token|initdata|secret|password|auth|phone|email|username/i.test(k)) continue;
      if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 120)) out[k] = v;
    }
    return out;
  }

  function loadQueue() {
    try {
      const q = JSON.parse(lsGet(QUEUE_KEY) || "[]");
      return Array.isArray(q) ? q.filter(e => e && typeof e.n === "string").slice(-MAX_QUEUE) : [];
    } catch (_) { return []; }
  }

  function persistQueue() {
    if (queue.length) lsSet(QUEUE_KEY, JSON.stringify(queue));
    else lsRemove(QUEUE_KEY);
  }

  function platform() {
    const sdk = GM.get("sdk");
    if (sdk && typeof sdk.getPlatform === "function") { try { return sdk.getPlatform(); } catch (_) {} }
    return "web";
  }

  function lang() {
    const i18n = GM.get("i18n");
    if (i18n && typeof i18n.getLang === "function") { try { return i18n.getLang(); } catch (_) {} }
    return "unknown";
  }

  function enqueue(name, props) {
    if (!ENDPOINT || typeof name !== "string" || !name) return null;
    const cid = clientId();
    const ev = {
      n: name.slice(0, 64),
      ts: Date.now(),
      sid: sessionId,
      cid,
      platform: platform(),
      lang: lang(),
      p: sanitize(props)
    };
    queue.push(ev);
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    persistQueue();
    return ev;
  }

  function track(name, props) {
    if (!ENDPOINT) return false;
    if (!enqueue(name, props)) return false;
    if (timer === null) {
      timer = setTimeout(() => { timer = null; flush(); }, FLUSH_DELAY_MS);
    }
    return true;
  }

  async function flush(useBeacon = false) {
    if (!ENDPOINT || !queue.length || flushing) return false;
    const batch = queue.slice(0, MAX_BATCH);
    const body = JSON.stringify({ v: 1, events: batch });
    let ok = false;
    if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try { ok = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain;charset=UTF-8" })); } catch (_) { ok = false; }
    } else if (typeof fetch === "function") {
      flushing = true;
      try {
        const resp = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body, keepalive: true });
        ok = !!(resp && resp.ok);
      } catch (_) { ok = false; } finally { flushing = false; }
    }
    if (ok) {
      queue = queue.filter(e => !batch.includes(e));
      persistQueue();
    }
    return ok;
  }

  function sendSessionEnd() {
    pauseActiveTimer();
    const dur = getActiveDurationSec();
    enqueue("session_end", { duration_sec: dur });
    flush(true);
  }

  function startHeartbeat() {
    if (heartbeatTimer !== null) return;
    heartbeatTimer = setInterval(() => {
      if (isHidden()) return;
      resumeActiveTimer();
      track("session_heartbeat", { duration_sec: getActiveDurationSec() });
    }, HEARTBEAT_MS);
  }

  function boot() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const raw = params.get("campaign") || params.get("utm_source") || "";
      campaign = /^[a-z0-9_-]{1,32}$/i.test(raw) ? raw.toLowerCase() : "";
    } catch (_) { campaign = ""; }
    if (campaign) track("campaign_open", { campaign });
    if (started) return;
    started = true;
    if (!ENDPOINT) return; // analytics is a complete no-op until a collector URL is configured
    queue = loadQueue();
    resumeActiveTimer();
    const now = Date.now();
    let installDay = lsGet(INSTALL_KEY);
    const firstOpen = !installDay;
    if (firstOpen) { installDay = todayKey(now); lsSet(INSTALL_KEY, installDay); }
    const lastDay = lsGet(LAST_DAY_KEY);
    lsSet(LAST_DAY_KEY, todayKey(now));
    track("open", { first: firstOpen });
    if (!firstOpen && lastDay && lastDay !== todayKey(now)) {
      const days = Math.max(1, Math.round((Date.parse(todayKey(now)) - Date.parse(installDay)) / 86400000));
      track("d1_return", { daysSinceInstall: days });
    }
    startHeartbeat();
    const core = GM.get("core");
    if (core && typeof core.on === "function") {
      core.on((type, payload) => {
        if (type === "track" && payload && payload.name) track(payload.name, payload.props);
      });
    }
    if (typeof window.addEventListener === "function") {
      window.addEventListener("pagehide", () => {
        if (!sessionEndSentForHide) {
          sessionEndSentForHide = true;
          sendSessionEnd();
        } else {
          flush(true);
        }
      });
      window.addEventListener("pageshow", () => {
        sessionEndSentForHide = false;
        resumeActiveTimer();
      });
    }
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          sessionEndSentForHide = true;
          sendSessionEnd();
        } else {
          sessionEndSentForHide = false;
          resumeActiveTimer();
        }
      });
    }
    if (queue.length) flush();
  }

  return {
    boot,
    track,
    flush,
    getActiveDurationSec,
    isEnabled: () => Boolean(ENDPOINT),
    get clientId() { return clientId(); },
    get sessionId() { return sessionId; },
    get queue() { return queue.slice(); }
  };
});
