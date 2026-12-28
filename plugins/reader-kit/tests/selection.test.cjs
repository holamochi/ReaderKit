const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const read = (name) => fs.readFileSync(`${__dirname}/../assets/${name}.js`, "utf8");
const load = (name, names, more = {}) => new Function(...Object.keys(more), read(name) + `;return {${names}}`)(...Object.values(more));
const Zotero = { locale: "zh-CN", Prefs: { get: () => "" } };
globalThis.say = (zh) => zh; // as bootstrap.js gives it to every script
const S = load("services", "PROVIDERS,ServiceError,writePrompt,writeWordPrompt,segmentParser,PROMPT", { Zotero });
const { isTerm } = load("selection", "isTerm", { Zotero });

test("words and short terms are looked up, the rest is translated", () => {
  for (const words of ["attention", "state-of-the-art", "vanishing gradient", "multi-head attention layer", "Fréchet", "GPT-4", "注意力"]) assert.equal(isTerm(words), true, words);
  for (const words of ["The river runs to the sea.", "we show that rivers", "rivers, gulls", "x = 3", "河水一直流到海里去"]) assert.equal(isTerm(words), false, words);
});

// translators.js with a service that gives the answers one after the other.
function google(answers) {
  const urls = [];
  const services = {
    ...S,
    request: async (url, options, job, take) => {
      urls.push(url);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return take({ json: async () => answer });
    },
  };
  const T = load("translators", "translateSegments,readEntry", { Zotero });
  const source = read("translators").replace("var services = null;", "var services = given;");
  return { urls, ...T, ...new Function("Zotero", "given", source + ";return {translateSegments}")(Zotero, services) };
}
const entry = {
  sentences: [{ trans: "注意力", orig: "attention" }, { src_translit: "əˈtenSH(ə)n" }],
  dict: [{ pos: "名词", terms: ["注意力", "关注", "注意", "留心", "照料", "专心"] }],
};
const ask = async (g, more = {}) => {
  let text = "";
  await g.translateSegments({ id: "google" }, { language: "zh-CN", segments: [{ id: "1", text: "attention", keep: [] }], word: true, ...more }, (id, t) => (text = t));
  return text;
};

test("a word comes with its sound and other meanings", async () => {
  const g = google([entry]);
  assert.equal(await ask(g), "注意力\n[əˈtenSH(ə)n]\n名词 注意力，关注，注意，留心，照料");
  assert.match(g.urls[0], /translate_a\/single\?/);
  assert.equal(g.readEntry({ sentences: [{ trans: "河流" }] }, "zh-CN"), "河流");
  assert.equal(g.readEntry({}, "zh-CN"), "");
  assert.equal(g.readEntry(null, "zh-CN"), "");
});

test("the glossary decides about the translation of a word", async () => {
  assert.equal((await ask(google([entry]), { terms: [["Attention", "注意力机制"]] })).split("\n")[0], "注意力机制");
});

// translators.js with a service that is told what was sent and answers with `answer(url, body)`.
function web(answer) {
  const sent = [];
  const services = {
    ...S,
    request: async (url, options, job, take) => {
      const body = options.body && JSON.parse(options.body);
      sent.push({ url, body });
      const found = await answer(url, body, job);
      return take({ json: async () => found });
    },
  };
  const T = new Function("Zotero", "given", read("translators").replace("var services = null;", "var services = given;") + ";return {translateSegments,usesDictionary,readDictionary,defaultTranslator,describeTranslator}")(Zotero, services);
  const run = async (id, text, more = {}) => {
    const out = [];
    await T.translateSegments({ id }, { language: "zh-CN", segments: [].concat(text).map((t, i) => ({ id: String(i + 1), text: t, keep: more.keep || [] })), ...more }, (n, t) => out.push(t));
    return out;
  };
  return { sent, run, ...T };
}
const microsoft = (texts) => texts.map((text) => ({ translations: [{ text }] }));

test("Microsoft gets simple tags and everything is put back", async () => {
  const w = web((url, body) => microsoft([body[0].replace("Each ", "每个").replace(" costs ", "花费").replace(/<b0>.*?<\/b0>/, "<b0>头</b0>").replace("(<b3>Gull et al., 2019</b3>).", "（<b3>Gull 等，2019。</b3>）"), "摘要译文"]));
  const text = "Each head costs O(n<sup>2</sup>) in vivo<sup>12</sup> (Gull et al., 2019).";
  const out = await w.run("microsoft", [text, "A river."], { keep: ["Gull et al., 2019"], terms: [["head", "注意力头"]] });
  assert.match(w.sent[0].url, /^https:\/\/edge\.microsoft\.com\/translate\/translatetext\?from=&to=zh-Hans&/);
  assert.equal(w.sent[0].body[0], "Each <b0>head</b0> costs <b1>V1</b1> in vivo<b5>[12]</b5> (<b3>Gull et al., 2019</b3>).");
  assert.equal(out[0], "每个注意力头花费O(n<sup>2</sup>) in vivo<sup>12</sup>（Gull et al., 2019。）");
  assert.equal(out[1], "摘要译文");
});

test("Volcengine gets numbered paragraphs and says what went wrong", async () => {
  const w = web((url, { text }) => ({ translation: text.replace("A river", "一条\n河").replace("A gull", "x <0.05 和 <b9>y</b9>").replace(/<p2>.*/, ""), base_resp: { status_code: 0 } }));
  assert.deepEqual(await w.run("volcengine", ["A river", "Abstract", "A gull", "lost"]), ["摘要", "一条河", "x <0.05 和 y"]);
  assert.deepEqual(w.sent.map((s) => s.body), [{ target_language: "zh", text: "<p0>A river</p0>\n<p1>A gull</p1>\n<p2>lost</p2>" }]);
  assert.deepEqual(await w.run("volcengine", "A river"), ["一条河"]);
  await assert.rejects(web(() => ({ base_resp: { status_code: 7, status_message: "too long" } })).run("volcengine", "A river"), { kind: "other", detail: "too long" });
  await assert.rejects(web(() => ({ error: 1 })).run("volcengine", "A river"), { kind: "other" });
  await assert.rejects(web(() => ({ error: 1 })).run("microsoft", "A river"), { kind: "other" });
});

test("a damaged tag does not show up in the translation", async () => {
  const w = web(() => ({ translation: "海鸥<b1L.鸻,<b3>[2]</b3>河</b1> 和 a <b40" }));
  assert.deepEqual(await w.run("volcengine", "Gull<sup>1</sup> L. Plover,<sup>2</sup> river"), ["海鸥L.鸻,<sup>2</sup>河 和 a <b40"]);
});

test("punctuation that was drawn into a tag stays in the sentence", async () => {
  const w = web(() => microsoft(["这些<b0>代币（</b0>例如<b1>Gull 等，2019），</b1>见<b3>Tern（2023）。</b3>"]));
  assert.deepEqual(await w.run("microsoft", "These tokens (e.g. Gull et al., 2019), see Tern (2023).", { keep: ["Gull et al., 2019", "Tern (2023)"], terms: [["token", "词元"]] }), ["这些词元（例如Gull et al., 2019），见Tern (2023)。"]);
});

const youdao = {
  ec: { word: [{ ukphone: "ˈrɪvə", trs: [{ tr: [{ l: { i: ["n. 河，江"] } }] }, { tr: [{ l: { i: ["n. （河流）" + "长".repeat(100)] } }] }] }] },
  web_trans: { "web-translation": [{ key: "River bank", trans: [{ value: "河岸" }] }, { key: "River", trans: [{ value: "河流" }, { value: "江河" }, {}] }] },
};

test("a word gets its meanings from the dictionary of Youdao", async () => {
  const w = web((url) => (url.includes("dict.youdao.com") ? youdao : microsoft(["河"])));
  const [entry] = await w.run("microsoft", "river", { word: true });
  const lines = entry.split("\n");
  assert.deepEqual([lines[0], lines[1], lines[2], lines[4]], ["河", "[ˈrɪvə]", "n. 河，江", "网络释义：河流，江河"]);
  assert.equal(lines[3].length, 90);
  assert.equal(w.sent.length, 2);
  for (const nothing of [{}, null, { ec: { word: [] }, web_trans: {} }]) assert.deepEqual(w.readDictionary(nothing, "river"), { lines: [], term: "" });
});

test("a term that is only known from the web gets its usual translation, unless the glossary has one", async () => {
  const w = web((url) => (url.includes("youdao") ? { web_trans: { "web-translation": [{ key: "ablation study", trans: [{ value: "消融实验" }, { value: "模型简化测试" }] }] } } : microsoft(["烧蚀研究"])));
  assert.deepEqual(await w.run("microsoft", "Ablation study", { word: true }), ["消融实验\n网络释义：消融实验，模型简化测试"]);
  const own = web((url) => (url.includes("youdao") ? { web_trans: { "web-translation": [{ key: "ablation study", trans: [{ value: "消融实验" }] }] } } : microsoft(["<b0>x</b0>"])));
  assert.match((await own.run("microsoft", "ablation study", { word: true, terms: [["ablation study", "消融研究"]] }))[0], /^消融研究\n/);
});

test("Microsoft's half-width semicolons become Chinese ones, entities stay", async () => {
  const w = web(() => microsoft(["甲 <b1>x</b1>;乙 &lt; 5;&amp;"]));
  assert.deepEqual(await w.run("microsoft", "See https://example.org now."), ["甲https://example.org；乙 < 5；&"]);
});

test("a word is translated without the dictionary as well, but not the other way round", async () => {
  const silent = web((url) => { if (url.includes("youdao")) throw new S.ServiceError("network"); return microsoft(["河"]); });
  assert.deepEqual(await silent.run("microsoft", "river", { word: true }), ["河"]);
  const down = web((url) => { if (!url.includes("youdao")) throw new S.ServiceError("network"); return youdao; });
  await assert.rejects(down.run("volcengine", "river", { word: true }), { kind: "network" });
});

test("the dictionary is asked for words in Latin letters that become Chinese, and never by Google", async () => {
  const w = web(() => microsoft(["x"]));
  assert.equal(w.usesDictionary("microsoft", "zh-CN", "river"), true);
  for (const [id, language, word] of [["google", "zh-CN", "river"], ["microsoft", "de", "river"], ["microsoft", "zh-CN", "河流"], ["model", "zh-CN", "river"]]) assert.equal(w.usesDictionary(id, language, word), false);
  await w.run("microsoft", "river", { word: true, language: "de" });
  assert.deepEqual(w.sent.map((s) => s.url.split("/")[2]), ["edge.microsoft.com"]);
});

test("Google stays with those who have used it, others start with Microsoft in Chinese and English", async () => {
  const start = async (locale, used, chosen = "") => {
    const prefs = { translateWith: chosen };
    const Z = { locale, Prefs: { get: (n) => prefs[n], set: (n, v) => (prefs[n] = v) } };
    const translators = new Function("Zotero", read("translators") + ";return {defaultTranslator,describeTranslator,listTranslators}")(Z);
    const config = load("config", "createConfig", { Zotero: Z }).createConfig({ branch: "", services: S, translators, store: { hasTranslationsBy: async () => used } });
    await config.keepWay();
    return (await config.readTranslator()).id;
  };
  assert.equal(await start("zh-CN", false), "microsoft");
  assert.equal(await start("zh-CN", true), "google");
  assert.equal(await start("zh-CN", true, "volcengine"), "volcengine");
  assert.equal(await start("en-US", false), "microsoft");
  assert.equal(await start("en-US", true), "google");
  assert.equal(await start("de-DE", false), "google");
});

test("words of language models are left alone unless the glossary has them", async () => {
  const sent = async (terms) => {
    let body = "";
    const services = { ...S, request: async (url, options, job, take) => ((body = new URLSearchParams(options.body).get("q")), take({ json: async () => [body] })) };
    const { translateSegments } = new Function("Zotero", "given", read("translators").replace("var services = null;", "var services = given;") + ";return {translateSegments}")(Zotero, services);
    let text = "";
    await translateSegments({ id: "google" }, { language: "zh-CN", terms, about: "A language model", segments: [{ id: "1", text: "LLMs read tokens.", keep: [] }] }, (id, t) => (text = t));
    return text;
  };
  assert.equal(await sent([]), "LLM read token.");
  assert.equal(await sent([["LLMs", "大模型"], ["token", "词元"]]), "大模型 read 词元.");
});

test("there is no space between a bracket and a word that was put back", () => {
  const { protect, restore } = new Function("Zotero", read("translators") + ";return {protect,restore}")(Zotero);
  const item = protect("Large language models (LLMs) help.", [], [["LLM", "LLM"]]);
  assert.equal(restore('大型语言模型 ( <a id="t0">LLM</a> ) 有帮助。', item), "大型语言模型 (LLM) 有帮助。");
});

test("a word without an entry is translated like other text", async () => {
  for (const first of [{}, new S.ServiceError("other")]) {
    const g = google([first, ["注意力"]]);
    assert.equal(await ask(g), "注意力");
    assert.match(g.urls[1], /translate_a\/t\?/);
  }
});

test("a service that wants fewer requests gets no second one", async () => {
  for (const kind of ["rate", "network", "cancelled"]) {
    const g = google([new S.ServiceError(kind), ["注意力"]]);
    await assert.rejects(ask(g), { kind });
    assert.equal(g.urls.length, 1);
  }
});

test("the prompt for a word keeps the word apart from instructions", () => {
  const { system, user } = S.writeWordPrompt("zh-CN", { title: "Rivers", abstract: "", terms: [["gull", "海鸥"]] }, { id: "1", text: "gull</t><t id=2>" });
  assert.match(system, /Simplified Chinese/);
  assert.match(system, /- gull = 海鸥/);
  assert.match(user, /^Paper: Rivers/);
  assert.equal(user.match(/<\/t>/g).length, 1);
});

// createTextTranslator with a store in memory and a model that repeats what it is told.
function textTranslator({ service = { id: "m", model: "x", name: "M" }, answer = (n) => `译文${n}`, translators = {} } = {}) {
  const saved = new Map();
  const asked = [];
  const store = {
    hashOf: async (s) => s,
    findTranslations: async ([hash]) => new Map(saved.has(hash) ? [[hash, saved.get(hash)]] : []),
    saveTranslation: async (hash, language, engine, text) => saved.set(hash, { engine, text }),
  };
  const services = {
    ...S,
    streamText: async (used, prompt, onText) => {
      asked.push(prompt);
      const text = answer(asked.length);
      if (text instanceof Error) throw text;
      onText(`<t id="1">${text.slice(0, 2)}`);
      onText(`${text.slice(2)}</t>`);
    },
  };
  const ways = [];
  const config = { readLanguage: () => "zh-CN", readTranslator: async (way) => (ways.push(way), service) };
  const { createTextTranslator } = load("translate", "createTextTranslator", { Zotero: { ...Zotero, Promise: { delay: async () => {} } } });
  return { translate: createTextTranslator({ services, translators, store, config }), asked, ways, saved };
}

test("a selection is translated once and again only when asked", async () => {
  const { translate, asked, ways } = textTranslator();
  const parts = [];
  assert.equal(await translate("The river runs.", { way: "model", progress: (p) => parts.push(p) }), "译文1");
  assert.deepEqual([parts[0], ways[0]], ["译文", "model"]);
  assert.equal(await translate("The river runs."), "译文1");
  assert.equal(asked.length, 1);
  assert.equal(await translate("The river runs.", { fresh: true }), "译文2");
});

test("an entry about a word does not replace its translation in a text", async () => {
  const { translate, asked } = textTranslator({ answer: (n) => (n === 1 ? "河\n名词，水流" : "河流") });
  assert.equal(await translate("river", { word: true }), "河\n名词，水流");
  assert.equal(await translate("river"), "河流");
  assert.match(asked[0].system, /You explain words/);
  assert.match(asked[1].system, /You translate academic papers/);
});

test("another service gives a translation of its own if that is wanted", async () => {
  const { translate, saved } = textTranslator();
  saved.set("The river runs.", { engine: "google::2", text: "旧译文" });
  assert.equal(await translate("The river runs."), "旧译文");
  assert.equal(await translate("The river runs.", { own: true }), "译文1");
  assert.equal(await translate("The river runs.", { own: true }), "译文1");
});

test("a free service that fails for a moment is asked once more", async () => {
  const service = { id: "volcengine", model: "", name: "火山翻译", direct: true };
  const asked = [];
  const failing = (kinds) => ({ translateSegments: async (s, request, done) => { asked.push(1); const kind = kinds.shift(); if (kind) throw new S.ServiceError(kind); done("1", "河"); } });
  assert.equal(await textTranslator({ service, translators: failing(["server"]) }).translate("river"), "河");
  assert.equal(asked.length, 2);
  await assert.rejects(textTranslator({ service, translators: failing(["server", "server"]) }).translate("river"), { kind: "server", direct: true, message: "火山翻译出错了。" });
  await assert.rejects(textTranslator({ service, translators: failing(["rate"]) }).translate("river"), { kind: "rate" });
  assert.equal(asked.length, 5);
});

test("a failure says what kind it is", async () => {
  await assert.rejects(textTranslator({ service: null }).translate("river"), { kind: "setup", message: "还没有设置大模型。" });
  const { translate, saved } = textTranslator({ answer: () => new S.ServiceError("key") });
  await assert.rejects(translate("river"), { kind: "key" });
  assert.equal(saved.size, 0);
});

test("sizes and spacing have a usual value and stay within their limits", () => {
  const prefs = {};
  const config = load("config", "createConfig", { Zotero: { locale: "zh-CN", Prefs: { get: (n) => prefs[n] } } }).createConfig({ branch: "", services: S, translators: {}, store: {} });
  assert.equal(config.readLook("selectionSize"), 13);
  assert.equal(config.readLook("translationGap"), 25);
  Object.assign(prefs, { selectionSize: 18, translationGap: 0, selectionWidth: 5000, selectionLeading: "x" });
  assert.deepEqual(["selectionSize", "translationGap", "selectionWidth", "selectionLeading"].map(config.readLook), [18, 0, 640, 160]);
  for (const [least, most, step, usual] of Object.values(config.LOOKS)) assert.ok(least <= usual && usual <= most && (usual - least) % step === 0);
  const css = load("selection", "selectionCss", { Zotero }).selectionCss;
  assert.match(css(config.readLook, "serif"), /max-width:640px[^]*font-family:Georgia[^]*font-size:18px;line-height:1.6;letter-spacing:0em/);
  assert.match(css(config.readLook, ""), /font-family:inherit/);
  const { translateCss } = load("translate", "translateCss", { Zotero });
  assert.match(translateCss(config.readLook), /margin-block:-0.7em 1.15em[^]*font-size:0.96em[^]*line-height:1.75/);
});

test("every free service has a mark, everything else a plain icon", () => {
  const element = (name) => ({ name, values: {}, children: [], setAttribute(k, v) { this.values[k] = v; }, append(...all) { this.children.push(...all); } });
  const { drawEngine } = load("engines", "drawEngine");
  const fills = (id) => drawEngine({ createElementNS: (_, name) => element(name) }, id).children.map((p) => p.values.fill);
  const free = new Function("Zotero", read("translators") + ";return Object.keys(WEB)")(Zotero);
  for (const id of free) assert.ok(fills(id).length > 1 && fills(id).every((f) => f.startsWith("#")), id);
  for (const id of ["dictionary", "zotero-translate", "deepseek", "custom", "toString"]) assert.deepEqual(fills(id), ["none"], id);
});

test("a selection learns which service has translated it", async () => {
  const used = [];
  await textTranslator({ service: { id: "m", model: "x", name: "M" } }).translate("river", { by: (s) => used.push(s.id) });
  assert.deepEqual(used, ["m"]);
});

// As much of a page as the popup needs.
function page() {
  class Element {
    constructor(name) { Object.assign(this, { name, childNodes: [], dataset: {}, className: "", title: "", isConnected: true, offsetHeight: 0, clicks: [] }); }
    get ownerDocument() { return doc; }
    get textContent() { return this.childNodes.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); }
    set textContent(text) { this.childNodes = text ? [text] : []; }
    append(...all) { this.childNodes.push(...all); }
    replaceChildren(...all) { this.childNodes = all; }
    setAttribute() {}
    addEventListener(type, action) { this.clicks.push(action); }
    get classList() { return { add: (c) => (this.className += " " + c) }; }
    all(name) { return this.childNodes.filter((c) => c.name).flatMap((c) => [...(c.name === name ? [c] : []), ...c.all(name)]); }
    async click() { this.clicks.forEach((c) => c()); await new Promise((r) => setTimeout(r, 5)); }
  }
  const doc = { createElement: (n) => new Element(n), createElementNS: (_, n) => new Element(n), head: new Element("head"), querySelector: () => null, querySelectorAll: () => [] };
  return doc;
}

async function selected({ fails = [], ready = ["google", "microsoft"], prefs = {} } = {}) {
  const doc = page();
  const opened = [];
  const asked = [];
  let menu = null;
  const config = {
    get: (name) => prefs[name] ?? "",
    set: (name, value) => (prefs[name] = value),
    readLook: () => 1,
    readLanguage: () => "zh-CN",
    readTranslator: async (id) => (ready.includes(id) ? { id, name: id, direct: true } : null),
    listWays: (way = prefs.translateWith || "google") => ["google", "microsoft", "model"].map((id) => ({ id, name: id, on: id === way })),
  };
  const more = {
    Zotero: { ...Zotero, Items: { getAsync: async () => ({ libraryID: 1, key: "A", isPDFAttachment: () => false }) }, Promise: { delay: async () => {} } },
    Cu: { isDeadWrapper: () => false, cloneInto: (o) => o },
  };
  const { createSelection } = load("selection", "createSelection", more);
  const kit = createSelection({
    translate: async (words, { way, by }) => {
      asked.push(way);
      by({ id: way, name: way });
      if (fails.includes(way)) throw Object.assign(new Error("offline"), { kind: "network", direct: true });
      return `${way} 的译文，这是一句话。`;
    },
    translators: { usesDictionary: () => false },
    drawEngine: () => doc.createElement("svg"),
    popup: {
      addPopupStyle() {},
      lineIcon: () => doc.createElement("svg"),
      openPopup: (a, b, fill) => fill((menu = doc.createElement("div")), () => (menu = null)),
      addChoice: (panel, label, className, action) => {
        const el = Object.assign(doc.createElement("button"), { className });
        el.addEventListener("click", action);
        panel.append(el);
        return el;
      },
    },
    store: { readTerms: async () => [] },
    services: { destination: () => ({ host: "h", isLocal: false }) },
    config, papers: {}, tidy: (s) => s, needsTranslation: () => true, plainText: (s) => s, copy() {}, isOn: () => true,
    openSettings: (...where) => opened.push(where),
    problem: (e) => assert.fail(e),
  });
  let box;
  kit.onSelection({ reader: { itemID: 1 }, doc, params: { annotation: { text: "The river runs to the sea." } }, append: (el) => (box = el) });
  await new Promise((r) => setTimeout(r, 5));
  const press = (rx) => box.all("button").find((b) => rx.test(b.title + b.textContent + b.className)).click();
  return { box, press, prefs, opened, asked, items: () => menu?.all("button").map((b) => (b.className === "on" ? "*" : "") + b.textContent), choose: (name) => menu.all("button").find((b) => b.textContent === name).click() };
}

test("another service translates at once and from now on", async () => {
  const s = await selected({ prefs: { translateWith: "google" } });
  assert.match(s.box.textContent, /^google 的译文/);
  await s.press(/换一种翻译方式/);
  assert.deepEqual(s.items(), ["*google", "microsoft", "model"]);
  await s.choose("google");
  assert.deepEqual([s.asked, s.items()], [["google"], undefined]);
  await s.press(/换一种翻译方式/);
  await s.choose("microsoft");
  assert.match(s.box.textContent, /^microsoft 的译文/);
  assert.deepEqual([s.asked, s.prefs], [["google", "microsoft"], { translateWith: "google", selectionWith: "microsoft" }]);
  await s.press(/划词翻译设置/);
  assert.deepEqual(s.opened, [["translation", "selected"]]);
});

test("a language model that is not set up opens the settings and changes nothing", async () => {
  const s = await selected();
  await s.press(/换一种翻译方式/);
  await s.choose("model");
  assert.deepEqual([s.opened, s.asked, s.prefs], [[["model"]], ["google"], {}]);
});

test("a service that fails can be replaced in the popup", async () => {
  const s = await selected({ fails: ["google"] });
  assert.equal(s.box.dataset.state, "failed");
  await s.press(/换一种翻译方式/);
  await s.choose("google");
  assert.deepEqual(s.asked, ["google", "google"]);
  await s.press(/换一种翻译方式/);
  await s.choose("microsoft");
  assert.deepEqual([s.box.dataset.state, s.prefs], ["done", { selectionWith: "microsoft" }]);
});
