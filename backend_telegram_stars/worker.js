// Cloudflare Worker for Telegram Stars (XTR) + Privacy-Safe Analytics & Stats Dashboard
// Pure JS, zero dependencies
// Env bindings required for Stars:
//   BOT_TOKEN       - Telegram Bot token from @BotFather (secret)
//   WEBHOOK_SECRET  - random secret passed to setWebhook(secret_token=...) (secret)
//   PAYMENTS        - KV namespace used to persist confirmed charges and grants
// Env bindings required for Stats Dashboard / GET /stats:
//   STATS_KEY       - random secret protecting GET /stats (secret; required)
//   ANALYTICS       - KV namespace for analytics events & daily aggregates (POST /analytics, GET /stats)
// Env bindings optional:
//   ALLOWED_ORIGIN  - e.g. "https://giiblla.github.io" (defaults to "*")
//   INIT_DATA_MAX_AGE_SEC - max age of Telegram initData (default 86400)

const PRODUCTS = {
  moon_20: {
    title: "20 Moon Crystals",
    description: "20 permanent Moon Crystals for themes and Ice Mail hints",
    stars: 25
  },
  paws_10: {
    title: "10 Golden Paws",
    description: "10 permanent Golden Paws for Royal Fair talents",
    stars: 15
  },
  starter_pack: {
    title: "Starter Pack",
    description: "25,000 coins + 20 Golden Paws",
    stars: 25
  },
  paws_50: {
    title: "50 Golden Paws",
    description: "50 permanent Golden Paws (best value)",
    stars: 50
  },
  no_ads: {
    title: "Remove Ads",
    description: "Claim all ad rewards instantly without videos",
    stars: 75
  }
};

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": (env && env.ALLOWED_ORIGIN) || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Stats-Key, X-Telegram-Init-Data"
  };
}

function jsonResponse(obj, status, env) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ "Content-Type": "application/json" }, corsHeaders(env))
  });
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Fast non-reversible hash for anonymous clientId deduplication in daily KV aggregates.
function hashClientId(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const enc = new TextEncoder();
  return crypto.subtle.sign("HMAC", key, enc.encode(message));
}

async function verifyTelegramInitData(initData, botToken, maxAgeSec = 86400) {
  if (typeof initData !== "string" || !initData || !botToken) return { ok: false, userId: null, reason: "missing" };
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, userId: null, reason: "no_hash" };

  params.delete("hash");
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const enc = new TextEncoder();
  const secretKey = await hmacSha256(enc.encode("WebAppData"), botToken);
  const computed = toHex(await hmacSha256(secretKey, dataCheckString));

  if (!safeEqual(computed, hash.toLowerCase())) return { ok: false, userId: null, reason: "bad_signature" };

  const authDate = Number(params.get("auth_date"));
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0) return { ok: false, userId: null, reason: "no_auth_date" };
  if (nowSec - authDate > maxAgeSec || authDate - nowSec > 300) return { ok: false, userId: null, reason: "expired" };

  let userId = null;
  let firstName = "";
  try {
    const user = JSON.parse(params.get("user") || "{}");
    userId = Number.isSafeInteger(user.id) ? user.id : null;
    firstName = typeof user.first_name === "string" ? user.first_name : "";
  } catch (_) {}
  if (!userId) return { ok: false, userId: null, reason: "no_user" };

  return { ok: true, userId, firstName, authDate };
}

function parseInvoicePayload(raw) {
  try {
    const payload = JSON.parse(raw || "{}");
    if (!payload || typeof payload !== "object" || typeof payload.productId !== "string") return null;
    if (!Object.prototype.hasOwnProperty.call(PRODUCTS, payload.productId)) return null;
    if (!Number.isSafeInteger(payload.userId)) return null;
    return { productId: payload.productId, userId: payload.userId, product: PRODUCTS[payload.productId] };
  } catch (_) {
    return null;
  }
}

function newNonce() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const INVOICE_RL_LIMIT = 10;
const INVOICE_RL_WINDOW_MS = 60_000;

async function sha256ShortHex(input) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input)));
  return [...new Uint8Array(buf)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function checkInvoiceRateLimit(env, userId) {
  if (!env || !env.PAYMENTS) return true;
  const key = "rl_inv:" + await sha256ShortHex(String(userId));
  const now = Date.now();
  let rec = null;
  try {
    rec = await env.PAYMENTS.get(key, "json");
  } catch (_) {
    return true;
  }
  if (!rec || typeof rec !== "object" || !Number.isFinite(rec.resetAt) || rec.resetAt <= now) {
    rec = { count: 1, resetAt: now + INVOICE_RL_WINDOW_MS };
  } else if (rec.count >= INVOICE_RL_LIMIT) {
    return false;
  } else {
    rec.count += 1;
  }
  try {
    await env.PAYMENTS.put(key, JSON.stringify(rec), { expirationTtl: 120 });
  } catch (_) {}
  return true;
}

async function handleCreateInvoice(request, env) {
  if (!env.BOT_TOKEN) {
    return jsonResponse({ error: "BOT_TOKEN not configured" }, 500, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400, env);
  }

  const product = body && Object.prototype.hasOwnProperty.call(PRODUCTS, body.productId) ? PRODUCTS[body.productId] : null;
  if (!product) {
    return jsonResponse({ error: "Unknown productId" }, 400, env);
  }

  const maxAge = Number(env.INIT_DATA_MAX_AGE_SEC) > 0 ? Number(env.INIT_DATA_MAX_AGE_SEC) : 86400;
  const auth = await verifyTelegramInitData(body.initData, env.BOT_TOKEN, maxAge);
  if (!auth.ok) {
    if (auth.reason === "expired") {
      return jsonResponse({ error: "init_data_expired", code: "init_data_expired" }, 403, env);
    }
    return jsonResponse({ error: "Invalid initData signature" }, 403, env);
  }

  const allowedByRateLimit = await checkInvoiceRateLimit(env, auth.userId);
  if (!allowedByRateLimit) {
    return jsonResponse({ ok: false, error: "rate_limited" }, 429, env);
  }

  const payload = JSON.stringify({
    productId: body.productId,
    userId: auth.userId,
    ts: Date.now(),
    nonce: newNonce()
  });

  let tgResp;
  try {
    tgResp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/createInvoiceLink`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: product.title,
        description: product.description,
        payload,
        currency: "XTR",
        prices: [{ label: product.title, amount: product.stars }]
      })
    });
  } catch (err) {
    console.error("createInvoiceLink network error", err && err.message);
    return jsonResponse({ error: "Telegram API unreachable" }, 502, env);
  }

  const tgJson = await tgResp.json();
  if (!tgJson || !tgJson.ok || !tgJson.result) {
    return jsonResponse({ error: "Telegram API error", detail: tgJson && tgJson.description }, 502, env);
  }

  return jsonResponse({ invoiceUrl: tgJson.result }, 200, env);
}

async function handleClaim(request, env) {
  if (!env.BOT_TOKEN) {
    return jsonResponse({ error: "BOT_TOKEN not configured" }, 500, env);
  }
  if (!env.PAYMENTS || typeof env.PAYMENTS.list !== "function") {
    return jsonResponse({ error: "PAYMENTS KV is not configured" }, 503, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400, env);
  }
  const maxAge = Number(env.INIT_DATA_MAX_AGE_SEC) > 0 ? Number(env.INIT_DATA_MAX_AGE_SEC) : 86400;
  const auth = await verifyTelegramInitData(body && body.initData, env.BOT_TOKEN, maxAge);
  if (!auth.ok) {
    if (auth.reason === "expired") {
      return jsonResponse({ error: "init_data_expired", code: "init_data_expired" }, 403, env);
    }
    return jsonResponse({ error: "Invalid initData signature" }, 403, env);
  }

  const pendingKey = `pending:${auth.userId}`;
  const grants = [];
  const seen = new Set();
  const addGrant = (g) => {
    if (!g || typeof g !== "object" || typeof g.chargeId !== "string" || !g.chargeId) return;
    if (!Object.prototype.hasOwnProperty.call(PRODUCTS, g.productId)) return;
    if (seen.has(g.chargeId)) return;
    seen.add(g.chargeId);
    grants.push({ chargeId: g.chargeId, productId: g.productId, ts: Number(g.ts) || 0 });
  };
  try {
    // `grant:<userId>:<chargeId>` keys are the source of truth. The small pending
    // index is only a cache: reading it exclusively loses a paid grant when two
    // webhook deliveries race on its read-modify-write. Always list the grant keys.
    let cursor;
    do {
      const page = await env.PAYMENTS.list({ prefix: `grant:${auth.userId}:`, cursor });
      for (const key of page.keys || []) {
        const raw = await env.PAYMENTS.get(key.name);
        if (!raw) continue;
        try { addGrant(JSON.parse(raw)); } catch (_) {}
      }
      cursor = page.list_complete === false ? page.cursor : undefined;
    } while (cursor);

    // Merge legacy pending entries (written before grant keys existed) and repair the cache.
    const idxRaw = await env.PAYMENTS.get(pendingKey);
    if (idxRaw) {
      try {
        const parsed = JSON.parse(idxRaw);
        if (Array.isArray(parsed)) parsed.forEach(addGrant);
      } catch (_) {}
    }
    const serialized = JSON.stringify(grants);
    if (typeof env.PAYMENTS.put === "function" && (grants.length > 0 || idxRaw !== null) && idxRaw !== serialized) {
      try {
        await env.PAYMENTS.put(pendingKey, serialized);
      } catch (_) {}
    }
  } catch (err) {
    console.error("PAYMENTS KV read failed", err && err.message);
    return jsonResponse({ error: "Storage error" }, 500, env);
  }
  return jsonResponse({ ok: true, grants }, 200, env);
}

async function handleClaimAck(request, env) {
  if (!env.BOT_TOKEN) {
    return jsonResponse({ error: "BOT_TOKEN not configured" }, 500, env);
  }
  if (!env.PAYMENTS || typeof env.PAYMENTS.put !== "function") {
    return jsonResponse({ error: "PAYMENTS KV is not configured" }, 503, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Invalid JSON" }, 400, env);
  }
  const maxAge = Number(env.INIT_DATA_MAX_AGE_SEC) > 0 ? Number(env.INIT_DATA_MAX_AGE_SEC) : 86400;
  const auth = await verifyTelegramInitData(body && body.initData, env.BOT_TOKEN, maxAge);
  if (!auth.ok) {
    if (auth.reason === "expired") {
      return jsonResponse({ error: "init_data_expired", code: "init_data_expired" }, 403, env);
    }
    return jsonResponse({ error: "Invalid initData signature" }, 403, env);
  }
  const ids = body && Array.isArray(body.chargeIds)
    ? body.chargeIds.filter((x) => typeof x === "string" && x.length > 0 && x.length <= 256).slice(0, 100)
    : [];
  if (!ids.length) return jsonResponse({ ok: true, acked: 0 }, 200, env);

  const ackSet = new Set(ids);
  const pendingKey = `pending:${auth.userId}`;
  try {
    const idxRaw = typeof env.PAYMENTS.get === "function" ? await env.PAYMENTS.get(pendingKey) : null;
    if (idxRaw) {
      const parsed = JSON.parse(idxRaw);
      if (Array.isArray(parsed)) {
        const next = parsed.filter((g) => g && !ackSet.has(g.chargeId));
        if (next.length !== parsed.length) {
          await env.PAYMENTS.put(pendingKey, JSON.stringify(next));
        }
      }
    }
    if (typeof env.PAYMENTS.delete === "function") {
      for (const cid of ackSet) {
        await env.PAYMENTS.delete(`grant:${auth.userId}:${cid}`);
      }
    }
  } catch (err) {
    console.error("PAYMENTS KV ack failed", err && err.message);
    return jsonResponse({ error: "Storage error" }, 500, env);
  }
  return jsonResponse({ ok: true, acked: ackSet.size }, 200, env);
}

async function handlePromo(request, env) {
  if (!env.COMMUNITY) return jsonResponse({ error: "COMMUNITY is not configured" }, 503, env);
  let body;
  try { body = await request.json(); } catch (_) { return jsonResponse({ error: "Invalid JSON" }, 400, env); }
  const auth = await verifyTelegramInitData(body && body.initData, env.BOT_TOKEN, 86400);
  if (!auth.ok) return jsonResponse({ error: "Invalid initData signature" }, 403, env);
  if (body && body.action === "sync") {
    try {
      const uid = String(auth.userId);
      const signedParams = new URLSearchParams(String(body.initData || ""));
      const start = String(signedParams.get("start_param") || "");
      const inviter = /^ref_([1-9][0-9]{0,15})$/.exec(start)?.[1] || null;
      await env.COMMUNITY.batch([
        env.COMMUNITY.prepare("INSERT OR IGNORE INTO players(uid,joined,inviter) VALUES(?1,unixepoch(),(SELECT uid FROM players WHERE uid=?2))").bind(uid, inviter && inviter !== uid ? inviter : null),
        env.COMMUNITY.prepare("INSERT OR IGNORE INTO rewards(uid,ticket,kind,amount) SELECT ?1,'invitee:'||?1,'invitee',3 FROM players WHERE uid=?1 AND inviter IS NOT NULL").bind(uid),
        env.COMMUNITY.prepare("INSERT OR IGNORE INTO rewards(uid,ticket,kind,amount) SELECT inviter,'inviter:'||uid,'inviter',3 FROM players WHERE uid=?1 AND inviter IS NOT NULL AND joined + 600 <= ?2").bind(uid,Number(signedParams.get('auth_date'))),
        env.COMMUNITY.prepare("UPDATE players SET qualified=1 WHERE uid=?1 AND qualified=0 AND inviter IS NOT NULL AND joined+600<=?2").bind(uid,Number(signedParams.get('auth_date')))
      ]);
      const pending = await env.COMMUNITY.prepare("SELECT rowid AS id, kind, amount FROM rewards WHERE uid=?1 AND delivered IS NULL ORDER BY rowid LIMIT 50").bind(uid).all();
      const stats = await env.COMMUNITY.prepare("SELECT COUNT(*) AS invited, COALESCE(SUM(qualified),0) AS qualified FROM players WHERE inviter=?1").bind(uid).first();
      const owned=await env.COMMUNITY.prepare("SELECT kind FROM rewards WHERE uid=? AND kind IN ('channel','friends','quiet','plush')").bind(uid).all();
      return jsonResponse({ ok: true, uid, owned:owned.results.map(r=>r.kind), pending: pending.results || [], stats: stats || { invited: 0, qualified: 0 } }, 200, env);
    } catch (_) { return jsonResponse({ ok: false, reason: "community_unavailable" }, 503, env); }
  }
  if (body && body.action === "community_ack") {
    try {
      const ids = Array.isArray(body.ids) ? body.ids.filter(Number.isInteger).slice(0,50) : [];
      if (ids.length) await env.COMMUNITY.prepare("UPDATE rewards SET delivered=unixepoch() WHERE uid=?1 AND rowid IN (" + ids.map(()=>"?").join(",") + ")").bind(String(auth.userId), ...ids).run();
      return jsonResponse({ ok:true, acked:ids.length },200,env);
    } catch (_) { return jsonResponse({ok:false,reason:"community_unavailable"},503,env); }
  }
  const code = String(body && body.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return jsonResponse({ ok: false, reason: "invalid" }, 200, env);
  const uid=String(auth.userId);
  try {
    const coupon = await env.COMMUNITY.prepare("SELECT code,kind,quota FROM coupons WHERE code=?1").bind(code).first();
    if (!coupon) return jsonResponse({ ok: false, reason: "invalid" }, 200, env);
    if (coupon.kind === "channel") {
      const channel = String(env.CHANNEL_USERNAME || "@paws_patches_news").replace(/^@/, "");
      const memberResp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent("@" + channel)}&user_id=${encodeURIComponent(auth.userId)}`);
      const memberJson = await memberResp.json().catch(() => null);
      const status = memberJson && memberJson.ok && memberJson.result && memberJson.result.status;
      if (!memberJson?.ok) return jsonResponse({ok:false,reason:'unavailable'},503,env);
      if (![ "creator", "administrator", "member"].includes(status)) return jsonResponse({ ok: false, reason: "channel_subscription_required" }, 200, env);
    }
    const result = await env.COMMUNITY.prepare(
      "INSERT OR IGNORE INTO rewards(uid,ticket,kind,amount) SELECT ?1,'promo:'||kind,kind,CASE WHEN kind='channel' THEN 5 ELSE 0 END FROM coupons c WHERE code=?2 AND (SELECT count(*) FROM rewards r WHERE r.kind=c.kind)<quota AND NOT EXISTS(SELECT 1 FROM rewards WHERE uid=?1 AND kind=c.kind)"
    ).bind(uid,code).run();
    if (!result.meta.changes) {
      const existing=await env.COMMUNITY.prepare('SELECT delivered FROM rewards WHERE uid=? AND kind=?').bind(uid,coupon.kind).first();
      if (!existing || existing.delivered!=null) return jsonResponse({ok:false,reason:existing?'used':'depleted'},200,env);
    }
    return jsonResponse({ok:true,kind:coupon.kind},200,env);
  } catch (err) { return jsonResponse({ error: "Community storage error" }, 500, env); }
}

async function sendTelegramMessage(env, chatId, text, replyMarkup) {
  if (!env.BOT_TOKEN || !chatId) return false;
  try {
    const body = { chat_id: chatId, text: String(text || "").slice(0, 4000) };
    if (replyMarkup) body.reply_markup = replyMarkup;
    const resp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!resp.ok) console.warn("sendMessage failed", resp.status);
    return resp.ok;
  } catch (err) {
    console.warn("sendMessage network error", err && err.message);
    return false;
  }
}

async function handleBotCommand(msg, env) {
  const rawText = typeof msg.text === "string" ? msg.text.trim() : "";
  if (!rawText.startsWith("/")) return;
  const chatId = msg.chat && msg.chat.id !== undefined ? msg.chat.id : (msg.from && msg.from.id);
  const fromId = msg.from && msg.from.id !== undefined ? String(msg.from.id) : "";
  if (!chatId) return;

  const parts = rawText.split(/\s+/);
  const cmd = parts[0].split("@")[0].toLowerCase();

  if (cmd === "/start") {
    const rawUrl = env.WEBAPP_URL ? String(env.WEBAPP_URL).trim() : "";
    const webAppUrl = /^https:\/\//.test(rawUrl) ? rawUrl : "https://giiblla.github.io/66180102/";
    await sendTelegramMessage(
      env,
      chatId,
      "🐾 Добро пожаловать в «Лапки и Грядки»! Нажмите кнопку ниже, чтобы открыть игру.",
      { inline_keyboard: [[{ text: "🌾 Играть", web_app: { url: webAppUrl } }]] }
    );
    return;
  }

  if (cmd === "/paysupport") {
    const contact = env.SUPPORT_CONTACT ? String(env.SUPPORT_CONTACT).trim() : "";
    const contactLine = contact
      ? `Контакт поддержки: ${contact}`
      : "Напишите прямо в этот чат поддержки, и мы проверим платёж.";
    await sendTelegramMessage(
      env,
      chatId,
      `Поддержка по платежам Telegram Stars:\nЧтобы запросить возврат, пришлите ID транзакции (telegram_payment_charge_id) или скриншот чека из Telegram.\n${contactLine}`
    );
    return;
  }

  if (cmd === "/refund") {
    const adminId = env.ADMIN_TELEGRAM_ID ? String(env.ADMIN_TELEGRAM_ID).trim() : "";
    if (!adminId || !/^[0-9]+$/.test(adminId) || !safeEqual(fromId, adminId)) {
      await sendTelegramMessage(env, chatId, "Недостаточно прав для выполнения команды.");
      return;
    }
    const chargeId = parts.length === 2 ? parts[1].trim() : "";
    if (!chargeId || chargeId.length > 256 || /\s/.test(chargeId)) {
      await sendTelegramMessage(env, chatId, "Использование: /refund <telegram_payment_charge_id>");
      return;
    }
    if (!env.PAYMENTS || typeof env.PAYMENTS.get !== "function" || typeof env.PAYMENTS.put !== "function") {
      await sendTelegramMessage(env, chatId, "PAYMENTS KV не настроен.");
      return;
    }
    const chargeKey = `charge:${chargeId}`;
    let record = null;
    try {
      const raw = await env.PAYMENTS.get(chargeKey);
      if (raw) record = JSON.parse(raw);
    } catch (_) {}
    if (!record || !Number.isSafeInteger(record.userId)) {
      await sendTelegramMessage(env, chatId, `Платёж не найден в KV: ${chargeId}`);
      return;
    }
    if (record.refunded) {
      await sendTelegramMessage(env, chatId, `Возврат по платежу ${chargeId} уже выполнен ранее.`);
      return;
    }

    try {
      const tgResp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/refundStarPayment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: record.userId, telegram_payment_charge_id: chargeId })
      });
      let tgJson = null;
      try { tgJson = await tgResp.json(); } catch (_) {}
      if (!tgResp.ok || !tgJson || tgJson.ok !== true) {
        const desc = (tgJson && tgJson.description) || `HTTP ${tgResp.status}`;
        await sendTelegramMessage(env, chatId, `Ошибка возврата ${chargeId}: ${desc}`);
        return;
      }
    } catch (err) {
      await sendTelegramMessage(env, chatId, `Сетевая ошибка refundStarPayment: ${(err && err.message) || "unknown"}`);
      return;
    }

    const updated = { ...record, refunded: true, refundedAt: new Date().toISOString() };
    try {
      await env.PAYMENTS.put(chargeKey, JSON.stringify(updated));
      if (typeof env.PAYMENTS.delete === "function") {
        await env.PAYMENTS.delete(`grant:${record.userId}:${chargeId}`);
      }
      const pendingKey = `pending:${record.userId}`;
      const pRaw = await env.PAYMENTS.get(pendingKey);
      if (pRaw) {
        const pList = JSON.parse(pRaw);
        if (Array.isArray(pList)) {
          const next = pList.filter((g) => g && g.chargeId !== chargeId);
          if (next.length !== pList.length) {
            await env.PAYMENTS.put(pendingKey, JSON.stringify(next));
          }
        }
      }
    } catch (err) {
      console.warn("KV refund update failed", err && err.message);
      await sendTelegramMessage(env, chatId, `Возврат в Telegram выполнен (${chargeId}), но обновить KV не удалось.`);
      return;
    }

    console.log("STARS_PAYMENT_REFUNDED", JSON.stringify({ chargeId, userId: record.userId }));
    await sendTelegramMessage(env, chatId, `✅ Возврат выполнен: ${chargeId} (user ${record.userId}).`);
  }
}

async function handleWebhook(request, env) {
  if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) {
    return new Response("Webhook is not configured", { status: 500 });
  }
  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!safeEqual(suppliedSecret, env.WEBHOOK_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  let update;
  try {
    update = await request.json();
  } catch (_) {
    return new Response("Bad JSON", { status: 400 });
  }

  if (update.pre_checkout_query) {
    const pq = update.pre_checkout_query;
    const payload = parseInvoicePayload(pq.invoice_payload);
    const fromId = Number(pq.from && pq.from.id);
    const valid = Boolean(
      payload &&
      payload.userId === fromId &&
      pq.currency === "XTR" &&
      Number(pq.total_amount) === payload.product.stars
    );
    const answer = { pre_checkout_query_id: pq.id, ok: valid };
    if (!valid) answer.error_message = "Invoice is no longer valid. Please create a new one.";
    try {
      await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/answerPreCheckoutQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answer)
      });
    } catch (err) {
      console.error("answerPreCheckoutQuery network error", err && err.message);
      return new Response("Telegram API unreachable", { status: 502 });
    }
    return new Response("OK", { status: 200 });
  }

  if (update.message && update.message.successful_payment) {
    const sp = update.message.successful_payment;
    const payload = parseInvoicePayload(sp.invoice_payload);
    const fromId = Number(update.message.from && update.message.from.id);
    const valid = Boolean(
      payload &&
      payload.userId === fromId &&
      sp.currency === "XTR" &&
      Number(sp.total_amount) === payload.product.stars &&
      typeof sp.telegram_payment_charge_id === "string" &&
      sp.telegram_payment_charge_id.length > 0
    );
    if (!valid) {
      console.warn("STARS_PAYMENT_IGNORED", JSON.stringify({
        userId: Number.isFinite(fromId) ? fromId : null,
        currency: sp.currency || null,
        totalAmount: Number.isFinite(Number(sp.total_amount)) ? Number(sp.total_amount) : null
      }));
      return new Response("OK", { status: 200 });
    }

    const record = {
      userId: payload.userId,
      productId: payload.productId,
      currency: sp.currency,
      totalAmount: sp.total_amount,
      telegramChargeId: sp.telegram_payment_charge_id,
      providerChargeId: sp.provider_payment_charge_id || null,
      createdAt: new Date().toISOString()
    };
    if (!env.PAYMENTS || typeof env.PAYMENTS.put !== "function") {
      // Without durable storage we cannot deliver grants; non-2xx lets Telegram retry later.
      console.error("PAYMENTS KV is not configured; payment cannot be delivered", record.telegramChargeId);
      return new Response("Storage not configured", { status: 500 });
    }
    // Idempotent records: Telegram may retry the same update/charge. Same key = same value.
    const grant = { chargeId: record.telegramChargeId, productId: record.productId, userId: record.userId, ts: Date.now() };
    try {
      await env.PAYMENTS.put(`charge:${record.telegramChargeId}`, JSON.stringify(record));
      await env.PAYMENTS.put(`grant:${record.userId}:${record.telegramChargeId}`, JSON.stringify(grant));
      const pendingKey = `pending:${record.userId}`;
      let list = [];
      if (typeof env.PAYMENTS.get === "function") {
        const prevRaw = await env.PAYMENTS.get(pendingKey);
        if (prevRaw) {
          try {
            const parsed = JSON.parse(prevRaw);
            if (Array.isArray(parsed)) list = parsed;
          } catch (_) {}
        }
      }
      if (!list.some((g) => g && g.chargeId === grant.chargeId)) {
        list.push({ chargeId: grant.chargeId, productId: grant.productId, ts: grant.ts });
        await env.PAYMENTS.put(pendingKey, JSON.stringify(list));
      }
    } catch (err) {
      console.error("PAYMENTS KV write failed", err && err.message);
      return new Response("Storage error", { status: 500 });
    }
    console.log("STARS_PAYMENT_CONFIRMED", JSON.stringify(record));
    return new Response("OK", { status: 200 });
  }

  if (update.message && typeof update.message.text === "string") {
    try {
      await handleBotCommand(update.message, env);
    } catch (err) {
      console.warn("Bot command handler error", err && err.message);
    }
    return new Response("OK", { status: 200 });
  }

  return new Response("OK", { status: 200 });
}

const MAX_ANALYTICS_BODY = 64 * 1024;
const MAX_ANALYTICS_EVENTS = 25;
const ANALYTICS_TTL_SEC = 90 * 24 * 60 * 60;
const STATS_DAY_TTL_SEC = 120 * 24 * 60 * 60;
const MAX_CIDS_PER_DAY = 5000;
const MAX_SESSIONS_PER_DAY = 1000;
const TRACKED_EVENTS = [
  "open",
  "d1_return",
  "first_tap",
  "first_craft",
  "zone_unlock",
  "upgrade",
  "ad_watch",
  "iap_grant",
  "campaign_open"
];
const TRACKED_EVENT_SET = new Set(TRACKED_EVENTS);

function emptyDayStats(day) {
  const counts = {};
  for (const name of TRACKED_EVENTS) counts[name] = 0;
  return {
    day,
    cids: [],
    counts,
    hours: new Array(24).fill(0),
    sessions: {}
  };
}

function normalizeDayStats(raw, day) {
  const base = emptyDayStats(day);
  if (!raw || typeof raw !== "object") return base;
  if (Array.isArray(raw.cids)) base.cids = raw.cids.filter((x) => typeof x === "string").slice(0, MAX_CIDS_PER_DAY);
  if (raw.counts && typeof raw.counts === "object") {
    for (const name of TRACKED_EVENTS) {
      const n = Number(raw.counts[name]);
      base.counts[name] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    }
  }
  if (Array.isArray(raw.hours) && raw.hours.length === 24) {
    base.hours = raw.hours.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    });
  }
  if (raw.sessions && typeof raw.sessions === "object" && !Array.isArray(raw.sessions)) {
    const entries = Object.entries(raw.sessions).slice(0, MAX_SESSIONS_PER_DAY);
    for (const [sid, info] of entries) {
      if (!info || typeof info !== "object") continue;
      const lastDur = Math.max(0, Math.min(86400, Math.round(Number(info.lastDur) || 0)));
      const startHour = Number.isInteger(info.startHour) && info.startHour >= 0 && info.startHour < 24 ? info.startHour : 0;
      base.sessions[sid.slice(0, 64)] = { lastDur, startHour };
    }
  }
  return base;
}

function sanitizeAnalyticsEvent(ev) {
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) return null;
  const n = typeof ev.n === "string" ? ev.n.slice(0, 64) : "";
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(n)) return null;
  const ts = Number.isFinite(Number(ev.ts)) ? Number(ev.ts) : Date.now();
  const pick = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const p = {};
  if (ev.p && typeof ev.p === "object" && !Array.isArray(ev.p)) {
    for (const [k, v] of Object.entries(ev.p).slice(0, 24)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(k)) continue;
      if (/token|initdata|secret|password|auth|phone|email|username/i.test(k)) continue;
      if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) p[k] = v;
      else if (typeof v === "string") p[k] = v.slice(0, 120);
      if (Object.keys(p).length >= 20) break;
    }
  }
  const cid = pick(ev.cid || ev.aid, 64);
  return { n, ts, sid: pick(ev.sid, 64), cid, aid: cid, platform: pick(ev.platform, 24), lang: pick(ev.lang, 8), p };
}

async function updateDailyAggregates(env, events) {
  if (!env.ANALYTICS || typeof env.ANALYTICS.get !== "function" || typeof env.ANALYTICS.put !== "function") return;
  const byDay = new Map();
  for (const ev of events) {
    const dt = new Date(ev.ts);
    if (Number.isNaN(dt.getTime())) continue;
    const day = dt.toISOString().slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ ev, hour: dt.getUTCHours() });
  }

  for (const [day, items] of byDay.entries()) {
    const key = `stats_day:${day}`;
    let parsed = null;
    try {
      const existing = await env.ANALYTICS.get(key);
      if (existing) parsed = JSON.parse(existing);
    } catch (_) {}
    const stats = normalizeDayStats(parsed, day);
    const cidSet = new Set(stats.cids);
    let dirty = false;

    for (const { ev, hour } of items) {
      if (ev.cid) {
        const h = hashClientId(ev.cid);
        if (!cidSet.has(h) && cidSet.size < MAX_CIDS_PER_DAY) {
          cidSet.add(h);
          stats.cids.push(h);
          dirty = true;
        }
      }
      if (TRACKED_EVENT_SET.has(ev.n)) {
        stats.counts[ev.n] = (stats.counts[ev.n] || 0) + 1;
        dirty = true;
      }
      if (ev.n === "open") {
        stats.hours[hour] = (stats.hours[hour] || 0) + 1;
        dirty = true;
      }
      if (ev.sid && (ev.n === "open" || ev.n === "session_heartbeat" || ev.n === "session_end")) {
        const dur = Number.isFinite(Number(ev.p.duration_sec))
          ? Math.max(0, Math.min(86400, Math.round(Number(ev.p.duration_sec))))
          : 0;
        const cur = stats.sessions[ev.sid];
        if (cur) {
          if (dur > cur.lastDur) { cur.lastDur = dur; dirty = true; }
          if (ev.n === "open" && cur.startHour !== hour) { cur.startHour = hour; dirty = true; }
        } else if (Object.keys(stats.sessions).length < MAX_SESSIONS_PER_DAY) {
          stats.sessions[ev.sid] = { lastDur: dur, startHour: hour };
          dirty = true;
        }
      }
    }

    if (dirty) {
      await env.ANALYTICS.put(key, JSON.stringify(stats), { expirationTtl: STATS_DAY_TTL_SEC });
    }
  }
}

async function handleAnalytics(request, env) {
  const allowedRaw = env && typeof env.ALLOWED_ORIGIN === "string" ? env.ALLOWED_ORIGIN.trim() : "";
  if (allowedRaw && allowedRaw !== "*") {
    const allowedList = allowedRaw.split(",").map(s => s.trim()).filter(Boolean);
    const origin = (request.headers.get("Origin") || "").trim();
    if (origin && !allowedList.includes(origin)) {
      return jsonResponse({ ok: false, error: "origin_forbidden" }, 403, env);
    }
  }
  const raw = await request.text();
  if (raw.length > MAX_ANALYTICS_BODY) {
    return jsonResponse({ ok: false, error: "Payload too large" }, 413, env);
  }
  let body;
  try { body = JSON.parse(raw); } catch (_) { return jsonResponse({ ok: false, error: "Invalid JSON" }, 400, env); }
  const events = body && body.v === 1 && Array.isArray(body.events) ? body.events.slice(0, MAX_ANALYTICS_EVENTS) : null;
  if (!events) return jsonResponse({ ok: false, error: "Invalid analytics payload" }, 400, env);

  const clean = events.map(sanitizeAnalyticsEvent).filter(Boolean);
  if (env.ANALYTICS && typeof env.ANALYTICS.put === "function" && clean.length) {
    try {
      const nonce = newNonce();
      const RAW_ANALYTICS_EVENTS = new Set([
        "open",
        "iap_grant",
        "prestige",
        "ad_watch",
        "ad_reward",
        "share_click",
        "referral_reward"
      ]);
      for (let i = 0; i < clean.length; i++) {
        const ev = clean[i];
        if (!RAW_ANALYTICS_EVENTS.has(ev.n)) continue;
        const day = new Date(ev.ts).toISOString().slice(0, 10);
        await env.ANALYTICS.put(`ev:${day}:${ev.ts}:${nonce}${i}`, JSON.stringify(ev), { expirationTtl: ANALYTICS_TTL_SEC });
      }
      await updateDailyAggregates(env, clean);
    } catch (err) {
      console.error("ANALYTICS KV write failed", err && err.message);
      return jsonResponse({ ok: false, error: "Storage error" }, 500, env);
    }
  } else {
    for (const ev of clean) console.log("ANALYTICS_EVENT", JSON.stringify(ev));
  }
  return jsonResponse({ ok: true, accepted: clean.length }, 200, env);
}

function checkStatsAuth(request, url, env) {
  if (!env.STATS_KEY) {
    return { ok: false, status: 503, error: "STATS_KEY is not configured" };
  }
  // Header only: a key in the query string leaks into logs, browser history and
  // referrers. The bundled dashboard already sends X-Stats-Key.
  const supplied = request.headers.get("X-Stats-Key") || "";
  if (!supplied || !safeEqual(supplied, String(env.STATS_KEY))) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function avg(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return Math.round(sum / values.length);
}

// Optional panels fail independently. Only aggregated figures reach the browser.
async function communityStats(db, since) {
  if (!db) return null;
  try {
    const [players, rewards] = await db.batch([
      db.prepare('SELECT count(*) AS joined,count(inviter) AS invited,coalesce(sum(qualified),0) AS qualified FROM players WHERE joined>=?').bind(since),
      db.prepare("SELECT kind,count(*) AS issued,count(delivered) AS delivered FROM rewards WHERE created>=? GROUP BY kind ORDER BY issued DESC").bind(since)
    ]);
    return {...players.results[0], rewards:rewards.results};
  } catch { return null; }
}

async function salesStats(kv, since) {
  if (!kv?.list) return null;
  try {
    const page=await kv.list({prefix:'charge:',limit:1000});
    if (!page.list_complete) return null; // never report a truncated total
    const sales={stars:0,refunds:0,orders:0,buyers:0,products:{},byDay:{}};
    const buyers=new Set();
    for(let i=0;i<page.keys.length;i+=100){
      const keys=page.keys.slice(i,i+100).map(k=>k.name);
      const records=await kv.get(keys,'json');
      for(const key of keys){
        const row=records.get(key);
        if(!row || row.currency!=='XTR'||!Number.isFinite(row.totalAmount)) return null;
        if(!(Date.parse(row.createdAt)>=since)) continue;
        const day=new Date(row.createdAt).toISOString().slice(0,10);
        sales.byDay[day]=(sales.byDay[day]||0)+1;
        sales.orders++;
        sales.stars+=row.totalAmount;
        if(row.refunded) sales.refunds+=row.totalAmount;
        buyers.add(row.userId);
        if(Object.hasOwn(PRODUCTS,row.productId)) sales.products[row.productId]=(sales.products[row.productId]||0)+1;
      }
    }
    sales.buyers=buyers.size;
    return sales;
  }catch{return null;}
}

async function handleStats(request, url, env) {
  const auth = checkStatsAuth(request, url, env);
  if (!auth.ok) return jsonResponse({ ok: false, error: auth.error }, auth.status, env);
  if (!env.ANALYTICS || typeof env.ANALYTICS.get !== "function") {
    return jsonResponse({ ok: false, error: "ANALYTICS KV is not configured" }, 503, env);
  }

  const rawDays = Number(url.searchParams.get("days"));
  const days = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(60, Math.floor(rawDays)) : 14;

  const now = new Date();
  const dayKeys = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    dayKeys.push(d.toISOString().slice(0, 10));
  }

  const allCids = new Set();
  const byHour = new Array(24).fill(0);
  const allDurations = [];
  const durationBuckets = { "<15s": 0, "15-60s": 0, "1-3m": 0, "3-10m": 0, "10m+": 0 };
  const funnel = {
    open: 0,
    first_tap: 0,
    first_craft: 0,
    zone_unlock: 0,
    upgrade: 0,
    ad_watch: 0,
    iap_grant: 0
  };
  let d1Returns = 0;
  const byDay = [], activity=[];

  try {
    for (const day of dayKeys) {
      const raw = await env.ANALYTICS.get(`stats_day:${day}`);
      let parsed = null;
      if (raw) {
        try { parsed = JSON.parse(raw); } catch (_) {}
      }
      const stats = normalizeDayStats(parsed, day);
      const limited=stats.cids.length>=MAX_CIDS_PER_DAY;
      activity.push(parsed && !limited ? new Set(stats.cids) : null);
      for (const h of stats.cids) allCids.add(h);
      for (let hr = 0; hr < 24; hr++) byHour[hr] += stats.hours[hr] || 0;

      for (const k of Object.keys(funnel)) {
        funnel[k] += stats.counts[k] || 0;
      }
      d1Returns += stats.counts.d1_return || 0;

      const dayDurs = [];
      for (const info of Object.values(stats.sessions)) {
        const dur = Math.max(0, Math.round(Number(info.lastDur) || 0));
        dayDurs.push(dur);
        allDurations.push(dur);
        if (dur < 15) durationBuckets["<15s"]++;
        else if (dur < 60) durationBuckets["15-60s"]++;
        else if (dur < 180) durationBuckets["1-3m"]++;
        else if (dur < 600) durationBuckets["3-10m"]++;
        else durationBuckets["10m+"]++;
      }

      byDay.push({
        date: day, available:!!parsed, limited:limited || dayDurs.length>=MAX_SESSIONS_PER_DAY,
        sessions:dayDurs.length, upgrades:stats.counts.upgrade||0, unlocks:stats.counts.zone_unlock||0,
        opens: stats.counts.open || 0,
        uniquePlayers: stats.cids.length,
        avgDurationSec: avg(dayDurs),
        adWatches: stats.counts.ad_watch || 0,
        iapGrants: stats.counts.iap_grant || 0
      });
    }
  } catch (err) {
    console.error("ANALYTICS KV read failed", err && err.message);
    return jsonResponse({ ok: false, error: "Storage error" }, 500, env);
  }

  // Active-day cohorts. The current UTC day is still incomplete.
  const returns=[1,7,30].map(lag=>{
    let base=0, back=0;
    activity.forEach((start,i)=>{
      const end=activity[i+lag];
      if(!start?.size || !end || i+lag>=days-1) return;
      let hits=0;
      for(const id of start) if(end.has(id)) hits++;
      byDay[i]['d'+lag]=hits/start.size;
      base+=start.size;
      back+=hits;
    });
    return {lag,base,back};
  });
  const since=Date.parse(dayKeys[0]);
  const [community,sales]=await Promise.all([communityStats(env.COMMUNITY,since/1000),salesStats(env.PAYMENTS,since)]);
  return jsonResponse({
    ok: true,
    days, returns, community, sales,
    generatedAt: new Date().toISOString(),
    totals: {
      opens: funnel.open,
      uniquePlayers: allCids.size,
      d1Returns,
      sessions: allDurations.length,
      avgDurationSec: avg(allDurations),
      medianDurationSec: median(allDurations),
      adWatches: funnel.ad_watch,
      iapGrants: funnel.iap_grant
    },
    byDay,
    byHour,
    durationBuckets,
    funnel
  }, 200, env);
}

const DASHBOARD_HTML = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Лапки и Грядки — Статистика</title>
<style>
  :root { --bg:#f6f3ee; --card:#fff; --ink:#26201a; --muted:#74685c; --line:#e6dfd6; --accent:#e07a3b; --accent2:#3d8f68; --bar:#e9e2d8; }
  * { box-sizing:border-box; }
  body { margin:0; font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); }
  .wrap { max-width:980px; margin:0 auto; padding:20px 16px 40px; }
  header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }
  h1 { margin:0; font-size:20px; }
  .sub { color:var(--muted); font-size:12px; margin-top:2px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px; margin-bottom:14px; }
  .controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  input[type=password] { flex:1; min-width:180px; padding:9px 11px; border:1px solid var(--line); border-radius:10px; font:inherit; background:#fff; color:var(--ink); }
  button { padding:9px 13px; border:1px solid var(--line); border-radius:10px; background:#fff; color:var(--ink); font:inherit; font-weight:600; cursor:pointer; }
  button.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
  button.active { background:var(--ink); border-color:var(--ink); color:#fff; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); gap:10px; margin-bottom:14px; }
  .kpi { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px; }
  .kpi .lbl { color:var(--muted); font-size:12px; }
  .kpi .val { font-size:22px; font-weight:700; margin-top:4px; }
  h2 { margin:0 0 10px; font-size:15px; display:flex; justify-content:space-between; align-items:baseline; gap:8px; flex-wrap:wrap; }
  h2 small { color:var(--muted); font-weight:400; font-size:12px; }
  .bars { display:flex; align-items:flex-end; gap:4px; height:150px; padding-top:16px; border-bottom:1px solid var(--line); overflow-x:auto; }
  .bcol { flex:1; min-width:18px; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%; gap:2px; }
  .bpair { width:100%; display:flex; align-items:flex-end; justify-content:center; gap:2px; flex:1; }
  .bar { width:44%; max-width:18px; background:var(--accent); border-radius:4px 4px 0 0; min-height:2px; }
  .bar.u { background:var(--accent2); }
  .bar.full { width:80%; max-width:24px; }
  .blbl { font-size:10px; color:var(--muted); margin-top:4px; white-space:nowrap; }
  .hrow { display:grid; grid-template-columns:110px 1fr 48px; align-items:center; gap:10px; margin-bottom:8px; font-size:13px; }
  .hrow:last-child { margin-bottom:0; }
  .track { background:var(--bar); border-radius:6px; height:14px; overflow:hidden; }
  .fill { background:var(--accent); height:100%; border-radius:6px; min-width:0; }
  .fill.g { background:var(--accent2); }
  .num { text-align:right; color:var(--muted); font-variant-numeric:tabular-nums; }
  .legend { display:flex; gap:14px; font-size:12px; color:var(--muted); margin-top:8px; }
  .dot { display:inline-block; width:10px; height:10px; border-radius:3px; margin-right:5px; vertical-align:-1px; }
  .err { color:#b9382c; font-size:13px; margin-top:8px; }
  .ok { color:var(--muted); font-size:12px; margin-top:8px; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
  .insights { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; }
  .insight { border:1px solid var(--line); border-radius:11px; padding:11px; background:#fffaf4; }
  .insight b { display:block; font-size:18px; margin-top:3px; }
  table { width:100%; border-collapse:collapse; font-size:12px; } th,td { padding:8px 6px; border-bottom:1px solid var(--line); text-align:right; } th:first-child,td:first-child { text-align:left; } th { color:var(--muted); font-weight:600; }
  @media (max-width:720px) { .grid2 { grid-template-columns:1fr; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>🐾 Лапки и Грядки — Статистика</h1>
      <div class="sub">Анонимные агрегаты из Cloudflare KV без Telegram ID и персональных данных</div>
    </div>
    <div class="controls">
      <button type="button" data-days="7">7 дн.</button>
      <button type="button" data-days="14" class="active">14 дн.</button>
      <button type="button" data-days="30">30 дн.</button>
      <button type="button" id="btn-refresh" class="primary">Обновить</button>
    </div>
  </header>

  <div class="card">
    <div class="controls">
      <input id="key-input" type="password" placeholder="Введи STATS_KEY (хранится только в sessionStorage вкладки)" autocomplete="off" />
      <button type="button" id="btn-save" class="primary">Войти</button>
    </div>
    <div id="status" class="ok"></div>
  </div>

  <div id="content" hidden>
    <div class="kpis" id="kpis"></div>

    <div class="card">
      <h2>Открытия и уникальные игроки по дням <small id="day-range"></small></h2>
      <div class="bars" id="chart-days"></div>
      <div class="legend">
        <span><i class="dot" style="background:var(--accent)"></i>Открытия</span>
        <span><i class="dot" style="background:var(--accent2)"></i>Уникальные игроки</span>
      </div>
    </div>

    <div class="card">
      <h2>Активность по часам <small id="tz-note"></small></h2>
      <div class="bars" id="chart-hours"></div>
    </div>

    <div class="grid2">
      <div class="card">
        <h2>Сколько задержались <small>по сессиям</small></h2>
        <div id="chart-dur"></div>
      </div>
      <div class="card">
        <h2>Воронка событий <small>сумма за период</small></h2>
        <div id="chart-funnel"></div>
      </div>
    </div>
    <div class="card"><h2>Качество и конверсии <small>расчёт по текущему периоду</small></h2><div id="insights" class="insights"></div></div>
    <div class="card"><h2>Детализация по дням</h2><div style="overflow-x:auto"><table><thead><tr><th>Дата</th><th>Игроки</th><th>Открытия</th><th>Средняя сессия</th><th>Реклама</th><th>Покупки</th></tr></thead><tbody id="day-table"></tbody></table></div></div>
    <div class="grid2"><div class="card"><h2>Возвраты по когортам</h2><div id="chart-returns"></div></div><div class="card"><h2>Продажи Stars</h2><div id="sales-panel"></div></div></div>
  </div>
</div>
<script>
(function () {
  var STORAGE_KEY = "paws_stats_key";
  var days = 14;
  var keyInput = document.getElementById("key-input");
  var statusEl = document.getElementById("status");
  var contentEl = document.getElementById("content");

  function fmtDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (sec < 60) return sec + " с";
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + " м " + String(s).padStart(2, "0") + " с";
  }

  function getTzOffsetHours() {
    return -new Date().getTimezoneOffset() / 60;
  }

  function tzLabel() {
    var off = getTzOffsetHours();
    var sign = off >= 0 ? "+" : "";
    return "пересчитано в местное время браузера (UTC" + sign + off + ")";
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function setStatus(msg, isErr) {
    statusEl.className = isErr ? "err" : "ok";
    statusEl.textContent = msg || "";
  }

  function render(data) {
    contentEl.hidden = false;
    var t = data.totals || {};
    var kpis = document.getElementById("kpis");
    kpis.innerHTML = "";
    [
      ["Уникальных игроков", t.uniquePlayers || 0],
      ["Открытий", t.opens || 0],
      ["Среднее время", fmtDur(t.avgDurationSec)],
      ["Медиана", fmtDur(t.medianDurationSec)],
      ["D1 return", t.d1Returns || 0],
      ["Реклама", t.adWatches || 0],
      ["Покупки", data.sales ? data.sales.orders : "—"]
    ].forEach(function (pair) {
      var c = el("div", "kpi");
      c.appendChild(el("div", "lbl", pair[0]));
      c.appendChild(el("div", "val", String(pair[1])));
      kpis.appendChild(c);
    });

    document.getElementById("day-range").textContent = (data.days || days) + " дн.";
    var chartDays = document.getElementById("chart-days");
    chartDays.innerHTML = "";
    var byDay = data.byDay || [];
    var maxDay = Math.max(1, ...byDay.map(function (d) { return Math.max(d.opens || 0, d.uniquePlayers || 0); }));
    byDay.forEach(function (d) {
      var col = el("div", "bcol");
      col.title = d.date + " — открытий: " + d.opens + ", уник: " + d.uniquePlayers + ", ср: " + fmtDur(d.avgDurationSec);
      var pair = el("div", "bpair");
      var b1 = el("div", "bar"); b1.style.height = Math.round(((d.opens || 0) / maxDay) * 100) + "%";
      var b2 = el("div", "bar u"); b2.style.height = Math.round(((d.uniquePlayers || 0) / maxDay) * 100) + "%";
      pair.appendChild(b1); pair.appendChild(b2);
      col.appendChild(pair);
      col.appendChild(el("div", "blbl", String(d.date || "").slice(5)));
      chartDays.appendChild(col);
    });

    document.getElementById("tz-note").textContent = tzLabel();
    var chartHours = document.getElementById("chart-hours");
    chartHours.innerHTML = "";
    var utcHours = data.byHour || new Array(24).fill(0);
    var shift = Math.round(getTzOffsetHours());
    var localHours = new Array(24).fill(0);
    for (var h = 0; h < 24; h++) {
      var lh = (h + shift + 24) % 24;
      localHours[lh] += utcHours[h] || 0;
    }
    var maxHr = Math.max(1, ...localHours);
    for (var i = 0; i < 24; i++) {
      var hc = el("div", "bcol");
      hc.title = String(i).padStart(2, "0") + ":00 — " + localHours[i];
      var hp = el("div", "bpair");
      var hb = el("div", "bar full"); hb.style.height = Math.round((localHours[i] / maxHr) * 100) + "%";
      hp.appendChild(hb);
      hc.appendChild(hp);
      hc.appendChild(el("div", "blbl", String(i).padStart(2, "0")));
      chartHours.appendChild(hc);
    }

    var durEl = document.getElementById("chart-dur");
    durEl.innerHTML = "";
    var buckets = data.durationBuckets || {};
    var bOrder = [
      ["<15s", "< 15 сек"],
      ["15-60s", "15–60 сек"],
      ["1-3m", "1–3 мин"],
      ["3-10m", "3–10 мин"],
      ["10m+", "10+ мин"]
    ];
    var maxB = Math.max(1, ...bOrder.map(function (b) { return buckets[b[0]] || 0; }));
    bOrder.forEach(function (b) {
      var val = buckets[b[0]] || 0;
      var row = el("div", "hrow");
      row.appendChild(el("div", "", b[1]));
      var tr = el("div", "track");
      var fl = el("div", "fill g"); fl.style.width = Math.round((val / maxB) * 100) + "%";
      tr.appendChild(fl);
      row.appendChild(tr);
      row.appendChild(el("div", "num", String(val)));
      durEl.appendChild(row);
    });

    var funEl = document.getElementById("chart-funnel");
    funEl.innerHTML = "";
    var fn = data.funnel || {};
    var fOrder = [
      ["open", "open"],
      ["first_tap", "first_tap"],
      ["first_craft", "first_craft"],
      ["zone_unlock", "zone_unlock"],
      ["upgrade", "upgrade"],
      ["ad_watch", "ad_watch"],
      ["iap_grant", "iap_grant"]
    ];
    var maxF = Math.max(1, ...fOrder.map(function (f) { return fn[f[0]] || 0; }));
    fOrder.forEach(function (f) {
      var val = fn[f[0]] || 0;
      var row = el("div", "hrow");
      row.appendChild(el("div", "", f[1]));
      var tr = el("div", "track");
      var fl = el("div", "fill"); fl.style.width = Math.round((val / maxF) * 100) + "%";
      tr.appendChild(fl);
      row.appendChild(tr);
      row.appendChild(el("div", "num", String(val)));
      funEl.appendChild(row);
    });

    var insights = document.getElementById("insights"); insights.innerHTML = "";
    var safe = function(a,b){ return b ? Math.round((a/b)*100) + "%" : "—"; };
    [["Активация до первого тапа",safe(fn.first_tap,fn.open)], ["До первого крафта",safe(fn.first_craft,fn.open)], ["До улучшения",safe(fn.upgrade,fn.open)], ["D1 возврат",safe(t.d1Returns,t.uniquePlayers)], ["Реклама на игрока",t.uniquePlayers ? (Number(t.adWatches||0)/t.uniquePlayers).toFixed(2) : "—"], ["Покупки на игрока",data.sales && t.uniquePlayers ? (Number(data.sales.orders)/t.uniquePlayers).toFixed(2) : "—"]].forEach(function(x){var n=el("div","insight");n.appendChild(el("span","lbl",x[0]));n.appendChild(el("b","",String(x[1])));insights.appendChild(n);});
    var table=document.getElementById("day-table"); table.innerHTML=""; (data.byDay||[]).slice().reverse().forEach(function(d){var tr=document.createElement("tr");[d.date,d.uniquePlayers||0,d.opens||0,fmtDur(d.avgDurationSec),d.adWatches||0,data.sales ? (data.sales.byDay[d.date]||0) : "—"].forEach(function(v){var td=document.createElement("td");td.textContent=String(v);tr.appendChild(td);});table.appendChild(tr);});
    var ret=document.getElementById("chart-returns"); ret.innerHTML=""; (data.returns||[]).forEach(function(r){var row=el("div","hrow");row.appendChild(el("div","", "D"+r.lag));var tr=el("div","track"),fl=el("div","fill g");fl.style.width=(r.base?Math.round(r.back/r.base*100):0)+"%";tr.appendChild(fl);row.appendChild(tr);row.appendChild(el("div","num",r.base?Math.round(r.back/r.base*100)+"%":"—"));ret.appendChild(row);});
    var sales=document.getElementById("sales-panel"), sl=data.sales; sales.innerHTML=""; if(sl){[["Stars",sl.stars||0],["Заказов",sl.orders||0],["Покупателей",sl.buyers||0],["Возвраты",sl.refunds||0]].forEach(function(x){var n=el("div","insight");n.appendChild(el("span","lbl",x[0]));n.appendChild(el("b","",String(x[1])));sales.appendChild(n);});}else sales.appendChild(el("div","ok","Продажи недоступны для текущего периода"));

    setStatus("Обновлено: " + new Date(data.generatedAt || Date.now()).toLocaleString("ru-RU"), false);
  }

  function loadStats() {
    var key = (sessionStorage.getItem(STORAGE_KEY) || keyInput.value || "").trim();
    if (!key) { setStatus("Введи STATS_KEY, чтобы загрузить статистику.", true); return; }
    sessionStorage.setItem(STORAGE_KEY, key);
    setStatus("Загружаем статистику…", false);
    fetch("/stats?days=" + days, { headers: { "X-Stats-Key": key } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
      })
      .then(function (res) {
        if (res.status === 403) { contentEl.hidden = true; setStatus("Неверный STATS_KEY (403).", true); return; }
        if (res.status === 503) { contentEl.hidden = true; setStatus(res.data.error || "Сервис статистики не настроен (503).", true); return; }
        if (res.status !== 200 || !res.data.ok) { contentEl.hidden = true; setStatus("Ошибка загрузки: " + res.status, true); return; }
        render(res.data);
      })
      .catch(function () { setStatus("Ошибка сети при запросе /stats.", true); });
  }

  document.getElementById("btn-save").addEventListener("click", function () {
    sessionStorage.setItem(STORAGE_KEY, (keyInput.value || "").trim());
    loadStats();
  });
  keyInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { sessionStorage.setItem(STORAGE_KEY, (keyInput.value || "").trim()); loadStats(); }
  });
  document.getElementById("btn-refresh").addEventListener("click", loadStats);
  document.querySelectorAll("[data-days]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      days = Number(btn.getAttribute("data-days")) || 14;
      document.querySelectorAll("[data-days]").forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      if (sessionStorage.getItem(STORAGE_KEY)) loadStats();
    });
  });

  var saved = sessionStorage.getItem(STORAGE_KEY);
  if (saved) { keyInput.value = saved; loadStats(); }
})();
</script>
</body>
</html>`;

const LEADERBOARD_KEY = "leaderboard_top";
const LEADERBOARD_LIMIT = 50;
const LEADERBOARD_STORE_LIMIT = 100;
const LEADERBOARD_MAX_SCORE = 1_000_000_000;

function sanitizeNickname(user) {
  const raw = user && typeof user.first_name === "string" ? user.first_name : "";
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
  return cleaned || "Player";
}

function lbJson(obj, status, env) {
  const resp = jsonResponse(obj, status, env);
  const headers = new Headers(resp.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(resp.body, { status: resp.status, headers });
}

async function readLeaderboard(env) {
  if (env.COMMUNITY) {
    const rows = await env.COMMUNITY.prepare("SELECT uid AS id,nickname,score,ts FROM leaderboard ORDER BY score DESC,ts ASC LIMIT ?").bind(LEADERBOARD_STORE_LIMIT).all();
    if (rows && Array.isArray(rows.results) && rows.results.length) return rows.results;
  }
  const raw = await env.PAYMENTS.get(LEADERBOARD_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e.id === "string" && typeof e.nickname === "string" && Number.isFinite(e.score) && e.score >= 0);
  } catch (_) {
    return [];
  }
}

async function handleLeaderboardSubmit(request, env) {
  if (!env.BOT_TOKEN) return lbJson({ ok: false, error: "BOT_TOKEN not configured" }, 500, env);
  if ((!env.PAYMENTS || typeof env.PAYMENTS.get !== "function" || typeof env.PAYMENTS.put !== "function") && !env.COMMUNITY) {
    return lbJson({ ok: false, error: "PAYMENTS KV is not configured" }, 503, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return lbJson({ ok: false, error: "Invalid JSON" }, 400, env);
  }
  const rawScore = body && body.totalGoldenPaws;
  if (typeof rawScore !== "number" || !Number.isFinite(rawScore) || rawScore < 0 || rawScore > LEADERBOARD_MAX_SCORE) {
    return lbJson({ ok: false, error: "Invalid totalGoldenPaws" }, 400, env);
  }
  const score = Math.floor(rawScore);

  const maxAge = Number(env.INIT_DATA_MAX_AGE_SEC) > 0 ? Number(env.INIT_DATA_MAX_AGE_SEC) : 86400;
  const auth = await verifyTelegramInitData(body.initData, env.BOT_TOKEN, maxAge);
  if (!auth.ok) {
    if (auth.reason === "expired") {
      return lbJson({ ok: false, error: "init_data_expired", code: "init_data_expired" }, 403, env);
    }
    return lbJson({ ok: false, error: "Invalid initData signature" }, 403, env);
  }

  const uid = hashClientId("lb:" + String(auth.userId));
  const nickname = sanitizeNickname({ first_name: auth.firstName });
  const now = Date.now();
  const entries = await readLeaderboard(env);
  const idx = entries.findIndex((e) => e.id === uid);
  let finalScore = score;
  let finalTs = now;
  let changed = false;

  if (idx >= 0) {
    if (score > entries[idx].score) {
      entries[idx] = { id: uid, nickname, score, ts: now };
      changed = true;
    } else {
      finalScore = entries[idx].score;
      finalTs = entries[idx].ts || now;
      if (entries[idx].nickname !== nickname) {
        entries[idx].nickname = nickname;
        changed = true;
      }
    }
  } else {
    entries.push({ id: uid, nickname, score, ts: now });
    changed = true;
  }

  entries.sort((a, b) => (b.score - a.score) || ((a.ts || 0) - (b.ts || 0)));
  const trimmed = entries.slice(0, LEADERBOARD_STORE_LIMIT);
  if (changed) {
    try {
      if (env.COMMUNITY) {
        await env.COMMUNITY.prepare("INSERT INTO leaderboard(uid,nickname,score,ts) VALUES(?1,?2,?3,?4) ON CONFLICT(uid) DO UPDATE SET nickname=excluded.nickname,score=MAX(leaderboard.score,excluded.score),ts=CASE WHEN excluded.score>leaderboard.score THEN excluded.ts ELSE leaderboard.ts END").bind(uid,nickname,finalScore,finalTs).run();
      } else await env.PAYMENTS.put(LEADERBOARD_KEY, JSON.stringify(trimmed));
    } catch (err) {
      console.error("LEADERBOARD KV write failed", err && err.message);
      return lbJson({ ok: false, error: "Storage limit exceeded or unavailable" }, 503, env);
    }
  }
  const rankIdx = trimmed.findIndex((e) => e.id === uid);
  return lbJson({
    ok: true,
    rank: rankIdx >= 0 ? rankIdx + 1 : null,
    nickname,
    score: finalScore,
    ts: finalTs
  }, 200, env);
}

async function handleLeaderboard(request, env) {
  if ((!env.PAYMENTS || typeof env.PAYMENTS.get !== "function") && !env.COMMUNITY) {
    return lbJson({ ok: false, error: "PAYMENTS KV is not configured" }, 503, env);
  }
  let initData = request.headers.get("X-Telegram-Init-Data") || "";
  if (request.method === "POST") {
    try {
      const body = await request.json();
      if (body && typeof body.initData === "string") initData = body.initData;
    } catch (_) {}
  }

  let myHash = null;
  if (initData && env.BOT_TOKEN) {
    const maxAge = Number(env.INIT_DATA_MAX_AGE_SEC) > 0 ? Number(env.INIT_DATA_MAX_AGE_SEC) : 86400;
    const auth = await verifyTelegramInitData(initData, env.BOT_TOKEN, maxAge);
    if (auth.ok && auth.userId) {
      myHash = hashClientId("lb:" + String(auth.userId));
    }
  }

  const entries = await readLeaderboard(env);
  entries.sort((a, b) => (b.score - a.score) || ((a.ts || 0) - (b.ts || 0)));
  const top = entries.slice(0, LEADERBOARD_LIMIT).map((e, i) => ({
    rank: i + 1,
    nickname: e.nickname,
    score: e.score,
    ts: e.ts || 0,
    isMe: Boolean(myHash && e.id === myHash)
  }));
  return lbJson({ ok: true, entries: top }, 200, env);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return jsonResponse({ ok: true, service: "paws-stars" }, 200, env);
    }
    if (request.method === "POST" && url.pathname === "/create-invoice") {
      return handleCreateInvoice(request, env);
    }
    if (request.method === "POST" && url.pathname === "/webhook") {
      return handleWebhook(request, env);
    }
    if (request.method === "POST" && url.pathname === "/claim") {
      return handleClaim(request, env);
    }
    if (request.method === "POST" && url.pathname === "/claim-ack") {
      return handleClaimAck(request, env);
    }
    if (request.method === "POST" && url.pathname === "/promo") {
      return handlePromo(request, env);
    }
    if (request.method === "POST" && url.pathname === "/analytics") {
      return handleAnalytics(request, env);
    }
    if (request.method === "POST" && url.pathname === "/leaderboard/submit") {
      return handleLeaderboardSubmit(request, env);
    }
    if ((request.method === "GET" || request.method === "POST") && url.pathname === "/leaderboard") {
      return handleLeaderboard(request, env);
    }
    if (request.method === "GET" && url.pathname === "/stats") {
      const resp = await handleStats(request, url, env);
      const headers = new Headers(resp.headers);
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("Cache-Control", "no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(resp.body, { status: resp.status, headers });
    }
    if (request.method === "GET" && url.pathname === "/dashboard") {
      return new Response(DASHBOARD_HTML, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    return jsonResponse({ error: "Not found" }, 404, env);
  }
};

export {
  PRODUCTS,
  safeEqual,
  parseInvoicePayload,
  verifyTelegramInitData,
  handleClaim,
  handleClaimAck,
  handleAnalytics,
  handleStats,
  handleLeaderboardSubmit,
  handleLeaderboard,
  hashClientId
};
