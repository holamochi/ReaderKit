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

test("a drawing becomes an image, never part of the page", () => {
  const svg = '```svg\n<svg viewBox="0 0 9 9"><script>alert(1)</script><text>\'a\'</text></svg>';
  assert.equal(html("a\n\n" + svg), '<p>a</p><figure class="drawing waiting"></figure>');
  const done = html(svg + "\n```\nb");
  assert.match(done, /^<figure class="drawing"><img alt="" src="data:image\/svg\+xml,%3Csvg%20xmlns%3D%22http[^"'<>]*"><\/figure><p>b<\/p>$/);
  assert.match(html("```html\n<b>x</b>\n```"), /^<pre><code>&lt;b/);
});

test("an answer cannot bring its own HTML", () => {
  const out = html('<img src=x onerror=alert(1)> [a](javascript:alert(1)) <script>1</script> [b](https://x.org/"onclick="1)');
  assert.ok(!/<img|<script|javascript:alert\(1\)"|"onclick/.test(out), out);
});

test("the keys for a larger and a smaller page are those of the reader", () => {
  const zoomStep = new Function(read("dom.js") + ";return zoomStep")();
  const mac = (key, code, more) => zoomStep({ key, code, metaKey: true, ...more }, true);
  assert.deepEqual([mac("=", "Equal"), mac("+", "Equal"), mac("+", "NumpadAdd"), mac("-", "Minus"), mac("-", "NumpadSubtract"), mac("0", "Digit0")], [1, 1, 1, -1, -1, 0]);
  // A German keyboard has + and - elsewhere, a French one needs Shift for 0.
  assert.deepEqual([mac("+", "BracketRight"), mac("-", "Slash"), mac("à", "Digit0"), mac("ß", "Minus")], [1, -1, 0, null]);
  assert.deepEqual([mac("b", "KeyB"), mac("=", "Equal", { metaKey: false }), mac("=", "Equal", { altKey: true }), mac("=", "Equal", { metaKey: false, ctrlKey: true })], [null, null, null, null]);
  assert.deepEqual([zoomStep({ key: "=", code: "Equal", ctrlKey: true }, false), zoomStep({ key: "=", code: "Equal", metaKey: true }, false)], [1, null]);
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

test("every part of a script that others use can be seen from outside", () => {
  // Scripts are loaded into an object. Only functions and `var` end up on it.
  const root = __dirname + "/../";
  const source = (name) => fs.readFileSync(root + name, "utf8");
  const visible = (file) => new Set(Array.from(source(`assets/${file === "cat" ? "panel/" : ""}${file}.js`).matchAll(/^(?:async )?(?:function\*?|var) (\w+)/gm), (m) => m[1]));
  const uses = Array.from(source("bootstrap.js").matchAll(/\bassets\.(\w+)\.(\w+)/g), (m) => [m[1], m[2]]);
  const names = { services: "services", store: "store", tools: "local", local: "local", translators: "translators" };
  for (const file of ["bootstrap.js", "assets/sidebar.js", "assets/translate.js", "assets/services.js", "assets/config.js"])
    for (const [, name, part] of source(file).matchAll(/(?<![\w.$])(services|store|tools|local|translators)\.(?!js\b)(\w+)/g)) uses.push([names[name], part]);
  assert.ok(uses.length > 30);
  for (const [file, part] of uses) assert.ok(visible(file).has(part), `${file}.js: ${part}`);
});

test("the cat does the most important thing", () => {
  const P = new Function(fs.readFileSync(__dirname + "/../assets/pet.js", "utf8") + ";return {moodOf,placeOfPet,LOOKS,GRID,PET_DEFAULTS}")();
  const now = 1e9;
  const mood = (state) => P.moodOf({ activeAt: now, sleepAfter: 100000, ...state }, now);
  assert.equal(mood({}), "sit");
  assert.equal(mood({ onPaper: true }), "read");
  assert.equal(mood({ act: "walk" }), "walk");
  assert.equal(mood({ act: "walk", busy: true }), "think");
  assert.equal(mood({ busy: true, joyUntil: now + 1 }), "joy");
  assert.equal(mood({ worriedUntil: now + 1, joyUntil: now + 1 }), "worried");
  assert.equal(mood({ activeAt: now - 100000 }), "sleep");
  assert.equal(mood({ activeAt: now - 100000, busy: true }), "think");
  assert.equal(mood({ activeAt: 0, sleepAfter: 0 }), "sit");
  assert.equal(mood({ dragged: true, happyUntil: now + 1 }), "carried");
  // In the corner whether the column is open or not, inside every window, back where it was put.
  const usual = P.PET_DEFAULTS.size;
  const corner = P.placeOfPet({ width: 1400, height: 900 });
  assert.deepEqual(corner, { x: 1400 - usual * P.GRID.width - 14, y: 900 - usual * P.GRID.height - 16 });
  assert.deepEqual(P.placeOfPet({ width: 1400, height: 900, panel: 380 }), corner);
  // On top of the buttons at the foot of the column, but only above the column.
  assert.deepEqual(P.placeOfPet({ width: 1400, height: 900, panel: 380, floor: 140 }), { x: corner.x, y: 900 - usual * P.GRID.height - 140 });
  assert.equal(P.placeOfPet({ width: 1400, height: 900, panel: 380, floor: 140, place: { x: 0.2, y: 1 } }).y, corner.y);
  assert.equal(P.placeOfPet({ width: 1400, height: 900, floor: 140 }).y, corner.y);
  assert.deepEqual(P.placeOfPet({ width: 200, height: 120, place: { x: 5, y: "?" } }), { x: 200 - usual * P.GRID.width - 10, y: 70 });
  assert.equal(P.placeOfPet({ width: 1400, height: 900, size: 8 }).x, corner.x - (8 - usual) * P.GRID.width);
  const cat = new Function(read("cat.js") + ";return {CAT_POSES}")();
  for (const [pose] of Object.values(P.LOOKS)) if (pose) assert.ok(cat.CAT_POSES[pose]().includes("<path"), pose);
});

test("only a signed description of a newer version is accepted", async () => {
  const crypto = require("node:crypto");
  const { sign, verify } = await import("../../../scripts/sign-update.mjs");
  const U = new Function(fs.readFileSync(__dirname + "/../assets/updates.js", "utf8") + ";return {readUpdate,isUseful,UPDATE_KEY,UPDATE_SOURCES}")();
  const pair = () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
    return [privateKey, publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64")];
  };
  const [secret, key] = pair();
  const update = { id: "reader-kit@local", version: "0.3.0", min: "10.0.11", max: "10.0.*", size: 9, sha256: "a".repeat(64), links: ["https://example.org/a.xpi"], notes: { zh: ["新"] } };
  const read = (feed) => U.readUpdate(typeof feed === "string" ? feed : JSON.stringify(feed), key, crypto.webcrypto.subtle);
  const fails = (feed, kind) => assert.rejects(read(feed), { kind });
  const feed = sign(update, secret);
  assert.deepEqual(await read(feed), update);
  assert.equal(verify(feed, key), true);
  // Changed on the way, signed by someone else, or not signed at all.
  await fails({ ...feed, payload: feed.payload.replace("0.3.0", "0.4.0") }, "signature");
  await fails({ ...feed, signature: "AAAA" }, "signature");
  await fails(sign(update, pair()[0]), "signature");
  await fails({ payload: feed.payload }, "content");
  await fails("<html>", "content");
  for (const wrong of [{ id: "gull@local" }, { version: "9" }, { sha256: "x" }, { size: 9e9 }, { links: ["http://example.org/a.xpi"] }, { links: [] }]) await fails(sign({ ...update, ...wrong }, secret), "content");

  const number = (v) => v.split(".").map((p) => (p === "*" ? 1e6 : Number(p)));
  const compare = (a, b) => number(a).map((n, i) => n - (number(b)[i] ?? 0)).find((d) => d) || 0;
  const useful = (version, zotero) => U.isUseful(update, { version, zotero }, compare);
  assert.deepEqual([useful("0.2.0", "10.0.11"), useful("0.3.0", "10.0.11"), useful("0.4.0", "10.0.11"), useful("0.2.0", "10.0.10"), useful("0.2.0", "10.1.0")], [true, false, false, false, false]);
  assert.ok(U.UPDATE_SOURCES.every((url) => url.startsWith("https://")));
});

test("no id is used twice in the panel", () => {
  const folder = __dirname + "/../assets/panel/";
  const html = fs.readFileSync(folder + "panel.html", "utf8");
  const pages = fs.readdirSync(folder).filter((f) => f.endsWith(".js") && !f.includes(".min."));
  const ids = [...html.matchAll(/\bid="([\w-]+)"/g), ...pages.flatMap((f) => [...fs.readFileSync(folder + f, "utf8").matchAll(/make\("\w+", \{ id: "([\w-]+)"/g)])].map((m) => m[1]);
  assert.ok(ids.includes("past") && ids.includes("question"));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
