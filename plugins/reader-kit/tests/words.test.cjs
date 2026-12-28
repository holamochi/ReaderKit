const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const assets = __dirname + "/../assets/";
const read = (name) => fs.readFileSync(assets + name, "utf8");

const speak = (locale, choice) => {
  const { say, uiLocale } = new Function("Zotero", read("words.js") + ";return createWords")({ locale })(() => choice);
  return [say("中文", "English"), uiLocale()];
};

test("the interface speaks like Zotero until someone chooses", () => {
  for (const nothing of [undefined, "", "fr", "toString"]) {
    assert.deepEqual(speak("zh-CN", nothing), ["中文", "zh-CN"]);
    assert.deepEqual(speak("en-US", nothing), ["English", "en-US"]);
    assert.deepEqual(speak("de-DE", nothing), ["English", "de-DE"]);
  }
  assert.deepEqual(speak("en-US", "zh"), ["中文", "zh-CN"]);
  assert.deepEqual(speak("zh-CN", "en"), ["English", "en-US"]);
  assert.deepEqual(speak("de-DE", "en"), ["English", "en-US"]);
  // The dates of someone in Britain or Taiwan stay as they are.
  assert.deepEqual(speak("en-GB", "en"), ["English", "en-GB"]);
  assert.deepEqual(speak("zh-TW", "zh"), ["中文", "zh-TW"]);
});

test("a change shows with the next text", () => {
  let choice = "";
  const { say } = new Function("Zotero", read("words.js") + ";return createWords")({ locale: "en-US" })(() => choice);
  assert.equal(say("中文", "English"), "English");
  choice = "zh";
  assert.equal(say("中文", "English"), "中文");
});

// A script that asks Zotero by itself would not follow the choice. Only what a
// paper is translated into, and by whom at first, depends on Zotero itself.
test("no script asks Zotero for the language of its texts", () => {
  const files = ["", "settings/", "panel/"].flatMap((folder) => fs.readdirSync(assets + folder).filter((f) => f.endsWith(".js")).map((f) => folder + f));
  const asking = [...files.map((f) => [f, read(f)]), ["bootstrap.js", fs.readFileSync(assets + "../bootstrap.js", "utf8")]].filter(([, source]) => /Zotero\.locale\b/.test(source)).map(([f]) => f);
  assert.deepEqual(asking.sort(), ["config.js", "translators.js", "words.js"]);
});

// say() at the top of a script would be asked once and never again.
test("no text is chosen while a script is loaded", () => {
  const host = { importESModule: () => ({}), defineESModuleGetters() {} };
  for (const f of fs.readdirSync(assets).filter((f) => f.endsWith(".js") && f !== "words.js")) {
    const chosen = [];
    new Function("say", "ChromeUtils", read(f))((zh) => chosen.push(zh), host);
    assert.deepEqual(chosen, [], f);
  }
});
