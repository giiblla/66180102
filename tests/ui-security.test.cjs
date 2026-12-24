const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function loadUi() {
  const factories = {};
  const sandbox = {
    window: { GameModules: { register(name, factory) { factories[name] = factory; } } },
    document: { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, documentElement: { lang: "ru" } },
    console,
    setTimeout() { return 1; },
    setInterval() { return 1; }
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/ui.js"), "utf8"), ctx, { filename: "js/ui.js" });
  const GM = { get() { return {}; }, log() {}, isDebug: false };
  return factories.ui(GM);
}

test("escapeHtml neutralizes XSS payload <img src=x onerror=alert(1)>", () => {
  const ui = loadUi();
  const payload = `<img src=x onerror=alert(1)>`;
  const escaped = ui.escapeHtml(payload);
  assert.equal(escaped, "&lt;img src=x onerror=alert(1)&gt;");
  assert.equal(escaped.includes("<"), false);
  assert.equal(escaped.includes(">"), false);

  const attrPayload = `" onclick="alert('x')`;
  const attrEsc = ui.escapeHtml(attrPayload);
  assert.equal(attrEsc, "&quot; onclick=&quot;alert(&#39;x&#39;)");
  assert.equal(attrEsc.includes('"'), false);
  assert.equal(attrEsc.includes("'"), false);
});
