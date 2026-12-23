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
  const envKv = { ...env, PAYMENTS: { async put(key, value) { kv.set(key, value); } } };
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
  assert.equal(kv.size, 1);
  const record = JSON.parse(kv.get("charge:tg_charge_1"));
  assert.equal(record.productId, "paws_10");
  assert.equal(record.userId, 777);
  assert.equal(record.totalAmount, 15);
  assert.equal(record.currency, "XTR");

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
