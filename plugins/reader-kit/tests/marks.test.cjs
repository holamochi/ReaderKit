const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs");
const M = new Function(fs.readFileSync(__dirname + "/../assets/marks.js", "utf8").replace('"use strict";', "") + ";return {readMarks,writeMark,cleanName,fits,countChoices,commonValue,findAffiliation}")();

test("a property is one line of Extra and nothing else changes", () => {
  const old = "PMID: 123\nCitation Key: gull2019\n\nfree words: with a colon";
  let extra = M.writeMark(old, "status", "select", "In Progress");
  extra = M.writeMark(extra, "rating", "rating", 4);
  extra = M.writeMark(extra, "Topic", "multi", ["attention", "长上下文"]);
  extra = M.writeMark(extra, "remark", "text", 'a "b"\nC:\\new');
  assert.ok(extra.startsWith(old + "\n"));
  assert.deepEqual(extra.slice(old.length + 1).split("\n"), ["Read_Status: In Progress", "rk.rating: 4/5", "rk.Topic: [attention | 长上下文]", 'rk.remark: "a "b"\\nC:\\\\new"']);
  assert.deepEqual(M.readMarks(extra), {
    status: { type: "select", value: "In Progress" },
    rating: { type: "rating", value: 4 },
    Topic: { type: "multi", value: ["attention", "长上下文"] },
    remark: { type: "text", value: 'a "b"\nC:\\new' },
  });
  for (const [key, type] of [["rating", "rating"], ["remark", "text"], ["Topic", "multi"], ["status", "select"]]) extra = M.writeMark(extra, key, type, undefined);
  assert.equal(extra, old);
});

test("a change stays in its place", () => {
  const extra = "Read_Status: To Read\nRead_Status_Date: 2026-01-01T00:00:00.000Z\nPMID: 1";
  assert.equal(M.writeMark(extra, "status", "select", "Read"), extra.replace("To Read", "Read"));
  assert.equal(M.writeMark("", "status", "select", "Read"), "Read_Status: Read");
  assert.equal(M.writeMark("", "rating", "rating", 0), "");
  assert.deepEqual(M.readMarks("rk.rating: 9/5\nrk.x:\nrk.y: []\nPMID: 3"), { rating: { type: "select", value: "9/5" } });
  assert.equal(M.cleanName(' a:b |[c]\n"d" '), "a b c d");
});

const props = [
  { id: "status", type: "select" },
  { id: "rating", type: "rating" },
  { id: "tags", type: "multi" },
  { id: "remark", type: "text" },
];
const papers = [
  { status: "Read", rating: 5, tags: ["a", "b"] },
  { status: "Read", rating: 2, tags: ["a"] },
  { status: "new", tags: ["b"] },
  { status: "In Progress", rating: 4 },
];

test("choices are counted beside what is chosen elsewhere", () => {
  assert.deepEqual(M.countChoices(papers, props, {}), {
    shown: 4,
    counts: { status: { Read: 2, new: 1, "In Progress": 1 }, rating: { 1: 3, 2: 3, 3: 2, 4: 2, 5: 1 }, tags: { a: 2, b: 2 } },
  });
  const chosen = { status: ["Read"], tags: ["b"] };
  const { shown, counts } = M.countChoices(papers, props, chosen);
  assert.equal(shown, 1);
  assert.deepEqual(counts, { status: { Read: 1, new: 1 }, rating: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }, tags: { a: 2, b: 1 } });
  // The number at a choice is what the list shows after a click on it alone.
  for (const [id, value] of [["status", "new"], ["tags", "a"]]) assert.equal(counts[id][value], papers.filter((p) => M.fits(p, props, { ...chosen, [id]: [value] })).length);
  assert.equal(papers.filter((p) => M.fits(p, props, { rating: 4 })).length, 2);
});

test("what several papers have in common", () => {
  assert.deepEqual(M.commonValue(papers.slice(0, 2), props[0]), { same: true, value: "Read" });
  assert.deepEqual(M.commonValue(papers, props[1]), { same: false, value: null });
  assert.deepEqual(M.commonValue(papers, props[2]).list, [{ id: "a", count: 2 }, { id: "b", count: 2 }]);
});

test("many papers are counted quickly", () => {
  const many = Array.from({ length: 20000 }, (_, i) => ({ ...papers[i % 4], tags: ["t" + (i % 300), "a"] }));
  const start = performance.now();
  M.countChoices(many, props, { status: ["Read"], rating: 3 });
  assert.ok(performance.now() - start < 400);
});

test("the institution of the first author", () => {
  const page = (...texts) => texts.map((text) => ({ page: 0, text }));
  assert.equal(M.findAffiliation(page("Attention Is All You Need", "Ashish Vaswani<sup>∗</sup>", "Google Brain", "avaswani@google.com", "Abstract", "MIT")), "Google Brain");
  assert.equal(M.findAffiliation(page("On Gulls", "Ann Gull<sup>1</sup>, Bo Tern<sup>2</sup>", "<sup>1</sup>Department of Birds, University of Coast, Norway; <sup>2</sup>Tern Institute", "Abstract")), "University of Coast");
  assert.equal(M.findAffiliation(page("海鸥研究", "张三<sup>1</sup>", "<sup>1</sup>滨海大学生命科学学院", "摘要")), "滨海大学生命科学学院");
  assert.equal(M.findAffiliation(page("A title about University life", "No place here", "Abstract", "University of Later")), "");
});

test("the arrangement of the panel", () => {
  const prefs = {};
  const Zotero = { locale: "en-US" };
  const source = fs.readFileSync(__dirname + "/../assets/library.js", "utf8").replace('"use strict";', "");
  const make = new Function("Zotero", source + ";return createLibrary")(Zotero);
  const library = make({ marks: M, get: (name) => prefs[name], set: (name, value) => (prefs[name] = value) });
  const names = (list) => list.map((e) => e.id);
  const first = library.setup();
  assert.deepEqual(names(first.props), ["status", "rating", "tags", "remark"]);
  assert.deepEqual(first.props[0].options.map((o) => [o.id, o.name, o.color]), [["new", "Unread", "gray"], ["In Progress", "Reading", "blue"], ["Read", "Read", "green"]]);
  assert.deepEqual(first.fields.filter((f) => f.shown).map((f) => f.name), ["Authors", "Institution", "Published in", "Year", "DOI", "Collections"]);
  // A saved arrangement keeps its order. What came later is added at the end.
  prefs.libraryPanel = JSON.stringify({ props: [{ id: "Topic", type: "multi", shown: true, options: [{ id: "a", color: "red" }] }, { id: "rating", type: "rating", shown: false }], fields: [{ id: "DOI", shown: false }, { id: "gone", shown: true }], blocks: [{ id: "file", shown: false }] });
  const next = library.setup();
  assert.deepEqual(names(next.props), ["Topic", "rating", "status", "tags", "remark"]);
  assert.deepEqual([next.props[0].name, next.props[0].options[0].color, next.props[1].name, next.props[1].shown], ["Topic", "red", "Rating", false]);
  assert.equal(next.fields[0].id, "DOI");
  assert.ok(!names(next.fields).includes("gone") && names(next.fields).includes("authors"));
  assert.deepEqual(names(next.blocks), ["file", "place", "folders", "abstract"]);
  prefs.libraryPanel = "{broken";
  assert.equal(library.setup().props.length, 4);
});

test("a file on its own keeps the lines in its note", () => {
  const N = new Function(fs.readFileSync(__dirname + "/../assets/marks.js", "utf8").replace('"use strict";', "") + ";return {readMarks,writeMark,linesInNote,noteWithLines,joinLines}")();
  const lines = N.writeMark(N.writeMark("", "status", "select", "Read"), "remark", "text", "a < b & c\nnext");
  const note = N.noteWithLines("", lines);
  assert.equal(note, '<p>Read_Status: Read</p>\n<p>rk.remark: "a &lt; b &amp; c\\nnext"</p>');
  assert.equal(N.linesInNote(note), lines);
  // Words of the reader's own stay, before and after a change.
  const own = '<div class="zotero-note"><p>My words: here</p></div>';
  const both = N.noteWithLines(own, lines);
  assert.ok(both.startsWith('<div class="zotero-note"><p>My words: here</p><p>Read_Status') && both.endsWith("</p></div>"));
  assert.equal(N.linesInNote(both), lines);
  assert.equal(N.noteWithLines(both, ""), own);
  assert.equal(N.noteWithLines(note, ""), "");
  // What the entry says already is worth more than what was on the file.
  assert.equal(N.joinLines("PMID: 1\nRead_Status: Read", "Read_Status: In Progress\nrk.rating: 3/5"), "PMID: 1\nRead_Status: Read\nrk.rating: 3/5");
});
