const test = require("node:test"),
  assert = require("node:assert/strict");
const { pdfSpaces, missingSpaces, canSplit } = new Function(
  require("node:fs").readFileSync(__dirname + "/../assets/spacing.js", "utf8") +
    ";return {pdfSpaces,missingSpaces,canSplit}",
)();
const item = (str) => ({
  str,
  hasEOL: false,
  dir: "ltr",
  width: str === " " ? 2.5 : 22,
  height: str === " " ? 0 : 10,
  transform: [10, 0, 0, 10, 100, 200],
});
const ref = (...strs) => pdfSpaces(strs.map(item));
const s = "Wefollowedtheriver";
const pdf = ref("We", " ", "followed", " ", "the", " ", "river");
test("only verified boundaries, including punctuation", () => {
  assert.deepEqual(missingSpaces(s, pdf), [2, 10, 13]);
  assert.deepEqual(missingSpaces("Sunrise.The hills", ref("Sunrise.", " ", "The hills")), [8]);
  assert.deepEqual(missingSpaces("We followed the river", pdf), []);
  assert.deepEqual(missingSpaces("WEFOLLOWEDTHERIVER", pdf), []);
});
test("retain names, identifiers, and ambiguous duplicates", () => {
  assert.deepEqual(missingSpaces("We use OpenAI and WebGL", ref("We use OpenAI and WebGL")), []);
  assert.deepEqual(missingSpaces(s, ref("We", " ", "followed", " ", "the", " ", "river", s)), []);
  assert.deepEqual(missingSpaces("Wefollowedtheriver", ref(s)), []);
});
test("do not infer spaces across columns, lines, scripts or layout gaps", () => {
  for (const [idx, change] of [
    [1, { width: 20 }],
    [1, { width: 0.8 }],
    [0, { hasEOL: true }],
    [0, { dir: "rtl" }],
    [2, { transform: [10, 0, 0, 10, 200, 180] }],
  ]) {
    const items = ["We", " ", "followedtheriver"].map(item);
    Object.assign(items[idx], change);
    assert.deepEqual(missingSpaces(s, pdfSpaces(items)), []);
  }
});
test("dehyphenate only for matching, never split the broken word", () => {
  const v = ["We", " ", "followed", " ", "the", " ", "ri-", "ver"].map(item);
  v[6].hasEOL = true;
  assert.deepEqual(missingSpaces(s, pdfSpaces(v)), [2, 10, 13]);
});
test("a prior Find or saved caret must keep the original text node", () => {
  const a = {},
    b = {};
  const block = { contains: (n) => n === a };
  const base = {
    get _searchContext() {
      throw Error("avoid creating the search index");
    },
  };
  const view = Object.create(base);
  assert.equal(canSplit(view, block, null), true);
  assert.equal(canSplit(view, block, { isCollapsed: true, rangeCount: 1, anchorNode: a }), false);
  assert.equal(
    canSplit(view, block, { isCollapsed: false, rangeCount: 1, containsNode: (n) => n === block }),
    false,
  );
  view._lastSelectionRange = { startContainer: b, endContainer: a };
  assert.equal(canSplit(view, block, null), false);
  view._lastSelectionRange = { startContainer: b, endContainer: b };
  assert.equal(canSplit(view, block, null), true);
  Object.defineProperty(view, "_searchContext", { value: {} });
  assert.equal(canSplit(view, block, null), false);
});
test("a longer exact context disambiguates a repeated phrase", () => {
  const part = "walkacrossanoldbridgetonight";
  const prefix = "The first passengers ";
  const suffix = "under the moon";
  const reference = ref(
    prefix,
    "walk",
    " ",
    "acrossanoldbridgetonight",
    suffix,
    "Then they ",
    part,
    "under the sun",
  );
  assert.deepEqual(missingSpaces(prefix + part + suffix, reference), [prefix.length + 4]);
});
