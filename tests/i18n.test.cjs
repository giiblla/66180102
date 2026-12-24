const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function createI18n({ navLang = "en-US" } = {}) {
  const storage = new Map();
  const factories = {};
  const docEl = { lang: "" };
  const sandbox = {
    window: { GameModules: { register(name, factory) { factories[name] = factory; } } },
    navigator: { language: navLang },
    document: { documentElement: docEl },
    localStorage: {
      getItem(k) { return storage.has(k) ? storage.get(k) : null; },
      setItem(k, v) { storage.set(k, String(v)); },
      removeItem(k) { storage.delete(k); }
    },
    console
  };
  const ctx = vm.createContext(sandbox);
  for (const f of ["js/i18n.js", "js/data.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  }
  return { i18n: factories.i18n(), data: factories.data(), docEl, storage };
}

function collectKeys(obj, prefix = "") {
  const out = [];
  for (const k of Object.keys(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    const v = obj[k];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...collectKeys(v, full));
    } else {
      out.push([full, v]);
    }
  }
  return out;
}

test("ru, en, and tr dictionaries have strict key parity and no empty strings", () => {
  const { i18n } = createI18n();
  const ruEntries = collectKeys(i18n.dict.ru);
  const enEntries = collectKeys(i18n.dict.en);
  const trEntries = collectKeys(i18n.dict.tr);

  const ruKeys = new Set(ruEntries.map(([k]) => k));
  const enKeys = new Set(enEntries.map(([k]) => k));
  const trKeys = new Set(trEntries.map(([k]) => k));

  const missingInEn = [...ruKeys].filter(k => !enKeys.has(k));
  const extraInEn = [...enKeys].filter(k => !ruKeys.has(k));
  const missingInTr = [...ruKeys].filter(k => !trKeys.has(k));
  const extraInTr = [...trKeys].filter(k => !ruKeys.has(k));

  assert.deepEqual(missingInEn, [], `Missing in en: ${missingInEn.join(", ")}`);
  assert.deepEqual(extraInEn, [], `Extra in en: ${extraInEn.join(", ")}`);
  assert.deepEqual(missingInTr, [], `Missing in tr: ${missingInTr.join(", ")}`);
  assert.deepEqual(extraInTr, [], `Extra in tr: ${extraInTr.join(", ")}`);

  for (const [lang, entries] of [["ru", ruEntries], ["en", enEntries], ["tr", trEntries]]) {
    for (const [k, v] of entries) {
      assert.equal(typeof v, "string", `${lang}.${k} must be a string`);
      assert.ok(v.trim().length > 0, `${lang}.${k} must not be empty`);
    }
  }
});

test("data.js localized entries have nameRu/nameEn/nameTr and descRu/descEn/descTr", () => {
  const { data } = createI18n();
  const groups = [
    ["TECHS", data.TECHS],
    ["TALENTS", data.TALENTS],
    ["HELPERS", data.HELPERS],
    ["DECOR", data.DECOR],
    ["LAB_OPTIONS", data.LAB_OPTIONS],
    ["ACH_FAMILIES", data.ACH_FAMILIES]
  ];
  for (const [name, list] of groups) {
    assert.ok(Array.isArray(list) && list.length > 0, `${name} should be non-empty`);
    for (const item of list) {
      for (const f of ["nameRu", "nameEn", "nameTr"]) {
        assert.ok(typeof item[f] === "string" && item[f].trim().length > 0, `${name}.${item.id}.${f} missing/empty`);
      }
      if ("descRu" in item || "descEn" in item) {
        for (const f of ["descRu", "descEn", "descTr"]) {
          assert.ok(typeof item[f] === "string" && item[f].trim().length > 0, `${name}.${item.id}.${f} missing/empty`);
        }
      }
    }
  }
});

test("i18n detects tr, switches languages, updates documentElement.lang, and resolves nested keys", () => {
  const { i18n, docEl, storage } = createI18n({ navLang: "tr-TR" });
  assert.equal(i18n.initLang("tr-TR"), "tr");
  assert.equal(docEl.lang, "tr");
  assert.equal(i18n.t("app_title"), "Patiler ve Tarlalar");
  assert.equal(i18n.t("products.paws_10.title"), "10 Altın Pati");
  assert.equal(i18n.t("zones.wheat"), "Buğday Tarlası");

  i18n.setLang("en");
  assert.equal(i18n.getLang(), "en");
  assert.equal(docEl.lang, "en");
  assert.equal(storage.get("paws_patches_lang"), "en");
  assert.equal(i18n.t("app_title"), "Paws & Patches");

  i18n.setLang("ru");
  assert.equal(i18n.getLang(), "ru");
  assert.equal(docEl.lang, "ru");
  assert.equal(i18n.t("app_title"), "Лапки и Грядки");

  // Unknown key falls back to the key string itself
  assert.equal(i18n.t("does.not.exist"), "does.not.exist");
});
