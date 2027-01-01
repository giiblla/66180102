const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function loadUi(modules = {}) {
  const factories = {};
  const sandbox = {
    window: { GameModules: { register(name, factory) { factories[name] = factory; } } },
    document: { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, documentElement: { lang: "ru" } },
    console,
    setTimeout() { return 1; },
    setInterval() { return 1; }
  };
  const ctx = vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(ROOT, "js/ui.js"), "utf8");
  vm.runInContext(source.replace('return { boot, escapeHtml };', 'return { boot, escapeHtml, missingInputs, shortageText };'), ctx, { filename: "js/ui.js" });
  const GM = { get(name) { return modules[name] || {}; }, log() {}, isDebug: false };
  return factories.ui(GM);
}

test('map shortages follow stock and ignore ingredients already used for a batch', () => {
  const zone = { id: 'bread' };
  const bread = { progress: 0, isWorking: false };
  const stock = { wheat: 1 };
  const ui = loadUi({
    core: { state: { zones: { bread }, stock }, recipeFor: () => ({ wheat: 3, milk: 1 }), zoneName: id => id },
    i18n: { t: key => key }
  });
  const missing = () => ui.missingInputs(zone);
  assert.equal(ui.shortageText(missing()), 'cat_short wheat ×2, milk ×1');
  stock.wheat = 3;
  assert.equal(ui.shortageText(missing()), 'cat_short milk ×1');
  bread.isWorking = true;
  assert.equal(missing().length, 0);
  bread.isWorking = false;
  bread.progress = 0.3;
  assert.equal(missing().length, 0);
  bread.progress = 0;
  assert.equal(missing().length, 1);
  stock.milk = 1;
  assert.equal(missing().length, 0);
});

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
