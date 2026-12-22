const test = require("node:test"),
  assert = require("node:assert/strict");
const { plan, keepsHyphen, pairCaptions } = new Function(
  require("node:fs").readFileSync(__dirname + "/../assets/cleanup.js", "utf8") +
    ";return {plan,keepsHyphen,pairCaptions}",
)();

// Text with one run per item: [text, x0, y, optional width per character].
const leaf = (page, ...runs) => ({
  text: runs.map((r) => r[0]).join(" "),
  anchor: {
    textMap: JSON.stringify(
      runs.map(([s, x, y, w = 5, soft = 0]) => {
        const n = s.replace(/\s/g, "").length + soft;
        return [soft, page, x, y, x + n * w, y + 9, ...(n > 1 ? Array(n).fill(w) : [])];
      }),
    ),
  },
});
const space = { text: " " };
const block = (type, ...content) => ({ type, content });
const words = ["The", "gulls", "were", "louder", "than", "engines", "today", "again"];
const show = (doc) => {
  const { hidden } = plan(doc);
  const read = (parent, path) =>
    parent.content
      .map((n, i) => {
        if (n.text === undefined) return read(n, [...path, i]) + "|";
        const cut = hidden.get(path.join(".") + ":" + i) || [];
        return [...n.text].filter((_, k) => !cut.some(([a, b]) => k >= a && k < b)).join("");
      })
      .join("");
  return read(doc, []);
};
// One paragraph per page, with a number before every line.
const numbered = (x = 12, step = 1, start = 1, pages = 2) => ({
  catalog: { pages: Array(pages).fill({ viewRect: [0, 0, 600, 1000] }) },
  content: Array.from({ length: pages }, (_, page) => page).map((page) =>
    block(
      "paragraph",
      ...words.flatMap((w, i) => [
        leaf(page, [String(start + (page * 8 + i) * step).padStart(3, "0"), x, 700 - i * 14, 4]),
        space,
        leaf(page, [w, 71, 700 - i * 14]),
        ...(i < 7 ? [space] : []),
      ]),
    ),
  ),
});
const clean = (words.join(" ") + "|").repeat(2);

test("hide consecutive numbers beside the text, on either side", () => {
  assert.equal(show(numbered()), clean);
  assert.equal(show(numbered(566)), clean);
  assert.equal(show(numbered(12, 5, 5)), clean);
});
test("keep numbers that stand inside the text or do not count up", () => {
  const inside = numbered(80);
  assert.equal(plan(inside).count, 0);
  const years = numbered();
  years.content.forEach((b) =>
    b.content.forEach((n, i) => i % 4 === 0 && (n.text = ["024", "017", "019", "023"][(i / 4) % 4])),
  );
  assert.equal(plan(years).count, 0);
});
test("one page is not enough evidence in a longer document", () => {
  const doc = numbered();
  doc.content[1].content = doc.content[1].content.filter((n) => !/^\d+$/.test(n.text));
  assert.equal(plan(doc).count, 0);
});
test("wrapped references with hanging numbers are kept", () => {
  const refs = (lines) => ({
    content: [0, 1].flatMap((page) =>
      words.map((w, i) => {
        const y = 700 - i * 14 * lines;
        const rows = Array.from({ length: lines }, (_, k) => [w, 71, y - k * 14]);
        return block("listitem", leaf(page, [String(page * 8 + i + 1), 50, y]), space, leaf(page, ...rows));
      }),
    ),
  });
  assert.equal(plan(refs(2)).count, 0);
  assert.equal(plan(refs(3)).count, 0);
  assert.equal(plan(refs(1)).count, 16);
});
test("an index column in a table is not a margin", () => {
  const flat = numbered();
  flat.content.forEach((b) => (b.type = "table"));
  assert.equal(plan(flat).count, 0);
  const doc = numbered();
  doc.content = doc.content.flatMap((b, page) => [
    block("table", ...words.map((w, i) => block("tablerow", block("tablecell", b.content[i * 4])))),
    block("paragraph", ...words.map((w, i) => leaf(page, [w, 71, 300 - i * 14]))),
  ]);
  assert.equal(plan(doc).count, 0);
});
test("numbers merged into the sentence are cut out by position", () => {
  const doc = {
    content: [0, 1].map((page) =>
      block(
        "paragraph",
        leaf(page, ...words.flatMap((w, i) => [[String(page * 8 + i + 1), 12, 700 - i * 14, 4], [w, 71, 700 - i * 14]])),
      ),
    ),
  };
  assert.equal(show(doc), clean);
});
test("numbers in the body font are recognised by the gap behind them", () => {
  const line = (page, i, gap) => {
    const n = String(page * 8 + i + 1).padStart(2, "0");
    const w = words[i];
    const y = 700 - i * 14;
    return {
      text: n + " " + w,
      anchor: { textMap: [[0, page, 50, y, 60 + gap + w.length * 5, y + 10, 5, 5, [gap, 5], ...Array(w.length - 1).fill(5)]] },
    };
  };
  const doc = (gap) => ({
    content: [0, 1].map((p) => block("list", ...words.map((_, i) => block("listitem", line(p, i, gap))))),
  });
  assert.equal(show(doc(14)), (words.join("|") + "||").repeat(2));
  assert.equal(plan(doc(2.5)).count, 0);
});
test("a separate column of numbers disappears as a whole", () => {
  const doc = {
    content: [0, 1].flatMap((page) => [
      {
        ...block("preformatted", { text: words.map((_, i) => String(page * 8 + i).padStart(3, "0")).join("\n") }),
        anchor: { pageRects: [[page, 73, 69, 86, 710]] },
      },
      block("paragraph", ...words.map((w, i) => leaf(page, [w, 108, 700 - i * 14]))),
    ]),
  };
  assert.equal(show(doc), ("|" + words.join("") + "|").repeat(2));
  doc.content[0].type = doc.content[2].type = "table";
  assert.equal(show(doc), ("|" + words.join("") + "|").repeat(2));
  assert.deepEqual([...plan(doc).texts], ["0", "2"]);
});
test("words split by a number are joined, real hyphens stay", () => {
  const known = new Set(["sequentially", "domain", "specific", "out", "of", "distribution"]);
  assert.equal(keepsHyphen("tokens se-", "quentially until", known), false);
  assert.equal(keepsHyphen("trained on domain-", "specific data", known), true);
  assert.equal(keepsHyphen("poorly for out-of-", "distribution", known), true);
  assert.equal(keepsHyphen("explicitly depen-", "dent on", known), false);
  const doc = numbered(566);
  const [first] = doc.content;
  first.content[2] = leaf(0, ["gu-", 71, 700]);
  first.content[6] = leaf(0, ["lls", 71, 686]);
  // Printed on the right: "gu-" + " " + number + " " + "lls".
  first.content = [first.content[2], space, first.content[4], space, first.content[6], ...first.content.slice(7)];
  assert.match(show(doc), /^gulls were/);
});
test("a page image is cut beside the numbers, not into the table", () => {
  const doc = numbered(12, 1, 1, 3);
  const [first] = doc.content;
  const row = (w, i) => [first.content[i * 4], space, leaf(0, [w, 71, 700 - i * 14], [w, 200, 700 - i * 14])];
  const table = block("table", ...words.flatMap(row));
  table.anchor = { pageRects: [[0, 12, 600, 250, 710]] };
  doc.content[0] = table;
  const { crops, texts } = plan(doc);
  const [{ left, right }] = crops.get("0");
  assert.ok(left > 0.05 && left < 0.25 && right === 0);
  assert.equal(texts.size, 0);
});
test("text that was taken for a table is shown as text", () => {
  const doc = numbered(12, 1, 1, 3);
  doc.content[0].type = "table";
  const { crops, texts, entries } = plan(doc);
  assert.deepEqual([...texts], ["0"]);
  assert.equal(crops.size + entries.size, 0);
  // It stays an image when most lines have no number.
  doc.content[0].content.push(...words.map((w, i) => leaf(0, [w, 71, 560 - i * 14])));
  assert.equal(plan(doc).texts.size, 0);
});
test("references with a hanging indent are separated", () => {
  const starts = (xs, type = "paragraph") => {
    const doc = numbered(12, 1, 1, 3);
    doc.content[0].type = type;
    xs.forEach((x, i) => (doc.content[0].content[i * 4 + 2] = leaf(0, [words[i], x, 700 - i * 14])));
    const { texts, entries } = plan(doc);
    assert.equal(texts.size, type === "table" ? 1 : 0);
    return [...entries].map(([key, at]) => key + "@" + at).join();
  };
  const hanging = [71, 82, 82, 71, 82, 71, 82, 82];
  assert.equal(starts(hanging), "0:14@0,0:22@0");
  assert.equal(starts(hanging, "table"), "0:14@0,0:22@0");
  // The end of a reference from the previous column comes first.
  assert.equal(starts([82, 82, 71, 82, 82, 71, 82, 82]), "0:10@0,0:22@0");
  // First lines of paragraphs, a centred formula and plain text stay as they are.
  assert.equal(starts([82, 71, 71, 71, 82, 71, 71, 71]), "");
  assert.equal(starts([71, 82, 95, 88, 82, 97, 71, 71]), "");
  assert.equal(starts([71, 71, 71, 71, 71, 71, 71, 71]), "");
});
test("two texts on one line share a rectangle but not a position", () => {
  // Zotero gives a link the rectangle of its line and shifts the first letter.
  const doc = numbered(12, 1, 1, 3);
  doc.content[0].type = "table";
  doc.content[0].content.splice(3, 0, {
    text: "gull",
    anchor: { textMap: [[0, 0, 71, 700, 110, 709, [19, 5], 5, 5, 5]] },
  });
  assert.equal(plan(doc).texts.size, 1);
});
test("a page image that covers a second column keeps its text", () => {
  // Numbers on the right at 566, a figure at 71 and body text up to 500.
  const doc = numbered(566, 1, 1, 3);
  const [first] = doc.content;
  first.type = "image";
  first.anchor = { pageRects: [[0, 71, 600, 580, 710]] };
  doc.content.push(block("paragraph", ...words.map((w, i) => leaf(0, [w, 500 - w.length * 5, 700 - i * 14]))));
  const [{ left, right }] = plan(doc).crops.get("0");
  const edge = 580 - right * (580 - 71);
  assert.ok(left === 0 && edge >= 500 && edge < 566);
});
test("ignore a broken or missing coordinate map", () => {
  const doc = numbered();
  doc.content[0].content[2].anchor.textMap = "[[0,0,1";
  doc.content[0].content[6].anchor.textMap = "[[0,0,71,686,76,695]]";
  assert.equal(show(doc), clean);
  assert.equal(plan({ content: [block("paragraph", { text: "001" }, { text: "" })] }).count, 0);
});

// A page of justified text, one block per printed line, with numbers on the left.
// A line is a string or [text, { x, end, dy, type, bold }].
const WIDTH = 400;
const printed = (lines, { pages = 3, first = 1, extra = () => [] } = {}) => {
  const content = [];
  for (let page = 0; page < pages; page++) {
    let y = 800;
    content.push(...extra(page));
    (page === 0 ? lines : Array.from({ length: 6 }, (_, i) => [`Filler ${"abcdef"[i]} ${"xyz"[page % 3]}.`, { end: 200 }])).forEach(
      (line, i) => {
        const [text, { x = 71, end = 71 + WIDTH, dy = 14, type = "paragraph", bold } = {}] = [line].flat();
        y -= dy;
        const node = leaf(page, [text, x, y, (end - x) / text.replace(/\s/g, "").length]);
        if (bold) node.style = { bold: true };
        content.push(block(type, leaf(page, [String(first + page * 40 + i), 12, y, 4]), space, node));
      },
    );
  }
  return { catalog: { pages: Array(pages).fill({ viewRect: [0, 0, 600, 1000] }) }, content };
};
const joined = (doc) => plan(doc).joins.map(([a, b, tight]) => `${a}${tight ? "=" : "+"}${b}`).join();

test("a stray number in the column does not spoil it", () => {
  const doc = numbered(12, 1, 1, 3);
  doc.content[0].content.splice(9, 0, leaf(0, ["2", 12, 678, 4]));
  const { count, hidden } = plan(doc);
  assert.equal(count, 24);
  assert.ok(!hidden.has("0:9"));
});
test("numbers printed over other text are taken out letter by letter", () => {
  const doc = numbered(12, 1, 101, 3);
  // "104" at 12, 16, 20 and "7." at 14 and 18 were read as one word.
  doc.content[0].content[12] = {
    text: "170.4 gulls",
    anchor: { textMap: [[0, 0, 12, 658, 60, 667, 2, 2, 2, 2, 4, [10, 5], 5, 5, 5, 5]] },
  };
  const { hidden } = plan(doc);
  const cut = hidden.get("0:12").flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i));
  assert.equal([..."170.4 gulls"].filter((_, i) => !cut.includes(i)).join(""), "7. gulls");
});
test("headers, page numbers and watermarks on every page are hidden", () => {
  const extra = (page) => [
    block("paragraph", leaf(page, ["Submitted to the Journal of Harbours", 71, 960]), space, leaf(page, [String(page + 7), 500, 960])),
    block("heading", { text: "D", anchor: { textMap: [[0, page, 200, 500, 240, 560]] } }),
    block("caption", leaf(page, [`Figure ${page + 1}.`, 71, 940]), space, leaf(page, [["Boats", "Gulls", "Ropes"][page], 120, 940])),
  ];
  const text = show(printed(["The gulls were louder than", "the engines today."], { extra }));
  assert.ok(!/Submitted|D|[789]/.test(text), text);
  assert.match(text, /Figure 1\. Boats/);
});
test("lines of one paragraph run on, new paragraphs do not", () => {
  // The rest of a sentence, a full line before it.
  assert.equal(joined(printed(["The gulls were louder", "than the engines."])), "0+1");
  assert.equal(joined(printed([["The gulls were louder", { type: "table" }], "than the engines."])), "0+1");
  // Zotero took the numbers for list markers.
  const doc = printed(["The gulls were louder", "than the engines."]);
  doc.content.splice(0, 2, block("list", ...doc.content.slice(0, 2).map((b) => block("listitem", ...b.content))));
  assert.equal(joined(doc), "0.0+0.1");
  // Even after a full stop, when nothing in print separates the lines.
  assert.equal(joined(printed(["The gulls were loud today.", "The engines were not."])), "0+1");
  // An indent, a gap, a short line, a heading, a list and the next reference.
  const apart = (...lines) => assert.equal(joined(printed(lines)), "", JSON.stringify(lines));
  apart("The gulls were loud today.", ["The engines were not.", { x: 83 }]);
  apart("The gulls were loud today.", ["The engines were not.", { dy: 30 }], "And so on and on.", "Nothing more was heard.".padEnd(30, "."));
  apart(["The gulls were loud.", { end: 250 }], "The engines were not.");
  apart("The gulls were loud today.", ["The engines", { bold: true, end: 180 }]);
  apart("The gulls were loud today:", "• the engines were not");
  apart("Harbour Studies, 4, 7–12, 2019.", "Miller, A. B., and Stone, C.: Ropes.");
});
test("a joined word loses its hyphen, a joined link gets no space", () => {
  const doc = printed(["The gulls were lou-", "der than the engines", ["Nothing is louder.", { dy: 40 }]]);
  assert.equal(joined(doc), "0=1");
  assert.equal(show(doc).slice(0, 37), "The gulls were lou|der than the engin");
  assert.equal(joined(printed(["See https://doi.", "org/10.1000/182 for more."])), "0=1");
});
test("numbered references are separated", () => {
  const doc = numbered(12, 1, 1, 3);
  const lines = ["4. Miller", "on ropes", "5. Stone", "on gulls", "2019", "6. Smith", "on boats", "2020"];
  lines.forEach((t, i) => (doc.content[0].content[i * 4 + 2] = leaf(0, [t, 71, 700 - i * 14])));
  assert.deepEqual([...plan(doc).entries.keys()], ["0:10", "0:22"]);
});
test("a sentence goes on behind a figure with its caption", () => {
  const above = "The gulls were louder than the";
  const run = (between, below = "engines of the ferry.") => {
    const doc = printed([above, below]);
    doc.content.splice(1, 0, ...between);
    return plan(doc).joins.map(([a, b, , apart]) => `${a}${apart ? "~" : "+"}${b}`).join();
  };
  const image = { type: "image", content: [{ text: "" }] };
  const caption = block("caption", leaf(0, ["Figure 1: Gulls and engines", 100, 300]));
  const note = block("paragraph", { ...leaf(0, ["Counted by hand.", 71, 280]) });
  note.content[0].anchor.textMap = note.content[0].anchor.textMap.replace("71,280", "71,282");
  assert.equal(run([image, caption]), "0~3");
  assert.equal(run([caption, image, note]), "0~4");
  assert.equal(run([{ ...note, flowClass: "auxiliary" }]), "0~2");
  assert.equal(run([note]), "");
  // An image without a caption can be a formula, a heading ends the text.
  assert.equal(run([image]), "");
  assert.equal(run([image, caption], "where x counts the gulls."), "");
  assert.equal(run([image, caption, block("heading", leaf(0, ["Ropes", 71, 290]))]), "");
  assert.equal(run([image, caption], "The engines were not."), "0~3");
  const ended = printed(["The gulls were louder than ever.", "Engines are not."]);
  ended.content.splice(1, 0, image, caption);
  assert.equal(joined(ended), "");
});
test("a sentence that starts with a table number is not a caption", () => {
  const doc = printed([
    ["Table 2 shows the number of gulls at every harbour.", { type: "caption" }],
    ["Table 2: The number of gulls at every harbour.", { type: "caption" }],
  ]);
  assert.deepEqual([...plan(doc).prose], ["0"]);
});

const all = { lineNumbers: true, paragraphs: true, tableText: true, furniture: true, captions: true };
test("every feature can be switched off", () => {
  const off = (doc, name) => plan(doc, { ...all, [name]: false });
  const lines = printed(["The gulls were louder", "than the engines."]);
  assert.equal(plan(lines).joins.length, 1);
  assert.equal(off(lines, "paragraphs").joins.length, 0);
  assert.ok(off(lines, "paragraphs").hidden.size > 0);
  assert.equal(off(lines, "lineNumbers").hidden.size, 0);
  const table = numbered(12, 1, 1, 3);
  table.content[0].type = "table";
  assert.equal(off(table, "tableText").texts.size, 0);
  assert.equal(off(table, "tableText").crops.size, 1);
  const header = printed(["The gulls were louder than", "the engines today."], {
    extra: (page) => [block("paragraph", leaf(page, ["Submitted to the Journal of Harbours", 71, 960]))],
  });
  assert.ok(plan(header).hidden.has("0:0"));
  assert.ok(!off(header, "furniture").hidden.has("0:0"));
});
test("a caption returns to the figure beside it in print", () => {
  const at = (type, text, ...box) => ({ type, content: [{ text }], anchor: { pageRects: [box] } });
  const image = at("image", "", 0, 320, 580, 510, 770);
  const caption = at("caption", "Figure 1: Gulls.", 0, 306, 533, 524, 566);
  const text = at("paragraph", "The gulls were loud.", 0, 70, 340, 290, 460);
  const pairs = (...content) => pairCaptions({ content }, new Set()).map(([c, f, below]) => `${c}>${f}${below ? "v" : "^"}`).join();
  assert.equal(pairs(image, text, caption), "2>0v");
  // Together already, on another page, in another column or too far away.
  assert.equal(pairs(text, image, caption), "");
  assert.equal(pairs(image, text, at("caption", "Figure 1", 1, 306, 533, 524, 566)), "");
  assert.equal(pairs(image, text, at("caption", "Figure 1", 0, 70, 533, 290, 566)), "");
  assert.equal(pairs(image, text, at("caption", "Figure 1", 0, 306, 400, 524, 430)), "");
  // Table titles often stand above. A figure prefers an image to a table.
  const table = at("table", "Boat Seats", 0, 306, 300, 524, 500);
  assert.equal(pairs(table, text, at("caption", "Table 1: Seats", 0, 306, 505, 524, 520)), "2>0^");
  assert.equal(pairs(table, image, text, caption), "3>1v");
  // Leftover line numbers between them do not count.
  assert.equal(pairs(image, at("paragraph", "001 002", 0, 12, 340, 30, 460), caption), "");
  // It works without line numbers, and can be switched off.
  const doc = { content: [image, text, caption] };
  assert.equal(plan(doc).captions.length, 1);
  assert.equal(plan(doc, { ...all, captions: false }).captions.length, 0);
});
