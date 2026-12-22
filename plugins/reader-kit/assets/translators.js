"use strict";
// Translation without a model of one's own: the public web interface of Google
// Translate, which needs no key, and whatever is set up in the plugin
// Translate for Zotero.
var services = null; // set by bootstrap.js

const GOOGLE = "https://translate.googleapis.com/translate_a/t";
const zoteroTranslate = () => Zotero.PDFTranslate?.api?.translate && Zotero.PDFTranslate;

// [{ id, name, about }], those that can be used right now.
function listTranslators() {
  const zh = Zotero.locale.startsWith("zh");
  const list = [{ id: "google", name: zh ? "Google 翻译" : "Google Translate" }];
  if (zoteroTranslate()) list.push({ id: "zotero-translate", name: "Translate for Zotero" });
  return list;
}

// The same shape as a service of services.js. `direct` says that it only translates.
function describeTranslator(id) {
  const found = listTranslators().find((t) => t.id === id);
  if (id === "google") return { ...found, direct: true, model: "", parallel: 2, batch: { segments: 25, characters: 9000 }, host: "translate.googleapis.com" };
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
    .replace(/<(?!\/?su[bp]>)[^>]*>/g, "")
    .replace(/\s+(?=<su[bp]>)/g, "")
    .replace(/(<su[bp]>)\s+|\s+(<\/su[bp]>)/g, "$1$2")
    .split(/(<\/?su[bp]>)/)
    .map((p, i) => (i % 2 ? p : decode(p)))
    .join("")
    // Google puts spaces around every tag, which Chinese and Japanese do not have.
    .replace(/\uE002\s*/g, "")
    .replace(new RegExp(`(\\uE001|</su[bp]>)\\s+(?=${CJK_SIDE}|[;,.)])`, "g"), "$1")
    .replace(new RegExp(`(${CJK_SIDE}) (?=[;,.)])`, "g"), "$1")
    .replace(/([（《「“，。；：、])[ \t]+/g, "$1")
    .replace(/\uE000(\d+)\uE001/g, (m, i) => parts[i])
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

async function askGoogle({ language, segments: all, terms = [], about = "" }, done, job) {
  const segments = all.filter((s) => {
    const heading = knownHeading(s.text, language);
    if (heading) done(s.id, heading);
    return !heading;
  });
  if (!segments.length) return;
  // A token of a language model is no 代币.
  if (/^zh/.test(language) && /language model|transformer|\bLLMs?\b/i.test(about) && !terms.some(([t]) => /^tokens?$/i.test(t))) terms = [...terms, ["token", "token"]];
  const items = segments.map((s) => protect(s.text, s.keep, terms));
  const body = new URLSearchParams();
  for (const { html } of items) body.append("q", html);
  const options = { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: String(body) };
  await services.request(`${GOOGLE}?client=gtx&sl=auto&tl=${language}&format=html`, options, job, async (response) => {
    const answer = await response.json();
    if (!Array.isArray(answer)) throw new services.ServiceError("other", "unexpected answer");
    segments.forEach((s, i) => {
      const text = Array.isArray(answer[i]) ? answer[i][0] : answer[i];
      if (typeof text === "string") done(s.id, language === "zh-CN" ? restore(text, items[i]).replace(/显着/g, "显著") : restore(text, items[i]));
    });
  });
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
// Calls done(id, translation) for each of them.
function translateSegments(service, request, done, job = {}) {
  return (service.id === "google" ? askGoogle : askZoteroTranslate)(request, done, job);
}
