const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs");
const folder = __dirname + "/../assets/panel/";
const read = (name) => fs.readFileSync(folder + name, "utf8");
const katex = require(folder + "katex.min.js");
const scripts = Array.from(read("panel.html").matchAll(/<script src="([^"]+)"/g), (m) => m[1]);

test("the scripts of the page do not use the same names", () => {
  // Browsers refuse a script that declares a name twice.
  assert.doesNotThrow(() => new Function(scripts.filter((s) => !s.includes("katex")).map(read).join("\n")));
});

const renderAnswer = new Function("katex", read("markdown.js") + read("answer.js") + ";return renderAnswer")(katex);
const html = (md) => renderAnswer(md).replace(/<math[^]*?<\/math>/g, "MATH");

test("Markdown of an answer", () => {
  assert.equal(html("## A\ntext **b** `c`\n\n---"), "<h2>A</h2><p>text <strong>b</strong> <code>c</code></p><hr>");
  assert.equal(html("- a\n  - b\n- c\n\n3. x\n4. y"), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol start="3"><li>x</li><li>y</li></ol>');
  assert.equal(html("| A | B |\n|---|:-:|\n| 1 | 2 |"), "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>");
  assert.equal(html("```js\nif (a < b) {}\n```"), "<pre><code>if (a &lt; b) {}</code></pre>");
  assert.match(html("so \\(x\\) and\n\\[\na=b\n\\]"), /data-tex="x"[^]*data-tex="a=b"/);
});

test("pages become links", () => {
  assert.equal(html("see [p. 3] and [p. 4-5]"), '<p>see <a href="#page=3">p. 3</a> and <a href="#page=4">p. 4-5</a></p>');
});

test("an answer cannot bring its own HTML", () => {
  const out = html('<img src=x onerror=alert(1)> [a](javascript:alert(1)) <script>1</script> [b](https://x.org/"onclick="1)');
  assert.ok(!/<img|<script|javascript:alert\(1\)"|"onclick/.test(out), out);
});

const P = new Function(fs.readFileSync(__dirname + "/../assets/paper.js", "utf8") + ";return {choosePages,pageList,tableText}")();

test("the pages that fit are chosen around the current one", () => {
  const paragraphs = Array.from({ length: 20 }, (_, page) => ({ page, text: "x".repeat(98), reference: false }));
  paragraphs.push({ page: 19, text: "Gull 2019", reference: true });
  assert.deepEqual(P.choosePages(paragraphs, 700, 10).pages, [1, 2, 9, 10, 11, 12, 13]);
  const all = P.choosePages(paragraphs, 1e6, 0);
  assert.equal(all.partial, false);
  assert.ok(all.text.startsWith("[p. 1]\n") && all.text.endsWith("[p. 20] References\nGull 2019"));
  assert.equal(P.pageList([1, 2, 3, 5, 7, 8]), "1–3, 5, 7–8");
});

test("rows of a table stay together", () => {
  const cell = (text) => ({ content: [{ text }] });
  assert.equal(P.tableText({ content: [{ content: [cell("A"), cell("B")] }, { content: [cell("1"), cell(" 2 ")] }] }), "A | B\n1 | 2");
});

test("errors are matched to plugins", () => {
  const M = new Function(fs.readFileSync(__dirname + "/../assets/plugins.js", "utf8") + ";return {sortErrors,shortError,findOverlaps}")();
  const line = '[JavaScript Error: "x is not a function" {file: "jar:file:///Users/a/extensions/gull@test.org.xpi!/bootstrap.js" line: 3}]';
  const found = M.sortErrors([line, "something else"], ["other@test.org", "gull@test.org"]);
  assert.deepEqual([...found.keys()], ["gull@test.org"]);
  assert.equal(M.shortError(line), "x is not a function");
});

test("the reference that is meant is chosen from several", () => {
  const C = new Function(fs.readFileSync(__dirname + "/../assets/citations.js", "utf8") + ";return {clues,chooseEntry}")();
  const entries = ["Renlong Jie and Qun Liu. 2024. Length control.", "Yuta Kikuchi and Graham Neubig. 2016. Controlling output.", "Mike Lewis. 2019. Bart."];
  assert.deepEqual(C.chooseEntry(entries, C.clues("as shown before (Kikuchi et al., ", "2016")), [entries[1]]);
  assert.equal(C.chooseEntry(entries, []).length, 3);
  assert.deepEqual(C.chooseEntry(["[12] A gull."], ["x"]), ["[12] A gull."]);
});
