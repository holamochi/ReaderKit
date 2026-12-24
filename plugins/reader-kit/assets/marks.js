"use strict";
// What a reader notes about a paper besides Zotero's own fields: a status, stars,
// choices, words. It stands in the field Extra, one line for each property, so it
// is synced, can be read without this plugin and stays when the plugin goes.
//
//   Read_Status: In Progress        the status, written as Zotero Reading List does
//   rk.rating: 4/5                  stars
//   rk.Topic: [attention | vision]  several choices
//   rk.Stage: skimmed               one choice
//   rk.remark: "Compare with 3.2."  words
//
// How the value is written says of what kind it is. So another computer can show
// a property that was made here. A file without an entry has no Extra. There the
// same lines are paragraphs in the note that belongs to the file.
var STATUS = "status";
const STATUS_LINE = "Read_Status";
const LINE = /^(?:rk\.([^:\n]+)|(Read_Status)):[ \t]*(.*)$/;

// Names become part of a line.
var cleanName = (name) => name.replace(/[:|[\]"\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

// -> { type, value } or null
function readValue(text) {
  const words = text.trim();
  if (!words) return null;
  const stars = words.match(/^([1-5])\/5$/);
  if (stars) return { type: "rating", value: Number(stars[1]) };
  if (/^\[.*\]$/.test(words)) {
    const list = words.slice(1, -1).split("|").map((s) => s.trim()).filter(Boolean);
    return list.length ? { type: "multi", value: [...new Set(list)] } : null;
  }
  if (/^".*"$/.test(words) && words.length > 2) return { type: "text", value: words.slice(1, -1).replace(/\\([\\n])/g, (_, c) => (c === "n" ? "\n" : c)) };
  return { type: "select", value: words };
}

function writeValue(type, value) {
  if (value === undefined || value === null || value === "" || value === 0 || (Array.isArray(value) && !value.length)) return "";
  if (type === "rating") return `${value}/5`;
  if (type === "multi") return `[${value.join(" | ")}]`;
  if (type === "text") return `"${value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n")}"`;
  return String(value);
}

// All properties of an entry: key -> { type, value }
function readMarks(extra) {
  const marks = {};
  if (!extra || !/^(rk\.|Read_Status:)/m.test(extra)) return marks;
  for (const row of extra.split("\n")) {
    const [, key, status, text] = row.match(LINE) || [];
    if (!key && !status) continue;
    const found = status ? { type: "select", value: text.trim() } : readValue(text);
    if (found?.value) marks[status ? STATUS : key.trim()] = found;
  }
  return marks;
}

// The field with one property changed. Every other line stays as it is.
function writeMark(extra, key, type, value) {
  const name = key === STATUS ? STATUS_LINE : "rk." + key;
  const words = writeValue(type, value);
  const line = words && `${name}: ${words}`;
  const rows = extra ? extra.split("\n") : [];
  const at = rows.findIndex((row) => row.startsWith(name + ":"));
  if (at >= 0) rows.splice(at, 1, ...(line ? [line] : []));
  else if (line) rows.push(line);
  return rows.join("\n");
}

const PARAGRAPH = /<p>((?:rk\.[^:<\n]+|Read_Status):[^<]*)<\/p>\s*/g;
const CODES = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const LETTERS = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };

// The lines in the note of a file.
var linesInNote = (html) => Array.from((html || "").matchAll(PARAGRAPH), (m) => m[1].replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, name) => LETTERS[name])).join("\n");

// The note with other lines. What else is written there stays.
function noteWithLines(html, lines) {
  const rest = (html || "").replace(PARAGRAPH, "").trim();
  const own = lines
    .split("\n")
    .filter(Boolean)
    .map((line) => `<p>${line.replace(/[&<>]/g, (c) => CODES[c])}</p>`)
    .join("\n");
  const inner = rest.match(/^([^]*)(<\/div>)$/);
  return inner && own ? `${inner[1]}${own}${inner[2]}` : [rest, own].filter(Boolean).join("\n");
}

// Both lists together. A property that `lines` has already keeps its value.
function joinLines(lines, more) {
  const known = readMarks(lines);
  let result = lines;
  for (const [key, { type, value }] of Object.entries(readMarks(more))) if (!known[key]) result = writeMark(result, key, type, value);
  return result;
}

// ---- the state of many papers ----
// `papers` is a list of { status: "Read", rating: 4, tags: [...] }, `filters` is
// { status: ["Read"], rating: 3, tags: [...] }. Choices of one property add up,
// different properties narrow each other.
function fits(values, props, filters, except = "") {
  return props.every(({ id, type }) => {
    const wanted = filters[id];
    if (id === except || !wanted || (Array.isArray(wanted) && !wanted.length)) return true;
    const value = values[id];
    if (type === "rating") return (value || 0) >= wanted;
    return type === "multi" ? !!value?.some((v) => wanted.includes(v)) : wanted.includes(value);
  });
}

// How many papers each choice would show, next to what is chosen elsewhere:
// { shown, counts: { status: { Read: 3 }, rating: { 1: 9, … 5: 2 } } }
function countChoices(papers, props, filters) {
  const counts = Object.fromEntries(props.filter((p) => p.type !== "text").map((p) => [p.id, {}]));
  let shown = 0;
  const chosen = props.filter(({ id }) => (Array.isArray(filters[id]) ? filters[id].length : filters[id]));
  for (const values of papers) {
    const misses = chosen.filter((p) => !fits(values, [p], filters));
    if (!misses.length) shown++;
    if (misses.length > 1) continue;
    for (const { id, type } of props) {
      // A paper that only one property leaves out still counts for that one.
      if (type === "text" || (misses.length && misses[0].id !== id)) continue;
      const count = counts[id];
      const value = values[id];
      if (type === "rating") for (let n = 1; n <= (value || 0); n++) count[n] = (count[n] || 0) + 1;
      else for (const v of type === "multi" ? value || [] : [value]) if (v) count[v] = (count[v] || 0) + 1;
    }
  }
  return { shown, counts };
}

// What several papers have in common, for the controls: { same, value, list }.
function commonValue(papers, { id, type }) {
  const all = papers.map((values) => values[id]);
  if (type === "multi") {
    const counts = new Map();
    for (const list of all) for (const v of list || []) counts.set(v, (counts.get(v) || 0) + 1);
    return { same: true, list: [...counts].map(([name, count]) => ({ id: name, count })) };
  }
  const same = all.every((v) => v === all[0]);
  return { same, value: same ? all[0] ?? null : null };
}

// ---- the first author's institution ----
const PLACE = /\b(Universit\w*|Institut\w*|Laborator\w*|Labs?|College|School|Academy|Hospital|Research|Polytechnic\w*|ETH|EPFL|MIT|CNRS|Inria|Google|DeepMind|Microsoft|Meta|OpenAI|Anthropic|Inc|Ltd|Corporation)\b|大学|学院|研究所|研究院|实验室|医院|公司/i;
// Looks for it in the paragraphs before the abstract. The first one belongs to
// the first author in nearly all layouts.
function findAffiliation(paragraphs) {
  const end = paragraphs.findIndex((p) => p.page > 0 || /^(abstract|summary|摘\s*要)\b/i.test(p.text) || p.text.length > 700);
  for (const { text } of paragraphs.slice(1, end < 0 ? 12 : Math.min(end, 24))) {
    const plain = text.replace(/<su[bp]>[^<]*<\/su[bp]>/g, "\n").replace(/<[^>]+>/g, "").replace(/\S+@\S+/g, "\n");
    for (const part of plain.split(/[\n;；•∗*†‡§]+/)) {
      const pieces = part.split(/[,，]\s*/).map((s) => s.replace(/^[\d\s]+/, "").trim());
      const found = pieces.find((s) => PLACE.test(s) && s.length > 2 && s.length < 90);
      if (found) return found;
    }
  }
  return "";
}
