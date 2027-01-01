import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(ROOT, "backend_telegram_stars/worker.js"), "utf8");
const worker = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const BOT_TOKEN = "123456:TEST_TOKEN";
const WEBHOOK_SECRET = "test_webhook_secret";
const env = { BOT_TOKEN, WEBHOOK_SECRET };

function makeInitData(botToken, user, authDate) {
  const params = {
    auth_date: String(authDate),
    query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
    user: JSON.stringify(user)
  };
  const check = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  params.hash = crypto.createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams(params).toString();
}

function req(pathname, body, headers = {}) {
  return new Request(`https://worker.test${pathname}`, {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json" }, headers),
    body: typeof body === "string" ? body : JSON.stringify(body)
  });
}

test("health endpoint returns service status", async () => {
  const res = await worker.default.fetch(new Request("https://worker.test/"), env);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, service: "paws-stars" });
});

function withFetch(handler, fn) {
  return async () => {
    const original = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, options = {}) => {
      const parsed = options.body ? JSON.parse(options.body) : null;
      calls.push({ url: String(url), body: parsed });
      return handler(String(url), parsed);
    };
    try { await fn(calls); } finally { globalThis.fetch = original; }
  };
}

test("verifyTelegramInitData accepts valid data and rejects tampering/expiry", async () => {
  const now = Math.floor(Date.now() / 1000);
  const valid = makeInitData(BOT_TOKEN, { id: 777, first_name: "Test" }, now);
  let res = await worker.verifyTelegramInitData(valid, BOT_TOKEN);
  assert.equal(res.ok, true);
  assert.equal(res.userId, 777);

  res = await worker.verifyTelegramInitData(valid + "tamper", BOT_TOKEN);
  assert.equal(res.ok, false);
  assert.equal(res.reason, "bad_signature");

  res = await worker.verifyTelegramInitData(makeInitData(BOT_TOKEN, { id: 777 }, now - 90000), BOT_TOKEN, 86400);
  assert.equal(res.ok, false);
  assert.equal(res.reason, "expired");

  res = await worker.verifyTelegramInitData(makeInitData(BOT_TOKEN, { id: 777 }, now), "wrong:token");
  assert.equal(res.ok, false);
});

test("parseInvoicePayload validates server catalogue and user id", () => {
  assert.equal(worker.parseInvoicePayload(JSON.stringify({ productId: "paws_10", userId: 777, nonce: "x" })).product.stars, 15);
  assert.equal(worker.parseInvoicePayload(JSON.stringify({ productId: "moon_20", userId: 777, nonce: "x" })).product.stars, 25);
  assert.equal(worker.parseInvoicePayload(JSON.stringify({ productId: "constructor", userId: 777 })), null);
  assert.equal(worker.parseInvoicePayload(JSON.stringify({ productId: "__proto__", userId: 777 })), null);
  assert.equal(worker.parseInvoicePayload(JSON.stringify({ productId: "paws_10", userId: "777" })), null);
  assert.equal(worker.parseInvoicePayload("not json"), null);
});

test("create-invoice verifies initData, uses server price and returns Telegram invoice URL", async () => {
  const now = Math.floor(Date.now() / 1000);
  const initData = makeInitData(BOT_TOKEN, { id: 777 }, now);
  await withFetch(() => new Response(JSON.stringify({ ok: true, result: "https://t.me/$invoice" }), { status: 200 }), async (calls) => {
    const resp = await worker.default.fetch(req("/create-invoice", { productId: "paws_10", initData, stars: 1 }), env);
    assert.equal(resp.status, 200);
    assert.equal((await resp.json()).invoiceUrl, "https://t.me/$invoice");
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/bot123456:TEST_TOKEN\/createInvoiceLink$/);
    assert.equal(calls[0].body.currency, "XTR");
    assert.deepEqual(calls[0].body.prices, [{ label: "10 Golden Paws", amount: 15 }]);
    const payload = JSON.parse(calls[0].body.payload);
    assert.equal(payload.productId, "paws_10");
    assert.equal(payload.userId, 777);
    assert.match(payload.nonce, /^[0-9a-f]{16}$/);
  })();

  await withFetch(() => { throw new Error("must not call Telegram"); }, async (calls) => {
    const resp = await worker.default.fetch(req("/create-invoice", { productId: "paws_10", initData: initData + "x" }), env);
    assert.equal(resp.status, 403);
    assert.equal(calls.length, 0);
  })();

  await withFetch(() => { throw new Error("must not call Telegram"); }, async () => {
    const resp = await worker.default.fetch(req("/create-invoice", { productId: "hacker_pack", initData }), env);
    assert.equal(resp.status, 400);
  })();
});

function paymentPayload(productId = "paws_10", userId = 777) {
  return JSON.stringify({ productId, userId, ts: Date.now(), nonce: "0123456789abcdef" });
}

test("webhook rejects missing/wrong secret and accepts the configured Telegram header", async () => {
  let resp = await worker.default.fetch(req("/webhook", { ok: true }), env);
  assert.equal(resp.status, 401);
  resp = await worker.default.fetch(req("/webhook", { ok: true }, { "X-Telegram-Bot-Api-Secret-Token": "wrong" }), env);
  assert.equal(resp.status, 401);
  resp = await worker.default.fetch(req("/webhook", { ok: true }, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), env);
  assert.equal(resp.status, 200);
  resp = await worker.default.fetch(req("/webhook", { ok: true }, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), { BOT_TOKEN });
  assert.equal(resp.status, 500);
});

test("pre_checkout_query is approved only for matching product, buyer, currency and amount", async () => {
  const good = { id: "pq_1", from: { id: 777 }, currency: "XTR", total_amount: 15, invoice_payload: paymentPayload() };
  await withFetch(() => new Response(JSON.stringify({ ok: true }), { status: 200 }), async (calls) => {
    const resp = await worker.default.fetch(req("/webhook", { pre_checkout_query: good }, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), env);
    assert.equal(resp.status, 200);
    assert.match(calls[0].url, /answerPreCheckoutQuery$/);
    assert.equal(calls[0].body.ok, true);
  })();

  for (const bad of [
    { ...good, total_amount: 1 },
    { ...good, currency: "RUB" },
    { ...good, from: { id: 999 } }
  ]) {
    await withFetch(() => new Response(JSON.stringify({ ok: true }), { status: 200 }), async (calls) => {
      const resp = await worker.default.fetch(req("/webhook", { pre_checkout_query: bad }, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), env);
      assert.equal(resp.status, 200);
      assert.equal(calls[0].body.ok, false);
      assert.ok(calls[0].body.error_message);
    })();
  }
});

test("successful_payment is validated and persisted idempotently in KV", async () => {
  const kv = new Map();
  const envKv = { ...env, PAYMENTS: { async put(key, value) { kv.set(key, value); }, async list({ prefix = "", cursor } = {}) { return { keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }, async get(key) { return kv.get(key) ?? null; } } };
  const charge = {
    currency: "XTR",
    total_amount: 15,
    invoice_payload: paymentPayload(),
    telegram_payment_charge_id: "tg_charge_1",
    provider_payment_charge_id: ""
  };
  const update = { message: { from: { id: 777 }, successful_payment: charge } };
  for (let i = 0; i < 2; i++) {
    const resp = await worker.default.fetch(req("/webhook", update, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), envKv);
    assert.equal(resp.status, 200);
  }
  assert.equal(kv.size, 3);
  const pending = JSON.parse(kv.get("pending:777"));
  assert.equal(pending.length, 1);
  assert.equal(pending[0].chargeId, "tg_charge_1");
  assert.equal(pending[0].productId, "paws_10");
  const record = JSON.parse(kv.get("charge:tg_charge_1"));
  assert.equal(record.productId, "paws_10");
  assert.equal(record.userId, 777);
  assert.equal(record.totalAmount, 15);
  assert.equal(record.currency, "XTR");
  const grant = JSON.parse(kv.get("grant:777:tg_charge_1"));
  assert.equal(grant.chargeId, "tg_charge_1");
  assert.equal(grant.productId, "paws_10");
  assert.equal(grant.userId, 777);

  const before = kv.size;
  const badUpdate = { message: { from: { id: 777 }, successful_payment: { ...charge, total_amount: 1, telegram_payment_charge_id: "tg_bad" } } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const resp = await worker.default.fetch(req("/webhook", badUpdate, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), envKv);
    assert.equal(resp.status, 200);
  } finally { console.warn = warn; }
  assert.equal(kv.size, before);
});

test("/claim returns only the authenticated user's grants and requires valid initData", async () => {
  const kv = new Map();
  const envKv = { ...env, PAYMENTS: {
    async put(key, value) { kv.set(key, value); },
    async get(key) { return kv.get(key) ?? null; },
    async list({ prefix = "", cursor } = {}) {
      // Two-page response to verify cursor handling.
      const all = [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name }));
      if (!cursor) return { keys: all.slice(0, 1), list_complete: all.length <= 1, cursor: "page2" };
      return { keys: all.slice(1), list_complete: true };
    }
  } };
  const send = async (chargeId, userId = 777, amount = 15) => {
    const update = { message: { from: { id: userId }, successful_payment: { currency: "XTR", total_amount: amount, invoice_payload: JSON.stringify({ productId: amount === 15 ? "paws_10" : "paws_50", userId }), telegram_payment_charge_id: chargeId, provider_payment_charge_id: "" } } };
    const resp = await worker.default.fetch(req("/webhook", update, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), envKv);
    assert.equal(resp.status, 200);
  };
  await send("tg_a");
  await send("tg_b");
  await send("tg_other_user", 999, 50);

  const initData777 = makeInitData(BOT_TOKEN, { id: 777 }, Math.floor(Date.now() / 1000));
  const initData999 = makeInitData(BOT_TOKEN, { id: 999 }, Math.floor(Date.now() / 1000));
  let resp = await worker.default.fetch(req("/claim", { initData: initData777 }), envKv);
  assert.equal(resp.status, 200);
  let data = await resp.json();
  assert.equal(data.ok, true);
  assert.deepEqual(data.grants.map(g => g.chargeId).sort(), ["tg_a", "tg_b"]);
  assert.ok(data.grants.every(g => g.productId === "paws_10" && typeof g.ts === "number"));

  resp = await worker.default.fetch(req("/claim", { initData: initData999 }), envKv);
  data = await resp.json();
  assert.deepEqual(data.grants.map(g => g.chargeId), ["tg_other_user"]);

  resp = await worker.default.fetch(req("/claim", { initData: initData777 + "tamper" }), envKv);
  assert.equal(resp.status, 403);
  resp = await worker.default.fetch(req("/claim", { initData: initData777 }), env);
  assert.equal(resp.status, 503);
});

test("successful_payment without PAYMENTS KV fails loudly instead of silently losing the purchase", async () => {
  const update = { message: { from: { id: 777 }, successful_payment: { currency: "XTR", total_amount: 15, invoice_payload: paymentPayload(), telegram_payment_charge_id: "tg_no_kv", provider_payment_charge_id: "" } } };
  const err = console.error;
  console.error = () => {};
  try {
    const resp = await worker.default.fetch(req("/webhook", update, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), env);
    assert.equal(resp.status, 500);
  } finally { console.error = err; }
});

test("/analytics accepts valid batches, sanitizes events and enforces limits", async () => {
  const kv = new Map();
  const envA = { ...env, ANALYTICS: { async put(key, value, opts) { kv.set(key, { value, opts }); } } };
  const payload = { v: 1, events: [
    { n: "open", ts: Date.UTC(2026, 11, 24, 10, 0, 0), sid: "s1", aid: "a1", platform: "telegram", lang: "ru", p: { first: true, token: "must-be-dropped", nested: { x: 1 } } },
    { n: "bad name!", ts: 1 },
    null,
    { n: "first_tap", ts: Date.UTC(2026, 11, 24, 10, 0, 1), sid: "s1", aid: "a1", platform: "telegram", lang: "ru", p: { zone: "wheat" } }
  ] };
  let resp = await worker.default.fetch(req("/analytics", payload), envA);
  assert.equal(resp.status, 200);
  assert.deepEqual(await resp.json(), { ok: true, accepted: 2 });
  assert.equal(kv.size, 1); // only critical 'open' writes raw ev:* key
  const [key1, rec1] = [...kv.entries()][0];
  assert.match(key1, /^ev:2026-12-24:/);
  assert.equal(rec1.opts.expirationTtl, 90 * 24 * 60 * 60);
  const ev = JSON.parse(rec1.value);
  assert.equal(ev.n, "open");
  assert.deepEqual(ev.p, { first: true });

  // Without ANALYTICS binding the endpoint still acknowledges and logs.
  const logged = [];
  const orig = console.log;
  console.log = (...a) => logged.push(a.join(" "));
  try {
    resp = await worker.default.fetch(req("/analytics", { v: 1, events: [{ n: "prestige", ts: 5, p: { gain: 1 } }] }), env);
    assert.equal(resp.status, 200);
  } finally { console.log = orig; }
  assert.ok(logged.some(l => l.includes("ANALYTICS_EVENT") && l.includes("prestige")));

  resp = await worker.default.fetch(req("/analytics", { v: 1, events: "nope" }), env);
  assert.equal(resp.status, 400);
  resp = await worker.default.fetch(req("/analytics", "{bad json"), env);
  assert.equal(resp.status, 400);
  resp = await worker.default.fetch(req("/analytics", { v: 1, events: [{ n: "open" }], pad: "x".repeat(70000) }), env);
  assert.equal(resp.status, 413);
});

test("/claim lists grant keys and /claim-ack prunes pending and grant while keeping charge audit", async () => {
  const kv = new Map();
  let listCalls = 0;
  const envKv = { ...env, PAYMENTS: {
    async put(key, value) { kv.set(key, value); },
    async get(key) { return kv.get(key) ?? null; },
    async delete(key) { kv.delete(key); },
    async list({ prefix = "" } = {}) {
      listCalls++;
      return { keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true };
    }
  } };
  const update = { message: { from: { id: 777 }, successful_payment: {
    currency: "XTR",
    total_amount: 15,
    invoice_payload: paymentPayload("paws_10", 777),
    telegram_payment_charge_id: "tg_ack_1",
    provider_payment_charge_id: ""
  } } };
  let resp = await worker.default.fetch(req("/webhook", update, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), envKv);
  assert.equal(resp.status, 200);
  const initData = makeInitData(BOT_TOKEN, { id: 777 }, Math.floor(Date.now() / 1000));

  resp = await worker.default.fetch(req("/claim", { initData }), envKv);
  assert.equal(resp.status, 200);
  const c1 = await resp.json();
  assert.deepEqual(c1.grants.map(g => g.chargeId), ["tg_ack_1"]);
  assert.ok(listCalls >= 1, "claim must read the grant:<userId>:* keys, not only the pending cache");

  resp = await worker.default.fetch(req("/claim-ack", { initData, chargeIds: ["tg_ack_1"] }), envKv);
  assert.equal(resp.status, 200);
  assert.deepEqual(await resp.json(), { ok: true, acked: 1 });
  assert.equal(kv.has("grant:777:tg_ack_1"), false);
  assert.equal(kv.has("charge:tg_ack_1"), true);

  resp = await worker.default.fetch(req("/claim", { initData }), envKv);
  const c2 = await resp.json();
  assert.deepEqual(c2.grants, []);
});

test("/claim recovers a paid grant that a concurrent webhook lost from the pending index", async () => {
  const kv = new Map();
  const envKv = { ...env, PAYMENTS: {
    async put(key, value) { kv.set(key, value); },
    async get(key) { return kv.get(key) ?? null; },
    async delete(key) { kv.delete(key); },
    async list({ prefix = "" } = {}) {
      return { keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true };
    }
  } };
  const grant1 = { chargeId: "tg_race_1", productId: "paws_10", userId: 777, ts: 1 };
  const grant2 = { chargeId: "tg_race_2", productId: "starter_pack", userId: 777, ts: 2 };
  kv.set("grant:777:tg_race_1", JSON.stringify(grant1));
  kv.set("grant:777:tg_race_2", JSON.stringify(grant2));
  kv.set("pending:777", JSON.stringify([{ chargeId: "tg_race_2", productId: "starter_pack", ts: 2 }]));

  const initData = makeInitData(BOT_TOKEN, { id: 777 }, Math.floor(Date.now() / 1000));
  let resp = await worker.default.fetch(req("/claim", { initData }), envKv);
  assert.equal(resp.status, 200);
  let data = await resp.json();
  assert.deepEqual(data.grants.map(g => g.chargeId).sort(), ["tg_race_1", "tg_race_2"]);
  assert.deepEqual(JSON.parse(kv.get("pending:777")).map(g => g.chargeId).sort(), ["tg_race_1", "tg_race_2"]);

  kv.delete("grant:777:tg_race_2");
  kv.set("pending:777", JSON.stringify([{ chargeId: "tg_legacy", productId: "paws_50", ts: 3 }]));
  resp = await worker.default.fetch(req("/claim", { initData }), envKv);
  data = await resp.json();
  assert.deepEqual(data.grants.map(g => g.chargeId).sort(), ["tg_legacy", "tg_race_1"]);
});

test("GET /stats accepts STATS_KEY only in the X-Stats-Key header, not in the query string", async () => {
  const envStats = { STATS_KEY: "s3cret_stats", ANALYTICS: { async get() { return null; } } };
  let resp = await worker.default.fetch(new Request("https://worker.test/stats?key=s3cret_stats", { method: "GET" }), envStats);
  assert.equal(resp.status, 403);
  resp = await worker.default.fetch(
    new Request("https://worker.test/stats", { method: "GET", headers: { "X-Stats-Key": "s3cret_stats" } }),
    envStats
  );
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.ok, true);
});

test("/leaderboard/submit and /leaderboard store max scores, sanitize nicknames, and never leak PII", async () => {
  const kv = new Map();
  const envKv = { ...env, PAYMENTS: {
    async put(key, value) { kv.set(key, value); },
    async get(key) { return kv.get(key) ?? null; }
  } };
  const nowSec = Math.floor(Date.now() / 1000);
  const init1 = makeInitData(BOT_TOKEN, { id: 101, first_name: "Alice <script>", username: "secret_alice" }, nowSec);
  const init2 = makeInitData(BOT_TOKEN, { id: 202, first_name: "Bob", username: "secret_bob" }, nowSec);

  // Invalid scores rejected
  let r = await worker.default.fetch(req("/leaderboard/submit", { initData: init1, totalGoldenPaws: -5 }), envKv);
  assert.equal(r.status, 400);
  r = await worker.default.fetch(req("/leaderboard/submit", { initData: init1, totalGoldenPaws: 9e12 }), envKv);
  assert.equal(r.status, 400);
  r = await worker.default.fetch(req("/leaderboard/submit", { initData: init1 + "bad", totalGoldenPaws: 10 }), envKv);
  assert.equal(r.status, 403);

  // Submit initial scores
  r = await worker.default.fetch(req("/leaderboard/submit", { initData: init1, totalGoldenPaws: 12 }), envKv);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  let d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.score, 12);
  assert.equal(d.nickname, "Alice script");

  // Lower score does NOT overwrite higher record
  r = await worker.default.fetch(req("/leaderboard/submit", { initData: init1, totalGoldenPaws: 5 }), envKv);
  assert.equal(r.status, 200);
  d = await r.json();
  assert.equal(d.score, 12);

  // Second player beats first
  r = await worker.default.fetch(req("/leaderboard/submit", { initData: init2, totalGoldenPaws: 30 }), envKv);
  assert.equal(r.status, 200);

  // POST /leaderboard with init1 marks isMe for Alice only and leaks no username/id
  r = await worker.default.fetch(req("/leaderboard", { initData: init1 }), envKv);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.entries.length, 2);
  assert.equal(d.entries[0].rank, 1);
  assert.equal(d.entries[0].nickname, "Bob");
  assert.equal(d.entries[0].score, 30);
  assert.equal(d.entries[0].isMe, false);
  assert.equal(d.entries[1].rank, 2);
  assert.equal(d.entries[1].nickname, "Alice script");
  assert.equal(d.entries[1].score, 12);
  assert.equal(d.entries[1].isMe, true);
  const rawJson = JSON.stringify(d);
  assert.ok(!rawJson.includes("secret_alice"));
  assert.ok(!rawJson.includes("secret_bob"));
  // Millisecond timestamps may contain the same digits as a user ID.
  assert.deepEqual(Object.keys(d).sort(), ["entries", "ok"]);
  for (const entry of d.entries) {
    assert.deepEqual(Object.keys(entry).sort(), ["isMe", "nickname", "rank", "score", "ts"]);
    assert.ok(Number.isSafeInteger(entry.ts) && entry.ts > 1e12);
    assert.doesNotMatch(JSON.stringify({...entry, ts: undefined}), /101|202/);
  }

  // GET /leaderboard also works without initData
  const getReq = new Request("https://example.workers.dev/leaderboard", { method: "GET" });
  r = await worker.default.fetch(getReq, envKv);
  assert.equal(r.status, 200);
  d = await r.json();
  assert.equal(d.entries.length, 2);
  assert.ok(d.entries.every(e => e.isMe === false));
});

test("webhook handles /start, /paysupport, and strictly guards /refund by ADMIN_TELEGRAM_ID", async () => {
  const kv = new Map();
  const calls = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    return { ok: true, status: 200, async json() { return { ok: true, result: true }; } };
  };
  try {
    const baseEnv = {
      ...env,
      WEBAPP_URL: "https://example.com/game/",
      SUPPORT_CONTACT: "@test_support",
      PAYMENTS: {
        async get(k) { return kv.get(k) ?? null; },
        async put(k, v) { kv.set(k, v); },
        async delete(k) { kv.delete(k); }
      }
    };
    const sendCmd = async (text, fromId = 123, extraEnv = {}) => {
      const update = { message: { chat: { id: fromId }, from: { id: fromId }, text } };
      return worker.default.fetch(req("/webhook", update, { "X-Telegram-Bot-Api-Secret-Token": WEBHOOK_SECRET }), { ...baseEnv, ...extraEnv });
    };

    // /start sends web_app button
    let r = await sendCmd("/start ref_12345", 123);
    assert.equal(r.status, 200);
    assert.ok(calls[0].url.endsWith("/sendMessage"));
    assert.equal(calls[0].body.reply_markup.inline_keyboard[0][0].web_app.url, "https://example.com/game/");

    // /paysupport includes charge id guidance & support contact
    r = await sendCmd("/paysupport", 123);
    assert.equal(r.status, 200);
    assert.ok(calls[1].body.text.includes("telegram_payment_charge_id"));
    assert.ok(calls[1].body.text.includes("@test_support"));

    // Seed a confirmed charge + pending grant
    kv.set("charge:stx_ref_1", JSON.stringify({ userId: 555, productId: "paws_10", totalAmount: 15, currency: "XTR" }));
    kv.set("grant:555:stx_ref_1", JSON.stringify({ chargeId: "stx_ref_1", productId: "paws_10", userId: 555 }));
    kv.set("pending:555", JSON.stringify([{ chargeId: "stx_ref_1", productId: "paws_10", ts: 1 }]));

    // Without ADMIN_TELEGRAM_ID -> refused, refundStarPayment NOT called
    r = await sendCmd("/refund stx_ref_1", 999);
    assert.equal(r.status, 200);
    assert.ok(!calls.some(c => c.url.endsWith("/refundStarPayment")));

    // Non-admin -> refused, refundStarPayment NOT called
    r = await sendCmd("/refund stx_ref_1", 123, { ADMIN_TELEGRAM_ID: "999" });
    assert.equal(r.status, 200);
    assert.ok(!calls.some(c => c.url.endsWith("/refundStarPayment")));

    // Admin -> refundStarPayment called, KV marked refunded & pending grant removed
    r = await sendCmd("/refund stx_ref_1", 999, { ADMIN_TELEGRAM_ID: "999" });
    assert.equal(r.status, 200);
    const refundCall = calls.find(c => c.url.endsWith("/refundStarPayment"));
    assert.ok(refundCall);
    assert.equal(refundCall.body.user_id, 555);
    assert.equal(refundCall.body.telegram_payment_charge_id, "stx_ref_1");
    const rec = JSON.parse(kv.get("charge:stx_ref_1"));
    assert.equal(rec.refunded, true);
    assert.ok(typeof rec.refundedAt === "string");
    assert.equal(kv.has("grant:555:stx_ref_1"), false);
    assert.deepEqual(JSON.parse(kv.get("pending:555")), []);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("/create-invoice enforces per-user rate limit (10 req / 60s -> 429)", async () => {
  const kv = new Map();
  const envRL = {
    ...env,
    PAYMENTS: {
      async get(key, type) {
        const val = kv.get(key);
        if (val == null) return null;
        return type === "json" ? JSON.parse(val) : val;
      },
      async put(key, value) { kv.set(key, value); }
    }
  };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, result: "https://t.me/$inv_rl" }), { status: 200 });
  try {
    const initData = makeInitData(BOT_TOKEN, { id: 4242, first_name: "Rate" }, Math.floor(Date.now() / 1000));
    for (let i = 0; i < 10; i++) {
      const r = await worker.default.fetch(req("/create-invoice", { initData, productId: "paws_10" }), envRL);
      assert.equal(r.status, 200, `Request ${i + 1} should succeed`);
    }
    const blocked = await worker.default.fetch(req("/create-invoice", { initData, productId: "paws_10" }), envRL);
    assert.equal(blocked.status, 429);
    const body = await blocked.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, "rate_limited");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("/analytics rejects disallowed Origin header with 403 when ALLOWED_ORIGIN is set", async () => {
  const envStrict = { ...env, ALLOWED_ORIGIN: "https://giiblla.github.io" };
  const payload = { v: 1, events: [{ n: "open", ts: Date.UTC(2026, 11, 24, 12, 0, 0) }] };

  const bad = await worker.default.fetch(req("/analytics", payload, { Origin: "https://evil.example" }), envStrict);
  assert.equal(bad.status, 403);
  const badBody = await bad.json();
  assert.equal(badBody.error, "origin_forbidden");

  const good = await worker.default.fetch(req("/analytics", payload, { Origin: "https://giiblla.github.io" }), envStrict);
  assert.equal(good.status, 200);
});

test("/analytics skips raw ev:* keys for session_heartbeat and avoids redundant aggregate writes", async () => {
  let putCount = 0;
  const store = new Map();
  const analyticsKV = {
    async get(k) { return store.has(k) ? store.get(k) : null; },
    async put(k, v) { putCount++; store.set(k, v); }
  };
  const envA = { ...env, ANALYTICS: analyticsKV };
  const ts = Date.UTC(2026, 11, 25, 12, 0, 0);
  const hb = { v: 1, events: [{ n: "session_heartbeat", ts, sid: "s1", p: { duration_sec: 120 } }] };
  const r1 = await worker.default.fetch(req("/analytics", hb), envA);
  assert.equal(r1.status, 200);
  const rawKeys = Array.from(store.keys()).filter((k) => k.startsWith("ev:"));
  assert.equal(rawKeys.length, 0, "session_heartbeat must not create raw ev:* keys");
  assert.equal(store.has("stats_day:2026-12-25"), true);
  assert.equal(putCount, 1);

  // Sending the same heartbeat with no increased duration must not rewrite KV
  const r2 = await worker.default.fetch(req("/analytics", hb), envA);
  assert.equal(r2.status, 200);
  assert.equal(putCount, 1);
});

test("/leaderboard/submit returns JSON 503 when PAYMENTS KV put throws", async () => {
  const failingKV = {
    async get() { return null; },
    async put() { throw new Error("KV put() limit exceeded for the day"); }
  };
  const envFail = { ...env, PAYMENTS: failingKV };
  const initData = makeInitData(BOT_TOKEN, { id: 4242, first_name: "Tester" }, Math.floor(Date.now() / 1000));
  const resp = await worker.default.fetch(
    req("/leaderboard/submit", { initData, totalGoldenPaws: 15 }),
    envFail
  );
  assert.equal(resp.status, 503);
  const body = await resp.json();
  assert.equal(body.ok, false);
  assert.equal(body.error, "Storage limit exceeded or unavailable");
});

test('Stars orders count paid receipts even without client analytics', async()=>{
  const request=new Request('https://worker.test/stats?days=14',{headers:{'X-Stats-Key':'test'}});
  const bindings={STATS_KEY:'test',ANALYTICS:{async get(){return null;}}};
  const stats=async()=> (await worker.default.fetch(request,bindings)).json();
  assert.equal((await stats()).sales,null);
  const now=new Date().toISOString();
  bindings.PAYMENTS={
    async list(){return {list_complete:true,keys:['a','b','old'].map(name=>({name}))};},
    async get(keys){return new Map(keys.map(k=>[k,{currency:'XTR',totalAmount:15,userId:1,productId:'paws_10',createdAt:k==='old'?'2001-01-01':now}]))}
  };
  const result=await stats();
  assert.equal(result.sales.orders,2);
  assert.equal(result.sales.byDay[now.slice(0,10)],2);
  assert.equal(result.sales.stars,30);
  assert.equal(result.totals.iapGrants,0);
});
