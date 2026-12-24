const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const read = (name) => fs.readFileSync(__dirname + "/../assets/" + name, "utf8");
const load = (sources, names, scope = {}) => new Function(...Object.keys(scope), sources + `;return {${names}}`)(...Object.values(scope));

const marked = require("../assets/panel/marked.min.js");
const page = load(read("panel/markdown.js") + read("panel/note-md.js"), "readMarkdown,escapeMarkdown,escapeLines,splitFrontMatter", { marked, say: (zh) => zh });
const files = load(read("notefiles.js"), "imageType,decodeText,encodePath", { Zotero: { locale: "zh-CN" } });
const html = (text) => page.readMarkdown(text).trim();

test("Markdown is read as it is meant", () => {
  // A closing sign between a full stop and a letter does not count by the rules.
  assert.equal(html("这是**重点。**后面"), "<p>这是<strong>重点。</strong>后面</p>");
  assert.equal(html("**“引号”**后面，*「斜」*体"), "<p><strong>“引号”</strong>后面，<em>「斜」</em>体</p>");
  assert.equal(html("snake_case_name `a*b*c` 2 * 3 * 4"), "<p>snake_case_name <code>a*b*c</code> 2 * 3 * 4</p>");
  assert.equal(html("**a `**` b**"), "<p><strong>a <code>**</code> b</strong></p>");
  assert.equal(html("==亮== a == b == c"), "<p><mark>亮</mark> a == b == c</p>");
  assert.equal(html("约 ~5 到 ~6，~~删~~"), "<p>约 ~5 到 ~6，<del>删</del></p>");
  assert.equal(html("![[图 1.png|300]] ![x](my pic.png)"), '<p><img src="图 1.png"> <img src="my pic.png"></p>');
});

test("formulas are found, money and plain brackets are not", () => {
  assert.equal(html("$x_1$ 和 \\(y^2\\)"), '<p><span class="math">$x_1$</span> 和 <span class="math">$y^2$</span></p>');
  assert.equal(html("花了 $5 和 $10"), "<p>花了 $5 和 $10</p>");
  assert.equal(html("见 \\[1\\] 和 \\(2020\\)"), "<p>见 [1] 和 (2020)</p>");
  assert.equal(html("上文\n$$\na &= b\n$$\n下文"), '<p>上文</p>\n<pre class="math">$$a &amp;= b$$</pre>\n<p>下文</p>');
  assert.equal(html("\\[\nx = 1\n\\]"), '<pre class="math">$$x = 1$$</pre>');
});

test("only signs get a backslash", () => {
  assert.equal(page.escapeMarkdown("snake_case [1] a == b 100% #tag"), "snake_case [1] a == b 100% #tag");
  assert.equal(page.escapeMarkdown("_x_ a*b $5 [a](b) <b> ~~x~~"), "\\_x\\_ a\\*b \\$5 \\[a](b) \\<b> \\~\\~x\\~\\~");
  assert.equal(page.escapeLines("# a\n1. b\n- c\n2026 d"), "\\# a\n1\\. b\n\\- c\n2026 d");
  for (const text of ["**a** `b` ~~c~~ ==d==", "C:\\dir\\ \\alpha", "&amp; <b>x</b>", "$$x$$ [[y]] ![z](z.png)", "> # - 1. ---"])
    assert.equal(html(page.escapeLines(page.escapeMarkdown(text))).replace(/<\/?p>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), text);
});

test("the lines in front of a text are not part of it", () => {
  assert.deepEqual(page.splitFrontMatter('---\ntitle: "甲: 乙"\ntags: [a]\n---\n正文'), { title: "甲: 乙", body: "正文" });
  assert.equal(page.splitFrontMatter("---\n\n时间: 今天\n\n---\n").body.length, 17);
  assert.deepEqual(page.splitFrontMatter("---\n\n只是一条线\n\n---\n"), { title: "", body: "---\n\n只是一条线\n\n---\n" });
});

test("files are known by what is in them", () => {
  const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  assert.equal(files.imageType(bytes("\x89PNG\r\n\x1a\n....")), "image/png");
  assert.equal(files.imageType(bytes("RIFF....WEBPVP8 ")), "image/webp");
  assert.equal(files.imageType(bytes('<?xml version="1.0"?>\n<svg xmlns="">')), "image/svg+xml");
  assert.equal(files.imageType(bytes("root:x:0:0:")), "");
  assert.equal(files.decodeText(new TextEncoder().encode("中文")), "中文");
  assert.equal(files.decodeText(Uint8Array.from([0xd6, 0xd0, 0xce, 0xc4])), "中文");
  assert.equal(files.decodeText(Uint8Array.from([0xff, 0xfe, 0x2d, 0x4e])), "中");
  assert.equal(files.encodePath("笔记 (1).assets/A#b.png"), "笔记%20%281%29.assets/A%23b.png");
});
