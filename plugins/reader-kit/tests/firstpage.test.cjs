const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs");
const F = new Function(fs.readFileSync(__dirname + "/../assets/firstpage.js", "utf8").replace('"use strict";', "") + ";return {readFirstPage,namesIn,organisationIn,splitWords,linesOf}")();

// Words as Zotero's recogniser gives them, one line after the other.
let top = 0;
const row = (size, ...cells) => {
  top += size * 1.3;
  return cells.flatMap(([x, text]) => {
    let at = x;
    return text.split(" ").map((w) => {
      const word = [at, top - size, at + w.length * size * 0.5, top, size, 1, top, 0, 0, 0, 0, 0, 0, w];
      at = word[2] + size * 0.25;
      return word;
    });
  });
};
const page = (...texts) => texts.map((text) => (text.startsWith("#") ? { page: 0, heading: true, text: text.slice(1) } : { page: 0, text }));

test("names of people, not of places", () => {
  assert.deepEqual(F.namesIn("Ann B. Gull<sup>1</sup>, Bo van der Tern<sup>2,*</sup> and Zoë O’Kestrel"), ["Ann B. Gull", "Bo van der Tern", "Zoë O’Kestrel"]);
  assert.deepEqual(F.namesIn("Ann Gull and Bo Tern, Member, IEEE"), ["Ann Gull", "Bo Tern"]);
  assert.deepEqual(F.namesIn("ANN GULL, University of Coast and Technology, China"), ["ANN GULL"]);
  assert.deepEqual(F.namesIn("张三，李四"), ["张三", "李四"]);
  for (const no of ["University of Coast, Norway", "UC Berkeley", "Computer Science", "Google Brain", "Equal Contribution", "A Survey"]) assert.deepEqual(F.namesIn(no), [], no);
});

test("the university before its school", () => {
  assert.equal(F.organisationIn("<sup>1</sup>School of Birds, University of Coast, Norway <sup>2</sup>Tern Institute"), "University of Coast");
  assert.equal(F.organisationIn("<sup>1</sup>滨海大学生命科学学院"), "滨海大学生命科学学院");
  assert.equal(F.organisationIn("Correspondence: ann@coast.edu"), "");
});

test("spaces that a file has lost", () => {
  const known = new Set(["extending", "sequence", "length", "gene", "expression", "prediction"]);
  assert.equal(F.splitWords("EXTENDINGSEQUENCELENGTH ISNOTALLYOU NEED", known), "EXTENDING SEQUENCE LENGTH IS NOT ALL YOU NEED");
  assert.equal(F.splitWords("Transformerxyz", known), "Transformerxyz");
});

test("a paper with names beside each other", () => {
  top = 60;
  const words = [...row(17, [150, "How Gulls Learn to"]), ...row(17, [150, "Read the Wind"]), ...row(10, [100, "Ann Gull"], [300, "Bo Tern"]), ...row(10, [100, "Coast University"], [300, "Tern Institute"]), ...row(12, [250, "Abstract"]), ...row(10, [100, "Gulls read the wind."])];
  const stamp = ["arXiv", ":", "2404", ".", "16866v4", "[", "q-bio", ".", "QM", "]", "12", "Dec", "2024"].map((w, i) => [10, 500 - i * 20, 20, 510 - i * 20, 20, 0, 0, 0, 0, 0, 0, 0, 0, w]);
  const found = F.readFirstPage({ paragraphs: page("#How Gulls Learn to Read the Wind", "Ann Gull Bo Tern Coast University Tern Institute", "#Abstract", "Gulls read the wind with their feathers, and this is how they learn it from others."), words: [...words, ...stamp], height: 792, created: "D:20200101" });
  assert.deepEqual(found, { title: "How Gulls Learn to Read the Wind", authors: ["Ann Gull", "Bo Tern"], anonymous: false, affiliation: "Coast University", venue: "arXiv", review: false, date: "2024-12-12", DOI: "10.48550/arXiv.2404.16866", abstract: "Gulls read the wind with their feathers, and this is how they learn it from others." });
});

test("an anonymous review copy", () => {
  top = 20;
  const words = [...row(10, [100, "Under review as a conference paper at ICLR 2026"]), ...row(17, [100, "Gulls and the Wind Above"]), ...row(10, [100, "Anonymous authors"]), ...row(10, [100, "Paper under double-blind review"]), ...row(12, [250, "ABSTRACT"])];
  const found = F.readFirstPage({ paragraphs: page("#Gulls and the Wind Above", "Anonymous authors", "Paper under double-blind review", "#ABSTRACT", "Short."), words, height: 792, created: "D:20251201" });
  assert.deepEqual([found.title, found.authors, found.anonymous, found.affiliation, found.venue, found.review, found.date], ["Gulls and the Wind Above", [], true, "", "ICLR 2026", true, "2026"]);
});

test("a page that says nothing", () => {
  const found = F.readFirstPage({ paragraphs: [], words: [], created: "" });
  assert.deepEqual([found.title, found.authors, found.date, found.anonymous], ["", [], "", false]);
});
