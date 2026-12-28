"use strict";
// Translation without a model of one's own: public web interfaces that need no
// key, and whatever is set up in the plugin Translate for Zotero. Google cannot
// be reached from mainland China, Microsoft and Volcengine can.
var services = null; // set by bootstrap.js

const GOOGLE = "https://translate.googleapis.com/translate_a/t";
const GOOGLE_WORD = "https://translate.googleapis.com/translate_a/single";
var DICTIONARY = "dict.youdao.com";
// `batch` is what one request may hold.
const WEB = {
  microsoft: { names: ["微软翻译", "Microsoft Translator"], host: "edge.microsoft.com", parallel: 2, batch: { segments: 20, characters: 9000 }, send: sendMicrosoft },
  volcengine: { names: ["火山翻译", "Volcengine Translate"], host: "translate.volcengine.com", parallel: 3, batch: { segments: 8, characters: 4000 }, send: sendVolcengine },
  google: { names: ["Google 翻译", "Google Translate"], host: "translate.googleapis.com", parallel: 2, batch: { segments: 25, characters: 9000 }, send: sendGoogle },
};
const zoteroTranslate = () => Zotero.PDFTranslate?.api?.translate && Zotero.PDFTranslate;

// [{ id, name, about }], those that can be used right now.
function listTranslators() {
  const list = Object.entries(WEB).map(([id, { names }]) => ({ id, name: say(...names) }));
  list.sort((a, b) => (b.id === defaultTranslator()) - (a.id === defaultTranslator()));
  if (zoteroTranslate()) list.push({ id: "zotero-translate", name: "Translate for Zotero" });
  return list;
}

// Used until the user chooses one. Zotero in Simplified Chinese or English
// translates into Simplified Chinese at first, and Google cannot be reached from
// mainland China.
function defaultTranslator() {
  return /^(zh-CN|en)/.test(Zotero.locale) ? "microsoft" : "google";
}

// The same shape as a service of services.js. `direct` says that it only translates.
function describeTranslator(id) {
  const found = listTranslators().find((t) => t.id === id);
  if (Object.hasOwn(WEB, id)) {
    const { host, parallel, batch } = WEB[id];
    return { ...found, direct: true, model: "", host, parallel, batch };
  }
  const source = Zotero.Prefs.get("extensions.zotero.ZoteroPDFTranslate.translateSource", true) || "";
  // It works through one text after the other and may be limited by its service.
  return { id, name: "Translate for Zotero", missing: !found, direct: true, model: source, parallel: 1, batch: { segments: 4, characters: 4000 }, host: `Translate for Zotero${source && ` (${source})`}` };
}

// Headings are too short for Google to know what is meant: "Abstract" becomes 抽象的.
const HEADINGS = {
  abstract: ["摘要", "摘要"], summary: ["摘要", "摘要"], introduction: ["引言", "引言"], background: ["背景", "背景"], "related work": ["相关工作", "相關研究"],
  preliminaries: ["预备知识", "預備知識"], method: ["方法", "方法"], methods: ["方法", "方法"], methodology: ["方法", "方法"], "materials and methods": ["材料与方法", "材料與方法"],
  experiments: ["实验", "實驗"], experiment: ["实验", "實驗"], evaluation: ["评估", "評估"], results: ["结果", "結果"], "results and discussion": ["结果与讨论", "結果與討論"],
  discussion: ["讨论", "討論"], limitations: ["局限", "限制"], conclusion: ["结论", "結論"], conclusions: ["结论", "結論"], "conclusion and future work": ["结论与未来工作", "結論與未來工作"],
  acknowledgments: ["致谢", "致謝"], acknowledgements: ["致谢", "致謝"], references: ["参考文献", "參考文獻"], appendix: ["附录", "附錄"], keywords: ["关键词", "關鍵詞"],
};
function knownHeading(text, language) {
  const [, number = "", words] = text.match(/^((?:\d+(?:\.\d+)*|[IVX]+|[A-Z])\.?\s+)?(.*?)[.:]?$/) || [];
  const at = ["zh-CN", "zh-TW"].indexOf(language);
  const found = at >= 0 && Object.hasOwn(HEADINGS, words.toLowerCase()) && HEADINGS[words.toLowerCase()][at];
  return found ? number + found : null;
}

const escapeText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const quoteRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyCase = (s) => s.replace(/\\?[^]/gu, (c) => (c.length === 1 && c.toLowerCase() !== c.toUpperCase() ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c));

// The text of a paragraph as HTML. What has to stay as it is and the terms of the
// glossary get numbers, so that they can be put back afterwards.
function protect(source, keep = [], terms = []) {
  const kept = [];
  const used = [];
  const text = source
    .split(/(<\/?su[bp]>)/)
    .map((part, i) => (i % 2 ? part : escapeText(part)))
    .join("");
  const fixed = [...new Set(keep)]
    .filter((k) => k.length > 3 && /\p{L}/u.test(k))
    .sort((a, b) => b.length - a.length)
    // The link of a citation often stops before its last bracket.
    .map((k) => quoteRegExp(escapeText(k)) + (/\([^)]*$/.test(k) ? "\\)?" : ""));
  const words = terms.filter(([term]) => term).sort((a, b) => b[0].length - a[0].length);
  const patterns = [
    ...fixed,
    /\p{Lu}[\p{L}'’-]+(?: (?:and|&amp;) \p{Lu}[\p{L}'’-]+| et al\.?),? \(?(?:19|20)\d\d[a-z]?\)?/u.source, // Gull and Tern (2019)
    /\[\d[\d,;\s\u2013-]*\]/.source, // [3, 7–9]
    /https?:\/\/[^\s<]*[^\s<.,;:)]/.source,
    // A symbol with an index or an exponent, but not a word with a footnote.
    /(?<![\p{L}\d])(?![^\s<]*\p{L}{4})[^\s<&]+(?:<su[bp]>[^<]*<\/su[bp]>)+(?:[\d)\]\p{Lu}](?!\p{L}))*/u.source,
  ];
  const all = new RegExp([`(?<keep>${patterns.join("|")})`, ...(words.length ? [`(?<![\\p{L}\\d])(?<term>${words.map(([t]) => anyCase(quoteRegExp(escapeText(t)))).join("|")})(?<plural>s?)(?![\\p{L}\\d])`] : [])].join("|"), "gu");
  const html = text.replace(all, (...m) => {
    const groups = m.at(-1);
    if (groups.term) {
      used.push(words.find(([t]) => escapeText(t).toLowerCase() === groups.term.toLowerCase())[1]);
      return `<a id="t${used.length - 1}">${m[0]}</a>`;
    }
    kept.push({ text: m[0], open: /\S/.test(text[m.at(-3) + m[0].length] || " ") });
    return `<span id="k${kept.length - 1}" translate="no">${m[0]}</span>`;
  });
  return { html, kept, used };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const CJK_SIDE = "[\\u3000-\\u30FF\\u3400-\\u9FFF\\uFF00-\\uFFEF]";

// The answer as text with <sub> and <sup>, everything else decoded.
function restore(html, { kept, used }) {
  // Placeholders first, so that nothing inside them is touched.
  const parts = [];
  const hold = (s) => `\uE000${parts.push(s) - 1}\uE001`;
  const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, name) => (d || x ? String.fromCodePoint(d ? Number(d) : parseInt(x, 16)) : (ENTITIES[name] ?? m)));
  const plain = (s) => s.split(/(<\/?su[bp]>)/).map((p, i) => (i % 2 ? p : decode(p))).join("");
  return html
    .replace(/<span\b[^>]*\bid="k(\d+)"[^>]*>[^]*?<\/span>/g, (m, i) => hold(plain(kept[i]?.text ?? "")) + (kept[i]?.open ? "\uE002" : ""))
    .replace(/<a\b[^>]*\bid="t(\d+)"[^>]*>[^]*?<\/a>/g, (m, i) => hold(used[i] ?? ""))
    .replace(/<(?!\/?su[bp]>)\/?[a-z][^<>]*>/gi, "")
    .replace(/\s+(?=<su[bp]>)/g, "")
    .replace(/(<su[bp]>)\s+|\s+(<\/su[bp]>)/g, "$1$2")
    .split(/(<\/?su[bp]>)/)
    .map((p, i) => (i % 2 ? p : decode(p)))
    .join("")
    // Google puts spaces around every tag, which Chinese and Japanese do not have.
    .replace(/\uE002\s*/g, "")
    .replace(new RegExp(`(${CJK_SIDE})[ \\t]+(?=\\uE000)`, "g"), "$1")
    .replace(new RegExp(`(\\uE001|</su[bp]>)\\s+(?=${CJK_SIDE}|[;,.)])`, "g"), "$1")
    .replace(new RegExp(`(${CJK_SIDE}) (?=[;,.)])`, "g"), "$1")
    .replace(/([（《「“，。；：、])[ \t]+/g, "$1")
    .replace(/([([])[ \t]+(?=\uE000)/g, "$1")
    // Two words that were kept, side by side.
    .replace(/\uE000(\d+)\uE001(?=\uE000(\d+)\uE001)/g, (m, i, j) => (/[\p{L}\d]$/u.test(parts[i]) && /^[\p{L}\d]/u.test(parts[j]) && !new RegExp(CJK_SIDE).test(parts[i].at(-1) + parts[j][0]) ? m + " " : m))
    .replace(/\uE000(\d+)\uE001/g, (m, i) => parts[i])
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// Microsoft and Volcengine damage tags with attributes. They keep <b3>…</b3>, so
// terms get even numbers and what has to stay as it is gets odd ones.
function simplify(item) {
  const { html, kept } = item;
  item.notes = [];
  return html
    .replace(/<a id="t(\d+)">([^]*?)<\/a>/g, (m, i, words) => `<b${2 * i}>${words}</b${2 * i}>`)
    .replace(/<span id="k(\d+)" translate="no">([^]*?)<\/span>/g, (m, i, words) => {
      const n = 2 * i + 1;
      // Parts of a formula would be translated or calculated with. A name
      // without a meaning is moved around like a noun.
      return `<b${n}>${/<su[bp]>/.test(kept[i].text) ? "V" + n : words}</b${n}>`;
    })
    .replace(/<sup>[\d,;\s\u2013-]+<\/sup>/g, (note) => {
      // The number of a footnote would be taken for an amount of something.
      const n = 2 * (kept.length + item.notes.push(note) - 1) + 1;
      return `<b${n}>[${note.slice(5, -6)}]</b${n}>`;
    });
}

function complicate(answer, { kept, used, notes }) {
  const text = answer.replace(/(\s*)<b(\d+)>([^]*?)<\/b\2>/g, (m, space, n, words) => {
    const i = n >> 1;
    const isTerm = n % 2 === 0;
    const source = isTerm ? "" : kept[i]?.text || "";
    // Punctuation around a word is sometimes drawn into its tag.
    let [, before, after] = words.match(/^\s*([（）“”，。、；：]*)[^]*?([（）“”，。、；：]*)\s*$/);
    if (source.startsWith("(")) before = before.replace(/（$/, "");
    if (source.endsWith(")")) after = after.replace(/^）/, "");
    if (/[.,;:]$/.test(source)) after = "";
    if (isTerm) return `${before}${space}<a id="t${i}">${words}</a>${after}`;
    if (i < kept.length) return `${before}${space}<span id="k${i}">${words}</span>${after}`;
    return notes[i - kept.length] ? before + notes[i - kept.length] + after : space + words;
  });
  // What is left of a tag that was damaged must not be read by anybody.
  const count = 2 * Math.max(used.length, kept.length + notes.length);
  return text.replace(/<\/?b(\d+)>?/g, (m, n) => (n < count ? "" : m));
}

const asJson = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function sendGoogle(items, language, job) {
  const body = new URLSearchParams();
  for (const { html } of items) body.append("q", html);
  const options = { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: String(body) };
  const answer = await services.request(`${GOOGLE}?client=gtx&sl=auto&tl=${language}&format=html`, options, job, (response) => response.json());
  return Array.isArray(answer) && answer.map((a) => (Array.isArray(a) ? a[0] : a));
}

async function sendMicrosoft(items, language, job) {
  const to = { "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" }[language] || language;
  const answer = await services.request(`https://edge.microsoft.com/translate/translatetext?from=&to=${to}&isEnterpriseClient=false`, asJson(items.map(simplify)), job, (response) => response.json());
  // It writes ; in Chinese sentences, which is also the end of an entity.
  const punctuate = (s) => (/^zh/.test(language) ? s.replace(/(&#?\w+;)|;/g, (m, entity) => entity || "；") : s);
  return Array.isArray(answer) && answer.map((a, i) => a?.translations?.[0]?.text && complicate(punctuate(a.translations[0].text), items[i]));
}

async function sendVolcengine(items, language, job) {
  const to = { "zh-CN": "zh", "zh-TW": "zh-Hant" }[language] || language;
  // It takes one text of up to about 5000 characters, so the paragraphs are numbered.
  const texts = items.map(simplify);
  const text = texts.length === 1 ? texts[0] : texts.map((t, i) => `<p${i}>${t}</p${i}>`).join("\n");
  const answer = await services.request("https://translate.volcengine.com/crx/translate/v1/", asJson({ target_language: to, text }), job, (response) => response.json());
  const status = answer?.base_resp;
  if (status?.status_code) throw new services.ServiceError("other", String(status.status_message || status.status_code).slice(0, 200));
  if (typeof answer?.translation !== "string") return null;
  // It breaks long paragraphs into lines.
  const whole = answer.translation.replace(/\s*\n\s*/g, /^(zh|ja)/.test(language) ? "" : " ");
  return items.map((item, i) => {
    const part = items.length === 1 ? whole : whole.match(new RegExp(`<p${i}>([^]*?)</p${i}>`))?.[1];
    return part && complicate(part, item);
  });
}

async function askWeb(id, { language, segments: all, terms = [], about = "" }, done, job) {
  const segments = all.filter((s) => {
    const heading = knownHeading(s.text, language);
    if (heading) done(s.id, heading);
    return !heading;
  });
  if (!segments.length) return;
  // A token of a language model is no 代币, and an LLM is no 法学硕士.
  if (/^zh/.test(language) && /language model|transformer|\bLLMs?\b/i.test(about)) terms = [...terms, ...["token", "LLM"].filter((word) => !terms.some(([t]) => t.toLowerCase().replace(/s$/, "") === word.toLowerCase())).map((word) => [word, word])];
  const items = segments.map((s) => protect(s.text, s.keep, terms));
  const answers = await WEB[id].send(items, language, job);
  if (!answers) throw new services.ServiceError("other", "unexpected answer");
  segments.forEach((s, i) => {
    if (typeof answers[i] === "string") done(s.id, language === "zh-CN" ? restore(answers[i], items[i]).replace(/显着/g, "显著") : restore(answers[i], items[i]));
  });
}

// What Google knows about a word: the translation on the first line, then how it
// is spoken and its other meanings. Empty if there is no translation.
function readEntry(answer, language) {
  const parts = Array.isArray(answer?.sentences) ? answer.sentences : [];
  const translation = parts.map((p) => p.trans || "").join("").trim();
  if (!translation) return "";
  const sound = parts.find((p) => p.src_translit)?.src_translit;
  const comma = /^(zh|ja)/.test(language) ? "，" : ", ";
  const meanings = (Array.isArray(answer.dict) ? answer.dict : [])
    .filter((d) => d.terms?.length)
    .slice(0, 4)
    .map(({ pos, terms }) => [pos, terms.slice(0, 5).join(comma)].filter(Boolean).join(" "));
  return [translation, ...(sound ? [`[${sound}]`] : []), ...meanings].join("\n");
}

async function askGoogleWord(request, done, job) {
  const { language, segments, terms = [] } = request;
  const [{ id, text }] = segments;
  const own = terms.find(([term]) => term.toLowerCase() === text.toLowerCase())?.[1];
  const options = { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: String(new URLSearchParams({ q: text })) };
  let entry = "";
  try {
    entry = await services.request(`${GOOGLE_WORD}?client=gtx&sl=auto&tl=${language}&hl=${language}&dt=t&dt=bd&dt=rm&dj=1`, options, job, async (response) => readEntry(await response.json(), language));
  } catch (e) {
    // The word can still be translated like any other text, but not by a service
    // that wants to be left alone or cannot be reached.
    if (/^(rate|network|timeout|cancelled)$/.test(e.kind)) throw e;
  }
  if (!entry) return askWeb("google", request, done, job);
  done(id, own ? [own, ...entry.split("\n").slice(1)].join("\n") : entry);
}

// Whether a word also goes to the dictionary of Youdao, which explains words of
// other languages in Chinese. Google has a dictionary of its own.
function usesDictionary(id, language, word) {
  return language === "zh-CN" && /^(microsoft|volcengine)$/.test(id) && /\p{Script=Latin}/u.test(word);
}

// How a word is spoken, its meanings, and how papers and web pages translate it.
// `term` is the usual translation of a term that a general dictionary lacks. A
// translator only has its words to go by: "ablation study" becomes 烧蚀研究.
function readDictionary(answer, word) {
  const short = (s) => (s.length > 90 ? s.slice(0, 89) + "…" : s);
  const texts = (list) => (Array.isArray(list) ? list : []).filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim());
  const found = answer?.ec?.word?.[0];
  const sound = found?.ukphone || found?.usphone;
  const meanings = texts(found?.trs?.map((t) => t?.tr?.[0]?.l?.i?.[0]));
  const same = answer?.web_trans?.["web-translation"]?.find((t) => t?.key?.toLowerCase() === word.toLowerCase());
  const web = texts(same?.trans?.map((t) => t?.value)).slice(0, 4);
  const lines = [...(sound ? [`[${sound}]`] : []), ...meanings.slice(0, 4).map(short), ...(web.length ? [short("网络释义：" + web.join("，"))] : [])];
  return { lines, term: (!meanings.length && web[0]) || "" };
}

// The translation comes from the chosen service, the lines below from Youdao.
async function askWord(id, request, done, job) {
  const [{ id: segment, text }] = request.segments;
  const isKnown = (request.terms || []).some(([term]) => term.toLowerCase() === text.toLowerCase());
  const jobs = [{}, {}];
  job.cancel = () => jobs.forEach((j) => j.cancel?.());
  let translation = "";
  const query = new URLSearchParams({ q: text, dicts: JSON.stringify({ count: 2, dicts: [["ec", "web_trans"]] }) });
  const [, { lines, term }] = await Promise.all([
    askWeb(id, request, (_, t) => (translation = t), jobs[0]).catch((e) => {
      jobs[1].cancel?.();
      throw e;
    }),
    // Nobody waits long for the other meanings, and they may be missing.
    services.request(`https://${DICTIONARY}/jsonapi?${query}`, {}, jobs[1], (response) => response.json(), 5000).then((answer) => readDictionary(answer, text)).catch(() => ({ lines: [], term: "" })),
  ]);
  if (translation) done(segment, [(!isKnown && term) || translation, ...lines].join("\n"));
}

async function askZoteroTranslate({ language, segments }, done, job) {
  const plugin = zoteroTranslate();
  if (!plugin) throw new services.ServiceError("missing");
  let stopped = false;
  job.cancel = () => (stopped = true);
  for (const s of segments) {
    const task = await plugin.api.translate(s.text.replace(/<\/?su[bp]>/g, ""), { pluginID: "reader-kit@local", langto: language });
    if (stopped) throw new services.ServiceError("cancelled");
    if (task?.status !== "success") throw new services.ServiceError("other", String(task?.result || "").replace(/\s+/g, " ").slice(0, 200));
    done(s.id, String(task.result).trim());
  }
}

// segments: [{ id, text, keep }], `keep` being words that must not change.
// Calls done(id, translation) for each of them. With `word` the only segment is
// a word, and what a dictionary says about it may follow on further lines.
function translateSegments(service, request, done, job = {}) {
  if (!Object.hasOwn(WEB, service.id)) return askZoteroTranslate(request, done, job);
  if (request.word && service.id === "google") return askGoogleWord(request, done, job);
  if (request.word && usesDictionary(service.id, request.language, request.segments[0].text)) return askWord(service.id, request, done, job);
  return askWeb(service.id, request, done, job);
}
