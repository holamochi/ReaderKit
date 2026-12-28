"use strict";
// From Zotero's structure of a paper to clean paragraphs that can be sent to a
// translation service. No page, no network.
const LEAF = /^(paragraph|heading|caption|listitem|note)$/;

// `targets` is the plan of the cleanup: hidden characters, rescued text, joins.
function readBlocks(structure, targets) {
  const blocks = new Map();
  const walk = (node, path, inherited) => {
    if (node.flowClass === "excluded") return;
    const nodes = Array.from(node.content || []);
    const reference = inherited || !!node.reference;
    const rescued = targets.texts.has(path);
    if (!nodes.every((n) => typeof n.text === "string")) {
      if (node.type !== "table")
        nodes.forEach((n, i) => typeof n.text === "string" || walk(n, path + "." + i, reference));
      return;
    }
    if (!LEAF.test(node.type) && !rescued) return;
    let raw = "";
    const cuts = [];
    const marks = []; // superscripts and subscripts
    nodes.forEach((n, i) => {
      const kind = n.style?.sup ? "sup" : n.style?.sub ? "sub" : "";
      if (kind && /\S/.test(n.text)) marks.push([raw.length, raw.length + n.text.length, kind]);
      for (const [a, b] of targets.hidden.get(path + ":" + i) || []) cuts.push([raw.length + a, raw.length + b]);
      raw += n.text;
    });
    const pages = [...new Set(Array.from(node.anchor?.pageRects || [], (r) => r[0]))];
    blocks.set(path, { path, type: rescued ? "rescued" : node.type, raw, cuts, marks, reference, pages, next: node.nextPart });
  };
  Array.from(structure.content || []).forEach((n, i) => walk(n, String(i), false));
  return blocks;
}

// The text of a block without line numbers and with the spaces Zotero lost.
// `gaps` are offsets in the raw text. With `tags`, superscripts and subscripts
// are marked as in HTML.
function cleanText({ raw, cuts, marks }, gaps = [], tags = false) {
  const at = new Set(gaps);
  let text = "";
  let open = null;
  for (let i = 0; i < raw.length; i++) {
    if (cuts.some(([a, b]) => i >= a && i < b)) continue;
    const mark = (tags && marks.find(([a, b]) => i >= a && i < b)) || null;
    if (mark !== open) {
      if (open) text += `</${open[2]}>`;
      if (mark) text += `<${mark[2]}>`;
      open = mark;
    }
    text += (at.has(i) ? " " : "") + raw[i];
  }
  return open ? text + `</${open[2]}>` : text;
}

function tidy(s) {
  return s
    .replace(/[\uFB00-\uFB06]/g, (c) => c.normalize("NFKC"))
    .replace(/\u00AD/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const REFERENCES = /^[\d.\s]*(references?|bibliography|works cited|literature( cited)?|参考文献)$/i;

// Zotero does not mark every list of references. Below such a heading, what
// names a year is an entry. An appendix without a heading is still translated.
const isEntry = (section, text) => REFERENCES.test(section) && /\b(19|20)\d\d[a-z]?\b/.test(text);

// Blocks that print as one paragraph become one segment, in reading order.
function buildSegments(structure, targets) {
  const blocks = readBlocks(structure, targets);
  const next = new Map();
  const taken = new Set();
  const link = (a, b, tight) => {
    if (a === b || next.has(a) || taken.has(b) || !blocks.has(a) || !blocks.has(b)) return;
    next.set(a, { to: b, tight });
    taken.add(b);
  };
  for (const [a, b, tight] of targets.joins) link(a, b, tight);
  // Paragraphs that Zotero itself continues in the next column or on the next page.
  for (const [path, { next: part }] of blocks) if (part?.length) link(path, Array.from(part).join("."), null);
  const entries = new Set(Array.from(targets.entries?.keys() || [], (key) => key.split(":")[0]));
  const segments = [];
  let section = "";
  for (const [path, first] of blocks) {
    if (taken.has(path)) continue;
    const parts = [{ block: first, tight: null }];
    for (let at = path; next.has(at); at = next.get(at).to) {
      const { to, tight } = next.get(at);
      if (parts.some((p) => p.block.path === to)) break;
      parts.push({ block: blocks.get(to), tight });
    }
    const words = tidy(cleanText(first));
    if (REFERENCES.test(words)) section = words;
    else if (first.type === "heading" && /\p{L}{2}/u.test(words) && !isEntry(section, words)) section = words;
    segments.push({
      id: path,
      type: first.type,
      parts,
      section,
      paths: parts.map((p) => p.block.path),
      pages: [...new Set(parts.flatMap((p) => p.block.pages))],
      reference: parts.some(({ block }) => block.reference || entries.has(block.path) || isEntry(section, cleanText(block))),
    });
  }
  return segments;
}

// `gapsOf` gives the offsets of lost spaces for a block.
function segmentText(segment, gapsOf = () => [], tags = false) {
  let text = "";
  segment.parts.forEach(({ block, tight }, i) => {
    const part = cleanText(block, gapsOf(block), tags);
    if (!i) return void (text = part);
    const [left, right] = [text.trimEnd(), part.trimStart()];
    // Without a verdict of the cleanup, a hyphen before a small letter splits a word.
    if (tight === null && /\p{L}-$/u.test(left) && /^\p{Ll}/u.test(right)) text = left.slice(0, -1) + right;
    else text = left + (tight ? "" : " ") + right;
  });
  // Marks side by side are one: x<sub>i</sub><sub>j</sub>
  return tidy(text.replace(/<\/(su[bp])>(\s*)<\1>/g, "$2"));
}

const CJK = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/g;
const isCJK = (language) => /^(zh|ja|ko)/.test(language);

// Worth sending: has words, is no reference and is not in the target language yet.
function needsTranslation(segment, text, language) {
  if (segment.reference || !/\p{L}{2}/u.test(text)) return false;
  if (/^\S*(@|https?:)\S*$/.test(text)) return false;
  const letters = text.match(/\p{L}/gu).length;
  return !(isCJK(language) && (text.match(CJK) || []).length > letters * 0.3);
}

// A font without a usable character table gives cipher text. The most common
// short words are then missing. Returns their share, null if it cannot tell.
const COMMON = new Set(
  "the of and in to a is for that we with de la le les des et en un une du que el los las y por der die das und den von zu il di che e o os da".split(" "),
);
function commonWords(texts) {
  const words = texts.flatMap((t) => t.toLowerCase().match(/\p{L}+/gu) || []);
  const latin = words.filter((w) => /^\p{Script=Latin}+$/u.test(w));
  if (latin.length < 200 || latin.length < words.length / 2) return null;
  return latin.filter((w) => COMMON.has(w)).length / latin.length;
}

function plainText(s) {
  return s.replace(/<\/?su[bp]>/g, "");
}

// Numbers of the source that a translation seems to have lost. Writing them in
// another unit or order of magnitude is fine: 1.5 million, 150 万, 1990s.
const FACTORS = { 千: 1e3, 万: 1e4, 百万: 1e6, 千万: 1e7, 亿: 1e8, 十亿: 1e9, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, k: 1e3, m: 1e6, b: 1e9 };
function lostNumbers(source, translation) {
  const clean = (s) => plainText(s.replace(/<(su[bp])>.*?<\/\1>/g, " ")).normalize("NFKC").replace(/(\d)[,\u2009\u202f](?=\d{3}(?!\d))/g, "$1");
  const read = (s, unit) =>
    Array.from(clean(s).matchAll(new RegExp(`\\d+(?:\\.\\d+)?(?:\\s?(${unit}))?`, "giu")), ([all, u]) => {
      const value = parseFloat(all);
      return { all: all.trim(), value, full: value * (FACTORS[u?.toLowerCase()] || 1) };
    });
  // Citations may move or lose their brackets, small numbers may become words.
  const body = source.replace(/\[[\d,;\s\u2013-]+\]/g, " ").replace(/\([^()]*\b(?:19|20)\d\d[a-z]?\)/g, " ");
  const there = read(translation, "百万|千万|十亿|[千万亿]|(?:thousand|million|billion|trillion)\\b").flatMap((n) => [n.value, n.full]);
  const has = (v) => there.some((t) => Math.abs(t - v) <= Math.abs(v) * 1e-6);
  const lost = read(body, "(?:thousand|million|billion|trillion|[kmb])\\b").filter(({ value, full, all }) => {
    if (has(value) || has(full) || /^0\d/.test(all)) return false;
    if (value <= 12 && Number.isInteger(value) && full === value) return false;
    if (/^(19|20)\d0$/.test(all) && has(value % 100)) return false; // the 1990s
    return !has(value / 100) && !has(value * 100);
  });
  return [...new Set(lost.map((n) => n.all))].slice(0, 3);
}

// What is wrong with a translation, null if it can be shown.
function problemWith(source, text, language) {
  text = plainText(text);
  if (!text) return "empty";
  const plain = (s) => s.replace(/[\s\p{P}]/gu, "").toLowerCase();
  const letters = (source.match(/\p{Script=Latin}/gu) || []).length;
  if (letters > 40 && plain(source) === plain(text)) return "untranslated";
  if (letters > 40 && isCJK(language) && !text.match(CJK)) return "untranslated";
  return null;
}
