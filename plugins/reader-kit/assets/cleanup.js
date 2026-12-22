"use strict";
// Repairs the text of Reading Mode. plan() reads the structure that Zotero made
// of the PDF and decides what to change; everything below it works on the page.
//
// Review templates print a number beside every line. Zotero reads those numbers
// as body text but keeps PDF coordinates for every character, so position and
// order identify them. The digits alone never do.
const MAX_WIDTH = 36; // points; anything wider is not a line number
const ALIGN = 2.5; // points; tolerance for one column
const MIN_RUN = 5; // numbers needed on a page to recognise a column

// Zotero stores one run per printed fragment: [flags, page, x0, y0, x1, y1,
// ...character widths]. Runs cover the visible characters of the text in order.
function readRuns(node) {
  let map = node.anchor?.textMap;
  try {
    if (typeof map === "string") map = JSON.parse(map);
  } catch (e) {
    return [];
  }
  const visible = [];
  for (let i = 0; i < node.text.length; i++) if (/\S/.test(node.text[i])) visible.push(i);
  let used = 0;
  const runs = [];
  for (const r of Array.from(map || [])) {
    const [flags, page, x0, y0, x1, y1] = r;
    const soft = (flags & 1) === 1; // a hyphen removed at the end of this line
    const length = Math.max(1, r.length - 6) - (soft ? 1 : 0);
    const from = visible[used];
    const to = visible[used + length - 1] + 1;
    used += length;
    if (length < 1) continue;
    const run = { page, x0, y0, x1, y1, from, to, soft, vertical: (flags & 2) === 2 };
    run.boxes = run.vertical ? [] : readBoxes(run, Array.from(r).slice(6));
    runs.push(...splitRun(run, node.text));
  }
  // Without an exact match the offsets cannot be trusted.
  return used === visible.length ? runs : [];
}

// Where each character stands. Two texts on one printed line, such as a sentence
// and a link in it, can both carry the rectangle of the whole line, so the
// rectangle is narrowed to the characters.
function readBoxes(run, widths) {
  const boxes = [];
  let x = run.x0;
  for (const w of widths) {
    const [shift, width] = typeof w === "number" ? [0, w] : w;
    boxes.push({ x0: x + shift, x1: x + shift + width, gap: shift });
    x += shift + width;
  }
  if (!boxes.length) return boxes;
  run.x0 = boxes[0].x0;
  run.x1 = boxes.at(-1).x1;
  if (run.soft) boxes.pop();
  return boxes;
}

// A number in the same font as the body shares a run with its line. Only the
// wide gap between them shows that it was printed apart.
function splitRun(run, text) {
  const line = text.slice(run.from, run.to);
  const first = line.match(/^\d{1,5}(?=\s)/)?.[0].length;
  const last = line.match(/(?<=\s)\d{1,5}$/)?.[0].length;
  if (run.vertical || (!first && !last)) return [run];
  const { boxes } = run;
  const wide = (run.y1 - run.y0) * 0.45;
  const out = [run];
  if (first && boxes[first]?.gap > wide) {
    const to = run.from + first;
    out.unshift({ ...run, x1: boxes[first - 1].x1, to, soft: false, boxes: boxes.slice(0, first) });
    run.x0 = boxes[first].x0;
    run.boxes = boxes.slice(first);
    run.from = to + line.slice(first).search(/\S/);
  }
  const at = boxes.length - last;
  if (last && boxes[at]?.gap > wide && run.to - last > run.from) {
    out.push({ ...run, x0: boxes[at].x0, from: run.to - last, soft: false, boxes: boxes.slice(at) });
    run.x1 = boxes[at - 1].x1;
    run.boxes = run.boxes.slice(0, -last);
    run.to = run.from + text.slice(run.from, run.to - last).trimEnd().length;
  }
  return out;
}

// Text pieces in reading order. `block` and `index` match the data-ref-path and
// data-text-index attributes that the reader writes to the page.
function collectPieces(structure) {
  const pieces = [];
  const walk = (parent, path) => {
    const nodes = Array.from(parent.content || []);
    // An index column in a table or a figure axis can look the same. A "table"
    // of nothing but numbers is a column that Zotero cut off from the text.
    const weak =
      /^(table|image|math)/i.test(parent.type || "") &&
      !(parent.type === "table" && nodes.every((n) => /^[\d\s]+$/.test(n.text ?? "")));
    nodes.forEach((node, index) => {
      if (typeof node.text === "string")
        pieces.push({
          text: node.text,
          runs: readRuns(node),
          block: path.join("."),
          index,
          weak,
          type: parent.type,
          bold: !!node.style?.bold,
          rects: Array.from(parent.anchor?.pageRects || [], (r) => Array.from(r)),
          excluded: parent.flowClass === "excluded",
        });
      else walk(node, path.concat(index));
    });
  };
  walk(structure, []);
  return pieces;
}

// One entry per printed number, with its character range inside the piece.
function readNumbers(piece) {
  if (piece.runs.length)
    return piece.runs
      .filter((r) => !r.vertical && r.x1 - r.x0 <= MAX_WIDTH)
      .filter((r) => /^\d{1,5}$/.test(piece.text.slice(r.from, r.to)))
      .map((r) => ({ ...r, value: Number(piece.text.slice(r.from, r.to)), piece }));
  // A preformatted column ("000\n001\n002…") only has the rectangle of its block.
  if (piece.rects.length !== 1 || !/^\s*\d{1,5}(?:\s+\d{1,5})+\s*$/.test(piece.text)) return [];
  const [page, x0, y0, x1, y1] = piece.rects[0];
  if (x1 - x0 > MAX_WIDTH) return [];
  const found = Array.from(piece.text.matchAll(/\d+/g));
  const step = (y1 - y0) / found.length;
  return found.map((m, i) => ({
    page,
    x0,
    x1,
    y0: y1 - step * (i + 1),
    y1: y1 - step * i,
    from: m.index,
    to: m.index + m[0].length,
    value: Number(m[0]),
    piece,
  }));
}

function clusters(numbers, edge) {
  const out = [];
  for (const n of [...numbers].sort((a, b) => a[edge] - b[edge])) {
    const last = out.at(-1);
    if (last && n[edge] - last[0][edge] <= ALIGN) last.push(n);
    else out.push([n]);
  }
  return out;
}

const downwards = (numbers) => [...numbers].sort((a, b) => b.y1 - a.y1);

// The numbers of a column that count up. A stray superscript or a figure label
// at the same place is left out instead of spoiling the whole column.
function countingUp(sorted) {
  const steps = sorted.slice(1).map((n, i) => n.value - sorted[i].value);
  const often = (s) => steps.filter((d) => d === s).length;
  const step = [1, 2, 5, 10].reduce((a, b) => (often(b) > often(a) ? b : a));
  const best = [];
  sorted.forEach((n, i) => {
    best[i] = { score: 1, from: -1 };
    for (let j = 0; j < i; j++) {
      const d = n.value - sorted[j].value;
      if (d <= 0 || d % step || d > step * 60) continue;
      const score = best[j].score + (d === step ? 1 : 0.4);
      if (score > best[i].score) best[i] = { score, from: j };
    }
  });
  const members = [];
  let at = best.reduce((a, b, i) => (b.score > best[a].score ? i : a), 0);
  for (; at >= 0; at = best[at].from) members.unshift(sorted[at]);
  return { members, step };
}

function isSequence(group, { members, step }) {
  if (members.length < MIN_RUN || members.length < group.length * 0.7) return false;
  const steps = members.slice(1).map((n, i) => n.value - members[i].value);
  return steps.filter((d) => d === step).length >= steps.length * 0.8;
}

// The body never runs through a margin column. A stray stamp or a wide figure
// label may touch it, so a small share is accepted.
function inMargin(numbers, body, slack = 0) {
  const x0 = Math.min(...numbers.map((n) => n.x0));
  const x1 = Math.max(...numbers.map((n) => n.x1));
  const hits = body.filter((r) => r.x0 < x1 - slack && r.x1 > x0 + slack).length;
  return body.length > 0 && hits <= Math.max(1, body.length * 0.05);
}

// Numbered references also hang in the margin and count up, but their entries
// wrap. Then most neighbouring numbers have a line without a number between.
function skipsLines(sorted, body) {
  const left = Math.min(...body.map((r) => r.x0));
  const right = Math.max(...body.map((r) => r.x1));
  const near = (right - left) / 4;
  const onLeft = sorted[0].x0 < (left + right) / 2;
  const middle = (r) => (r.y0 + r.y1) / 2;
  const lines = body.filter((r) => (onLeft ? r.x0 < left + near : r.x1 > right - near)).map(middle);
  const pairs = sorted.slice(1).map((n, i) => [middle(sorted[i]), middle(n), n.value - sorted[i].value]);
  const single = pairs.filter(([, , step]) => step === 1);
  const skipped = single.filter(([a, b]) =>
    lines.some((y) => y < a - (a - b) * 0.3 && y > b + (a - b) * 0.3),
  );
  return skipped.length > single.length / 2;
}

// Every printed line of a page with the pieces of text that stand on it.
function readRows(pieces) {
  const pages = new Map();
  for (const piece of pieces)
    for (const run of piece.runs) {
      if (!pages.has(run.page)) pages.set(run.page, []);
      pages.get(run.page).push({ run, piece, text: piece.text.slice(run.from, run.to) });
    }
  const rows = [];
  for (const [page, items] of pages) {
    let row;
    for (const item of items.sort((a, b) => b.run.y0 + b.run.y1 - a.run.y0 - a.run.y1)) {
      const middle = (item.run.y0 + item.run.y1) / 2;
      if (!row || middle < row.y0 || middle > row.y1)
        rows.push((row = { page, y0: item.run.y0, y1: item.run.y1, items: [] }));
      row.items.push(item);
    }
  }
  for (const row of rows) row.items.sort((a, b) => a.run.x0 - b.run.x0);
  return rows;
}

// Headers, footers and watermarks: the same text at the same place on many
// pages. Zotero leaves most of them out by itself, but not when line numbers
// stand beside them. Returns the runs.
function findFurniture(pieces, heights) {
  const heightsOfRuns = pieces.flatMap((p) => p.runs.map((r) => r.y1 - r.y0)).sort((a, b) => a - b);
  const tall = heightsOfRuns[heightsOfRuns.length >> 1] * 2.5;
  const isTall = (run) => run.y1 - run.y0 > tall;
  const big = pieces.map((p) => ({ ...p, runs: p.runs.filter(isTall) }));
  const small = pieces.map((p) => ({ ...p, runs: p.runs.filter((r) => !isTall(r)) }));
  const top = Math.max(0, ...pieces.flatMap((p) => p.runs.map((r) => r.y1)));
  const candidates = [];
  // A watermark is drawn across the page, letter by letter.
  for (const { runs, text } of big)
    for (const run of runs) candidates.push({ ...run, runs: [run], sure: true, text: text.slice(run.from, run.to) });
  for (const { page, y0, y1, items } of readRows(small)) {
    const height = heights[page] || top;
    if (y0 < height * 0.85 && y1 > height * 0.18) continue;
    // A page number stays at its place and counts with the pages.
    for (const { run, text } of items)
      if (/^\d{1,4}$/.test(text))
        candidates.push({ page, x0: run.x0, y0, runs: [run], sure: true, offset: Number(text) - page, text: "" });
    const words = items.filter((i) => !/^\d+$/.test(i.text));
    if (!words.length) continue;
    candidates.push({
      page,
      x0: words[0].run.x0,
      y0,
      runs: words.map((i) => i.run),
      text: words.map((i) => i.text).join(""),
    });
  }
  const groups = new Map();
  for (const c of candidates) {
    const key = c.offset === undefined ? c.text.replace(/\s+/g, "").replace(/\d+/g, "#") : c.offset;
    if (!c.sure && !/[^#\s\d.,;:()/–-]/.test(key)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const pages = new Set(pieces.flatMap((p) => p.runs.map((r) => r.page))).size;
  const found = new Set();
  for (const group of groups.values())
    for (const c of group) {
      const same = group.filter((o) => Math.abs(o.x0 - c.x0) < 4 && Math.abs(o.y0 - c.y0) < 4);
      if (new Set(same.map((o) => o.page)).size < Math.max(3, pages * 0.15)) continue;
      for (const run of c.runs) found.add(run);
    }
  return found;
}

function findLineNumbers(pieces, furniture = new Set()) {
  const pages = new Map();
  const at = (page) => {
    if (!pages.has(page)) pages.set(page, { numbers: [], body: [], runs: [] });
    return pages.get(page);
  };
  for (const piece of pieces) {
    const numbers = readNumbers(piece);
    for (const n of numbers) at(n.page).numbers.push(n);
    if (piece.excluded) continue;
    const taken = new Set(numbers.map((n) => n.from));
    for (const run of piece.runs) {
      if (furniture.has(run)) continue;
      at(run.page).runs.push({ ...run, piece });
      if (taken.has(run.from)) continue;
      const mixed = /^[\d.]{3,}/.test(piece.text.slice(run.from, run.to));
      at(run.page).body.push({ ...run, mixed });
    }
  }

  // First find pages where a column is unmistakable.
  const columns = [];
  for (const [page, { numbers, body }] of pages)
    for (const edge of ["x1", "x0"])
      for (const group of clusters(numbers.filter((n) => !n.piece.weak), edge)) {
        const sequence = countingUp(downwards(group));
        const { members } = sequence;
        if (!isSequence(group, sequence) || !inMargin(members, body) || skipsLines(members, body)) continue;
        const x = members[0][edge];
        const range = [members[0].value, members.at(-1).value];
        const known = columns.find((c) => c.edge === edge && Math.abs(c.x - x) <= ALIGN * 2);
        if (known) known.pages.set(page, range);
        else columns.push({ edge, x, pages: new Map([[page, range]]) });
      }
  // In a longer document the same column has to return on another page. Then
  // short pages and numbers inside tables can be matched to it as well.
  const needed = Math.min(2, pages.size);
  const most = Math.max(...columns.map((c) => c.pages.size));
  const found = new Set();
  for (const { edge, x, pages: seen } of columns) {
    // Numbered references come on a few pages, line numbers on most of them.
    if (seen.size < needed || seen.size < most * 0.2) continue;
    const order = [...seen.keys()].sort((a, b) => a - b);
    for (const [page, { numbers, body, runs }] of pages) {
      const group = downwards(numbers.filter((n) => Math.abs(n[edge] - x) <= ALIGN * 2));
      if (!group.length) continue;
      const { members, step } = countingUp(group);
      const isLong = members.length >= MIN_RUN;
      if (members.length < group.length * 0.6) continue;
      // Text printed on top of the numbers starts with a mix of their digits.
      const left = members[0]?.x0;
      const rest = isLong ? body.filter((r) => !r.mixed || Math.abs(r.x0 - left) > 8) : body;
      if (rest.length && !inMargin(members, rest, isLong ? 3 : 0)) continue;
      if (!isLong) {
        const before = seen.get(order.filter((p) => p < page).at(-1))?.[1];
        const after = seen.get(order.find((p) => p > page))?.[0];
        const [first, last] = [members[0].value, members.at(-1).value];
        if (before < after && (first <= before || last >= after)) continue;
      }
      for (const n of [...members, ...missingNumbers(members, step, numbers, runs)]) found.add(n);
    }
  }
  return [...found];
}

// Numbers that a column skips although they are printed: beside an indented
// table, or on top of other text, where Zotero mixes the characters of both.
function missingNumbers(members, step, numbers, runs) {
  const out = [];
  const middle = (r) => (r.y0 + r.y1) / 2;
  members.slice(1).forEach((below, i) => {
    const above = members[i];
    const count = (below.value - above.value) / step - 1;
    if (count < 1 || count > 60) return;
    const values = Array.from({ length: count }, (_, k) => above.value + step * (k + 1));
    const between = numbers.filter((n) => middle(n) < middle(above) && middle(n) > middle(below));
    for (const group of count >= 4 ? clusters(between, "x1") : []) {
      const sorted = downwards(group);
      if (sorted.length === count && sorted.every((n, k) => n.value === values[k])) return out.push(...sorted);
    }
    for (const value of values) {
      const digits = String(value);
      const model = [above, below].find((n) => n.boxes?.length === digits.length && n.to - n.from === digits.length);
      if (!model) continue;
      const y = middle(above) + ((middle(below) - middle(above)) * (value - above.value)) / (below.value - above.value);
      for (const run of runs) {
        if (Math.abs(middle(run) - y) > (model.y1 - model.y0) * 0.6 || run.boxes.length <= digits.length) continue;
        const visible = [];
        for (let k = run.from; k < run.to; k++) if (/\S/.test(run.piece.text[k])) visible.push(k);
        const hits = model.boxes.map((box, k) =>
          run.boxes.findIndex((b, j) => run.piece.text[visible[j]] === digits[k] && Math.abs(b.x0 - box.x0) < 1),
        );
        if (hits.includes(-1)) continue;
        for (const j of hits) out.push({ ...model, value, piece: run.piece, from: visible[j], to: visible[j] + 1, inside: true });
        break;
      }
    }
  });
  return out;
}

// Words that are complete somewhere in the document. Fragments beside a line
// break are left out because they are what we want to judge.
function vocabulary(pieces) {
  const words = new Set();
  let broken = false;
  for (const { text, runs } of pieces) {
    const lines = runs.length ? runs : [{ from: 0, to: text.length }];
    for (const { from, to, soft } of lines) {
      const line = text.slice(from, to).toLowerCase();
      if (!/\p{L}/u.test(line)) continue;
      const found = line.match(/\p{L}+(?:-\p{L}+)*/gu);
      if (broken) found.shift();
      broken = soft || /\p{L}-$/u.test(line);
      if (broken) found.pop();
      for (const word of found) for (const w of [word, ...word.split("-")]) words.add(w);
    }
  }
  return words;
}

// "se-" + "quentially" is one word, "domain-" + "specific" keeps its hyphen.
function keepsHyphen(before, after, words) {
  const left = before.toLowerCase().match(/(\p{L}+(?:-\p{L}+)*)-$/u)?.[1];
  const right = after.toLowerCase().match(/^\p{L}+/u)?.[0];
  if (!left || !right) return true;
  const last = left.split("-").at(-1);
  if (words.has(last + right)) return false;
  if (left.includes("-") || words.has(`${left}-${right}`)) return true;
  return words.has(last) && words.has(right);
}

// Whether both halves make a word that the document also has in one piece.
function isKnown(before, after, words) {
  const left = before.toLowerCase().match(/(\p{L}+(?:-\p{L}+)*)-$/u)?.[1];
  const right = after.toLowerCase().match(/^\p{L}+/u)?.[0];
  return words.has(left?.split("-").at(-1) + right) || words.has(`${left}-${right}`);
}

// Character ranges of a block to hide: the numbers, one of the spaces around
// them, and a hyphen that only marked the end of the printed line.
function rangesToHide(text, items, words) {
  const out = items.filter((n) => n.inside).map(({ from, to }) => [from, to]);
  const merged = [];
  for (const { from, to } of items.filter((n) => !n.inside).sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && !text.slice(last.to, from).trim()) last.to = to;
    else merged.push({ from, to });
  }
  for (const { from, to } of merged) {
    let start = from;
    const end = to + text.slice(to).match(/^\s*/)[0].length;
    const before = text.slice(Math.max(0, start - 80), start).trimEnd();
    const after = text.slice(end, end + 80);
    if (/\p{L}-$/u.test(before) && /^\p{Ll}/u.test(after)) {
      while (/\s/.test(text[start - 1])) start--;
      if (!keepsHyphen(before, after, words)) start--;
    }
    out.push([start, end]);
  }
  return out;
}

// The printed lines of a block, without the line numbers. `gap` is the widest
// space inside a line, compared to the height of the line.
function readLines(runs) {
  const lines = [];
  for (const run of runs) {
    const middle = (run.y0 + run.y1) / 2;
    let line = lines.at(-1);
    if (!line || line.page !== run.page || middle < line.y0 || middle > line.y1) {
      line = { ...run, first: run, main: run, parts: [], pieces: [] };
      lines.push(line);
    }
    line.x0 = Math.min(line.x0, run.x0);
    line.x1 = Math.max(line.x1, run.x1);
    line.length = (line.length || 0) + run.to - run.from;
    if (run.to - run.from > line.main.to - line.main.from) line.main = run;
    line.parts.push(...(run.boxes.length ? run.boxes : [run]));
    line.pieces.push(run.piece);
  }
  for (const line of lines) {
    const parts = line.parts.sort((a, b) => a.x0 - b.x0);
    const gaps = parts.slice(1).map((b, i) => b.x0 - parts[i].x1);
    line.gap = Math.max(0, ...gaps) / (line.y1 - line.y0);
  }
  return lines;
}

// References that lost their borders to the line numbers. Either they are
// numbered, or each one starts at the left edge and its other lines are
// indented by one fixed amount.
function readEntries(lines) {
  const left = Math.min(...lines.map((line) => line.x0));
  const numbered = [];
  for (const line of lines) {
    const value = Number(line.first.start.match(/^\[?(\d{1,3})[\].]\s?\S/)?.[1]);
    if (!value || line.first.x0 - left > 12) continue;
    if (!numbered.length || value === numbered.at(-1).value + 1) numbered.push({ value, line });
  }
  if (numbered.length > 1) return numbered.map((n) => n.line);
  const columns = [];
  for (const line of lines) {
    const last = columns.at(-1)?.at(-1);
    if (last && last.page === line.page && line.y0 < last.y1) columns.at(-1).push(line);
    else columns.push([line]);
  }
  const starts = [];
  for (const column of columns) {
    const left = Math.min(...column.map((line) => line.x0));
    const indents = column.map((line) => line.x0 - left).filter((x) => x > ALIGN);
    const indent = Math.min(...indents);
    if (!(indent >= 5 && indent <= 30) || indents.some((x) => x - indent > ALIGN)) continue;
    // In a paragraph it is the first line that is indented, and most are not.
    const startsLeft = column[0].x0 - left <= ALIGN;
    if (indents.length < column.length / 2 + (startsLeft ? 0 : 1)) continue;
    starts.push(...column.filter((line) => line.x0 - left <= ALIGN));
  }
  return starts;
}

// A column of line numbers beside plain text can look like a table with two
// columns to Zotero, which then shows a page image. Text has a number for most
// lines and, unlike a table, few lines with a gap as wide as between columns.
// Long links stretch the words of a justified reference, so it may have more.
function isPlainText(lines, isNumbered, entries) {
  const wide = entries.length ? 2.5 : 1;
  return (
    lines.filter(isNumbered).length >= lines.length * 0.6 &&
    lines.filter((line) => line.gap > wide).length <= lines.length / 3
  );
}

// Left and right edge and line spacing of the text around a line.
function readColumn(line, lines) {
  const width = (l) => l.x1 - l.x0;
  const near = lines
    .filter((l) => Math.min(l.x1, line.x1) - Math.max(l.x0, line.x0) > Math.min(width(l), width(line)) / 2)
    .sort((a, b) => b.y0 - a.y0);
  const count = new Map();
  for (const l of near) count.set(Math.round(l.x0 / 3), (count.get(Math.round(l.x0 / 3)) || 0) + 1);
  const [bin] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
  const steps = near.slice(1).map((l, i) => near[i].y0 - l.y0).filter((d) => d > 4).sort((a, b) => a - b);
  return {
    left: Math.min(...near.map((l) => l.x0).filter((x) => Math.round(x / 3) === bin)),
    right: near.map((l) => l.x1).sort((a, b) => a - b)[Math.floor(near.length * 0.9)],
    pitch: steps[(steps.length - 1) >> 1] || 0,
  };
}

// A link that goes on in the next line, as in "https://doi." + "org/10.1000/1".
const cutsLink = (end, start) => /(?:https?:|doi\.|doi:)\S*$/i.test(end) && /^(?!https?:)[^\s,]*[/\d][^\s,]*/.test(start);

const heightOf = (line) => line.main.y1 - line.main.y0;
const sizeOf = (block) => Math.max(...block.lines.map(heightOf));

// Zotero often starts a new paragraph where a line number stands. The print
// shows whether there is one: a new paragraph is indented, set apart, or
// follows a line with room left for its first word.
// With `apart` there are figures or tables between the two blocks.
function continues(a, b, linesOfPage, apart) {
  const last = a.lines.at(-1);
  const first = b.lines[0];
  const start = b.visible.trimStart();
  const end = a.visible.trimEnd();
  if (/^(?:[•◦▪●○■‣*–—-]\s|\[\d+\]|\(?(?:\d{1,3}|[a-z]|[ivx]{2,4})[.)]\s)/i.test(start)) return false;
  const ratio = heightOf(last) / heightOf(first);
  if (ratio > 1.15 || ratio < 0.87 || (b.bold && !a.bold)) return false;
  const { left, right, pitch } = readColumn(last, linesOfPage(last.page));
  // Notes of a table are set smaller, and "where x is" belongs to a formula.
  if (apart && (Math.abs(sizeOf(a) / sizeOf(b) - 1) > 0.05 || /^(?:where|with|such that)\s/.test(start))) return false;
  if (apart && (last.length < 30 || !/[\p{L},;(–-]$/u.test(end))) return false;
  const word = (start.match(/^\S+/)[0].length + 0.5) * ((first.x1 - first.x0) / first.length);
  const split = /\p{L}-$/u.test(end) && /^\p{Ll}/u.test(start);
  const ended = /[.!?:][\d\s"'”’)\]–-]*$/.test(end);
  // In the middle of a sentence a ragged edge is no reason to stop.
  const running =
    cutsLink(end, start) || (!ended && /^\p{Ll}/u.test(start) && last.x1 > left + (right - left) * 0.75);
  // A page of short lines, such as a poem or addresses, has no full line.
  if (!split && !running && (last.length < 25 || last.x1 + word < right - 1)) return false;
  if (ended && /^\d{1,3}\s?\p{Lu}/u.test(start)) return false;
  // "Miller, A. B.," after the end of another reference.
  if (/(?:[^\p{Lu}]\.|\d)$/u.test(end) && /^\p{Lu}[\p{L}'’ -]+, (?:\p{Lu}\.[ -]?)+/u.test(start)) return false;
  const below = last.page === first.page && first.y1 < last.y1;
  const edge = below ? left : readColumn(first, linesOfPage(first.page)).left;
  const flush = Math.abs(first.x0 - edge) <= 3;
  if (!below || apart) return !ended && flush && first.page - last.page <= (apart ? 2 : 1);
  if (last.y0 - first.y0 > pitch * 1.3) return false;
  // The next reference of a list with a hanging indent.
  if (a.before + a.lines.length > 1 && last.x0 - first.x0 > 3) return false;
  if (ended && b.lines.length === 1 && first.x1 < (left + right) / 2) return false;
  return flush || (!ended && first.x0 - last.x0 > -3 && first.x0 - last.x0 < 40);
}

// How much of a page image to cut off at each side, as shares of its width.
// Zotero shows tables and formulas as images that reach to the line numbers.
// Such an image can include a neighbouring column, so the cut stays outside
// the text of the whole page.
function imageCrops(rects, numbers, bodies) {
  const regions = new Map();
  for (const [page, x0, , x1] of rects) {
    const r = regions.get(page) || { x0, x1 };
    regions.set(page, { x0: Math.min(r.x0, x0), x1: Math.max(r.x1, x1) });
  }
  return [...regions.keys()]
    .sort((a, b) => a - b)
    .map((page) => {
      const { x0, x1 } = regions.get(page);
      const body = bodies.get(page) || [];
      const middle = (Math.min(...body.map((r) => r.x0)) + Math.max(...body.map((r) => r.x1))) / 2;
      let [from, to] = [x0, x1];
      for (const n of numbers) {
        if (n.page !== page || !body.length) continue;
        // Leave room for table rules and brackets that stick out of the text.
        if (n.x1 < middle) {
          const text = Math.min(...body.map((r) => r.x0).filter((x) => x >= n.x1));
          from = Math.max(from, n.x1 + 1, text - 12);
        } else {
          const text = Math.max(...body.map((r) => r.x1).filter((x) => x <= n.x0));
          to = Math.min(to, n.x0 - 1, text + 12);
        }
      }
      return { left: (from - x0) / (x1 - x0), right: (x1 - to) / (x1 - x0) };
    });
}

const ALL = { lineNumbers: true, paragraphs: true, tableText: true, furniture: true, captions: true };

// What to change in each block. Offsets count characters inside a piece.
function plan(structure, options = ALL) {
  const result = options.lineNumbers ? planReviewCopy(structure, options) : emptyPlan();
  if (options.captions) result.captions = pairCaptions(structure, result.texts);
  else result.prose.clear();
  return result;
}

const emptyPlan = () => ({
  count: 0,
  hidden: new Map(),
  crops: new Map(),
  texts: new Set(),
  entries: new Map(),
  prose: new Set(),
  joins: [],
  captions: [],
});

// Zotero reads a page column by column. A figure at the top of one column can
// then end up far from its caption, although they are neighbours in print.
// Returns the captions to move: [caption, figure, whether it goes below].
function pairCaptions(structure, texts) {
  const blocks = Array.from(structure.content || [], (node, i) => {
    const boxes = new Map();
    for (const [page, x0, y0, x1, y1] of node.anchor?.pageRects || []) {
      const b = boxes.get(page) || [x0, y0, x1, y1];
      boxes.set(page, [Math.min(b[0], x0), Math.min(b[1], y0), Math.max(b[2], x1), Math.max(b[3], y1)]);
    }
    const text = Array.from(node.content || [], (n) => n.text ?? "x").join("");
    const isFloat = /^(image|table)$/.test(node.type) && !texts.has(String(i));
    // Figures, other captions and leftover numbers do not separate a pair.
    const separates = node.flowClass !== "excluded" && !isFloat && node.type !== "caption" && /[^\s\d]/.test(text);
    const label = node.type === "caption" && text.match(/^\s*(?:\d+\s+)?(fig|scheme|图|tab|表)/i)?.[1].toLowerCase();
    return { i, type: node.type, isFloat: isFloat && node.flowClass !== "excluded", separates, label, boxes };
  });
  const isApart = (a, b) => blocks.slice(Math.min(a, b) + 1, Math.max(a, b)).some((x) => x.separates);
  const options = [];
  for (const caption of blocks) {
    if (!caption.label) continue;
    const kind = /tab|表/.test(caption.label) ? "table" : "image";
    for (const [page, c] of caption.boxes)
      for (const figure of blocks) {
        const f = figure.isFloat && figure.boxes.get(page);
        if (!f) continue;
        const overlap = Math.min(f[2], c[2]) - Math.max(f[0], c[0]);
        if (overlap < Math.min(f[2] - f[0], c[2] - c[0]) * 0.5) continue;
        const below = f[1] - c[3]; // free space between figure and caption
        const gap = Math.max(below, c[1] - f[3]);
        if (gap < -8 || gap > 45) continue;
        const apart = isApart(caption.i, figure.i);
        options.push({ caption: caption.i, figure: figure.i, apart, other: figure.type !== kind, gap, below: below === gap });
      }
  }
  // Pairs that are together already come first and are left alone.
  options.sort((a, b) => a.apart - b.apart || a.other - b.other || a.gap - b.gap);
  const done = new Set();
  const moves = [];
  for (const o of options) {
    if (done.has("c" + o.caption) || done.has("f" + o.figure)) continue;
    done.add("c" + o.caption).add("f" + o.figure);
    if (o.apart) moves.push([String(o.caption), String(o.figure), o.below]);
  }
  return moves;
}

function planReviewCopy(structure, options) {
  const pieces = collectPieces(structure);
  const heights = Array.from(structure.catalog?.pages || [], (p) => p.viewRect?.[3] - p.viewRect?.[1]);
  const repeated = findFurniture(pieces, heights);
  const numbers = findLineNumbers(pieces, repeated);
  const result = emptyPlan();
  if (!numbers.length) return result;
  const { hidden, crops, texts, entries, prose, joins } = result;
  result.count = numbers.length;
  const furniture = options.furniture ? repeated : new Set();
  const words = vocabulary(pieces);
  const blocks = new Map();
  for (const piece of pieces) {
    if (!blocks.has(piece.block)) blocks.set(piece.block, { pieces: [], numbers: [], text: "" });
    const block = blocks.get(piece.block);
    piece.start = block.text.length;
    block.text += piece.text;
    block.pieces.push(piece);
  }
  for (const n of numbers) blocks.get(n.piece.block).numbers.push(n);
  const taken = new Set(
    numbers.filter((n) => !n.inside).map((n) => n.piece.block + ":" + n.piece.index + ":" + n.from),
  );
  const isText = (piece) => (run) =>
    !furniture.has(run) && !taken.has(piece.block + ":" + piece.index + ":" + run.from);
  const overprinted = new Set(
    numbers.filter((n) => n.inside).map((n) => n.piece.block + ":" + n.piece.index + ":" + n.from),
  );
  const startOf = (piece, run) =>
    Array.from(piece.text.slice(run.from, Math.min(run.to, run.from + 12)))
      .filter((_, i) => !overprinted.has(piece.block + ":" + piece.index + ":" + (run.from + i)))
      .join("");
  const bodies = new Map();
  for (const piece of pieces)
    for (const run of piece.excluded ? [] : piece.runs.filter(isText(piece))) {
      if (!bodies.has(run.page)) bodies.set(run.page, []);
      bodies.get(run.page).push(run);
    }
  const middles = new Map();
  for (const n of numbers) {
    if (!middles.has(n.page)) middles.set(n.page, []);
    middles.get(n.page).push((n.y0 + n.y1) / 2);
  }
  const isNumbered = (line) => {
    const middle = (line.first.y0 + line.first.y1) / 2;
    return (middles.get(line.page) || []).some((y) => Math.abs(y - middle) < (line.y1 - line.y0) * 0.6);
  };

  const hide = (path, block, from, to) => {
    for (const piece of block.pieces) {
      const a = Math.max(0, from - piece.start);
      const b = Math.min(piece.text.length, to - piece.start);
      if (a >= b) continue;
      const key = path + ":" + piece.index;
      if (!hidden.has(key)) hidden.set(key, []);
      hidden.get(key).push([a, b]);
      block.cuts.push([piece.start + a, piece.start + b]);
    }
  };
  for (const [path, block] of blocks) {
    const { type, rects, excluded } = block.pieces[0];
    if (excluded && !block.numbers.length) continue;
    block.type = type;
    block.cuts = [];
    block.lines = readLines(
      block.pieces.flatMap((piece) =>
        piece.runs.filter(isText(piece)).map((run) => ({ ...run, piece, start: startOf(piece, run) })),
      ),
    );
    const { lines } = block;
    const starts = readEntries(lines);
    if (options.tableText && type === "table" && isPlainText(lines, isNumbered, starts)) texts.add(path);
    const isImage = /^(table|image|math)$/.test(type) && !texts.has(path);
    const items = block.numbers.map((n) => ({ ...n, from: n.piece.start + n.from, to: n.piece.start + n.to }));
    if (!isImage)
      for (const piece of block.pieces)
        for (const run of piece.runs)
          if (furniture.has(run)) items.push({ from: piece.start + run.from, to: piece.start + run.to });
    for (const [from, to] of rangesToHide(block.text, items, words)) hide(path, block, from, to);
    if (isImage) {
      if (block.numbers.length) crops.set(path, imageCrops(rects, block.numbers, bodies));
      continue;
    }
    if (!block.numbers.length || !options.paragraphs) continue;
    for (const line of starts) {
      if (line === lines[0]) continue;
      const { piece, from } = line.first;
      const key = path + ":" + piece.index;
      if (!entries.has(key)) entries.set(key, []);
      entries.get(key).push(from);
    }
  }
  // Cells of a table that Zotero took apart have neighbours on their line.
  const cells = [...blocks].filter(([, b]) => b.type === "table" && b.lines.length);
  for (const [path, { numbers: own, lines }] of cells) {
    if (own.length || !texts.has(path)) continue;
    const beside = (line) =>
      cells.some(([other, b]) =>
        other !== path && b.lines.some((l) => l.page === line.page && l.y0 < line.y1 && l.y1 > line.y0),
      );
    if (lines.some((line) => line.gap > 1 || beside(line))) texts.delete(path);
  }

  // Put paragraphs together again. Hidden blocks between them do not matter.
  // Zotero may also take every numbered line for an item of a list.
  // Figures and tables are only passed over; anything else ends a paragraph.
  const flow = [];
  const walk = (node, path) => {
    if (node.flowClass === "excluded") return;
    if (node.type === "list") return Array.from(node.content || []).forEach((n, i) => walk(n, path + "." + i));
    const block = blocks.get(path);
    if (!block?.cuts) return flow.push(null);
    const { cuts, text, lines, type } = block;
    block.visible = Array.from({ length: text.length }, (_, k) => k)
      .filter((k) => !cuts.some(([a, b]) => k >= a && k < b))
      .map((k) => text[k])
      .join("");
    const isImage = /^(table|image|math)$/.test(type) && !texts.has(path);
    if (!block.visible.trim() && !isImage) return;
    if (/^(table|image)$/.test(type) && isImage) return flow.push({ isFloat: true });
    // A line of the text can be taken for a caption, too, and so can a
    // sentence that starts with "Table 2 shows".
    if (type === "caption" && block.visible.length > 40 && PROSE.test(block.visible)) prose.add(path);
    const isCaption = type === "caption" && !prose.has(path) && !/^\s*\p{Ll}/u.test(block.visible);
    if (isCaption) return flow.push({ isFloat: true, isCaption });
    const isText = /^(paragraph|listitem|caption)$/.test(type) || texts.has(path);
    if (!lines.length || !isText) return flow.push(null);
    block.path = path;
    block.isNote = node.flowClass === "auxiliary"; // such as a footnote
    block.before = 0; // lines of the same paragraph in the blocks before
    block.bold = lines.every((line) => line.pieces.every((p) => p.bold));
    flow.push(block);
  };
  Array.from(structure.content || []).forEach((node, i) => walk(node, String(i)));
  const pageLines = new Map();
  for (const block of flow)
    for (const line of block?.path ? block.lines : []) {
      if (!pageLines.has(line.page)) pageLines.set(line.page, []);
      pageLines.get(line.page).push(line);
    }
  flow.forEach((b, i) => {
    if (!b?.path || !options.paragraphs) return;
    // Notes below a table are set in a smaller size than the text.
    // Without a caption an image can be a formula.
    const isPassed = (x) => x?.isFloat || (x?.path && sizeOf(x) < sizeOf(b) * 0.95);
    let at = i - 1;
    let apart = false;
    for (; i - at <= 12 && isPassed(flow[at]); at--) apart ||= !!(flow[at].isCaption || flow[at].isNote);
    if (!apart) at = i - 1;
    const a = flow[at];
    if (!a?.path || a.isJoined) return;
    if (!middles.has(a.lines.at(-1).page) || !middles.has(b.lines[0].page)) return;
    if (!continues(a, b, (page) => pageLines.get(page), apart)) return;
    const end = a.visible.trimEnd();
    const split = /\p{L}-$/u.test(end) && /^\s*\p{Ll}/u.test(b.visible);
    const keeps = split && keepsHyphen(end, b.visible.trimStart(), words);
    if (split && apart && !isKnown(end, b.visible.trimStart(), words)) return;
    if (split && !keeps) {
      let k = a.text.length - 1;
      while (k > 0 && (a.text[k] !== "-" || a.cuts.some(([x, y]) => k >= x && k < y))) k--;
      hide(a.path, a, k, k + 1);
    }
    joins.push([a.path, b.path, split || cutsLink(end, b.visible.trimStart()), apart]);
    a.isJoined = true;
    b.before = a.before + a.lines.length;
  });
  return result;
}

// "Table 2 shows", "Figure 3a compares", but not "Table 2: Results".
const PROSE =
  /^\s*(?:Table|Figure|Fig\.|Tab\.|Algorithm|Listing)\s*[A-Z]?\.?\d+(?:\.\d+)*[a-z]?\s*(?:\([a-z]\))?\s+\p{Ll}{2,}/u;

const hiddenClass = "reader-line-number";
const partClass = "reader-line-number-part";
const cropClass = "reader-line-number-crop";
const textClass = "reader-line-number-text";
const entryClass = "reader-line-number-entry";
const joinClass = "reader-line-number-join";
const spaceClass = "reader-line-number-space";
const endClass = "reader-line-number-end";
const emptyClass = "reader-line-number-empty";
const proseClass = "reader-line-number-prose";
const cleanupCss = `.${hiddenClass}{display:none !important}
.${textClass}>.sdt-source-crop-pages{display:none}
.${textClass}>[hidden]{display:block}
.${entryClass}{display:block;height:.6em}
.${joinClass},.${joinClass}.${textClass}>[hidden]{display:inline}
.${joinClass},.${proseClass}{font-size:inherit !important;color:inherit !important;text-align:inherit !important}
.${proseClass}{margin-block:1em}
.${endClass}{display:block;margin-block:1em}
li+.${endClass}{margin-block:.6em}
.${emptyClass}{display:inline !important;margin:0 !important;padding:0 !important;border:0 !important;background:none !important}
.${emptyClass}>*{display:none !important}
.${cropClass}{clip-path:inset(0 var(--line-numbers-right) 0 var(--line-numbers-left));
transform:translateX(calc((var(--line-numbers-right) - var(--line-numbers-left)) / 2))}`;

function updateLayout(view, root, action) {
  const doc = root.ownerDocument;
  const anchor = Array.from(root.children).find((el) => {
    const rect = el.getBoundingClientRect();
    return rect.bottom > 0 && rect.height > 0 && !el.classList.contains(emptyClass);
  });
  const top = anchor?.getBoundingClientRect().top;
  const scrolled = doc.defaultView.scrollY > 0;
  action();
  if (scrolled && anchor?.isConnected)
    doc.defaultView.scrollBy(0, anchor.getBoundingClientRect().top - top);
  view._handleViewUpdate(true);
}

// Wrap part of a text span. Text is only split, never changed.
function wrapRange(span, from, to) {
  const doc = span.ownerDocument;
  const walker = doc.createTreeWalker(span, 4);
  const parts = [];
  let offset = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    parts.push({ node: n, start: offset, end: offset + n.length });
    offset += n.length;
  }
  for (const { node, start, end } of parts) {
    const a = Math.max(from, start) - start;
    const b = Math.min(to, end) - start;
    if (a >= b) continue;
    if (b < node.length) node.splitText(b);
    const target = a ? node.splitText(a) : node;
    const part = doc.createElement("span");
    part.className = partClass + " " + hiddenClass;
    target.before(part);
    part.append(target);
  }
}

// Start a new line at a character. The marker holds no text, so it does not
// change any offsets, and without the style of this plugin it takes no space.
function startEntry(span, at, canSplit) {
  const doc = span.ownerDocument;
  const marker = doc.createElement("span");
  marker.className = entryClass;
  if (!span.textContent.slice(0, at).trim()) return span.before(marker);
  if (!canSplit) return;
  const walker = doc.createTreeWalker(span, 4);
  let offset = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (at < offset + n.length) return (at > offset ? n.splitText(at - offset) : n).before(marker);
    offset += n.length;
  }
}

// Zotero keeps the text of a page image in the page, but hidden.
function showText(figure, on) {
  figure.classList.toggle(textClass, on);
  if (on) {
    figure.removeAttribute("role");
    figure.removeAttribute("aria-label");
  } else {
    figure.setAttribute("role", "img");
    figure.setAttribute("aria-label", figure.querySelector(":scope>[hidden]").textContent.trim());
  }
}

// Let paragraphs run on in one line box. A part behind a figure moves up to its
// beginning, as in the paragraphs that Zotero merges by itself. Returns what
// was moved, with a marker at the old place.
function join(root, joins) {
  const doc = root.ownerDocument;
  const at = new Map(Array.from(root.querySelectorAll("[data-ref-path]"), (el) => [el.dataset.refPath, el]));
  // Zotero may already have merged a paragraph into the one before it.
  const block = (path) => {
    const el = at.get(path);
    return el?.localName === "span" ? el.parentElement.closest("[data-ref-path]") : el;
  };
  const mark = (el, className, text) => {
    if (el.nextElementSibling?.classList.contains(className)) return;
    const span = doc.createElement("span");
    span.className = className;
    span.textContent = text;
    el.after(span);
  };
  const last = new Set();
  const moved = new Map();
  for (const [from, to, tight, apart] of joins) {
    const [a, b] = [block(from), block(to)];
    if (!a || !b || a === b) continue;
    const previous = a.previousElementSibling;
    if (previous && !last.has(a) && !last.has(previous)) mark(previous, endClass, "");
    if (!tight) mark(a, spaceClass, " ");
    // What followed a part that has moved has to follow it again.
    if (apart || moved.has(a)) {
      const holder = doc.createElement("span");
      b.replaceWith(holder);
      (tight ? a : a.nextElementSibling).after(b);
      moved.set(b, holder);
    }
    for (const el of [a, b])
      for (let e = el; e !== root; e = e.parentElement) e.classList.add(joinClass);
    last.delete(a);
    last.add(b);
  }
  for (const el of last) mark(el, endClass, "");
  return moved;
}

// Everything stays in the page. Zotero counts characters inside each piece of
// text, and hiding keeps those counts, so saved annotations still line up.
function hide(view, root, { hidden, crops, texts, entries, prose, joins, captions }) {
  const doc = root.ownerDocument;
  // Find and the last selection keep references to text nodes. Splitting one
  // is only safe before either exists.
  const canSplit = !Object.hasOwn(view, "_searchContext") && !doc.getSelection()?.rangeCount;
  const touched = new Set();
  for (const span of root.querySelectorAll("[data-text-index]")) {
    const block = span.closest("[data-ref-path]");
    const ranges = block && hidden.get(block.dataset.refPath + ":" + span.dataset.textIndex);
    if (!ranges) continue;
    touched.add(block);
    const text = span.textContent;
    const visible = Array.from(text, (c, i) => (ranges.some(([a, b]) => i >= a && i < b) ? "" : c));
    const parts = span.querySelectorAll("." + partClass);
    if (!visible.join("")) span.classList.add(hiddenClass);
    else if (parts.length) for (const part of parts) part.classList.add(hiddenClass);
    else if (canSplit) for (const [from, to] of ranges) wrapRange(span, from, to);
  }
  if (!root.querySelector("." + entryClass))
    for (const [key, starts] of entries) {
      const [path, index] = key.split(":");
      const span = Array.from(
        root.querySelectorAll(`[data-ref-path="${path}"] [data-text-index="${index}"]`),
      ).find((s) => s.closest("[data-ref-path]").dataset.refPath === path);
      if (span) for (const at of starts) startEntry(span, at, canSplit);
    }
  for (const path of texts) {
    const figure = root.querySelector(`.sdt-source-crop[data-ref-path="${path}"]`);
    if (figure) touched.add(figure);
  }
  for (const block of touched) {
    if (texts.has(block.dataset.refPath)) showText(block, true);
    else if (block.classList.contains("sdt-source-crop")) {
      const pages = block.querySelectorAll(".sdt-source-crop-page");
      const shares = crops.get(block.dataset.refPath) || [];
      if (pages.length !== shares.length) continue;
      shares.forEach(({ left, right }, i) => {
        if (!(left > 0 || right > 0) || left + right > 0.8) return;
        pages[i].classList.add(cropClass);
        pages[i].style.setProperty("--line-numbers-left", left * 100 + "%");
        pages[i].style.setProperty("--line-numbers-right", right * 100 + "%");
      });
      continue;
    }
    // Drop blocks that held nothing but line numbers, with their margins. They
    // keep a position, which Zotero needs to know how far you have read.
    const spans = Array.from(block.querySelectorAll("[data-text-index]"));
    if (spans.every((s) => s.classList.contains(hiddenClass) || !/\S/.test(s.textContent)))
      block.classList.add(emptyClass);
  }
  for (const path of prose) root.querySelector(`[data-ref-path="${path}"]`)?.classList.add(proseClass);
  const moved = join(root, joins);
  const top = (path) => root.querySelector(`:scope>[data-ref-path="${path}"]`);
  for (const [path, target, below] of captions) {
    const [caption, figure] = [top(path), top(target)];
    if (!caption || !figure || moved.has(caption)) continue;
    const holder = doc.createElement("span");
    caption.replaceWith(holder);
    figure[below ? "after" : "before"](caption);
    moved.set(caption, holder);
  }
  return moved;
}

// Change the page and return a function that restores it.
function applyCleanup(view, options) {
  const root = view._iframeDocument.querySelector("#sdt-content");
  const targets = plan(view._structure, options);
  if (!targets.count && !targets.captions.length) return null;
  const style = root.ownerDocument.createElement("style");
  style.textContent = cleanupCss;
  let moved;
  updateLayout(view, root, () => {
    root.ownerDocument.head.appendChild(style);
    moved = hide(view, root, targets);
  });
  return () => {
    if (!root.isConnected || view._destroyed) return;
    updateLayout(view, root, () => {
      style.remove();
      for (const [el, holder] of [...moved].reverse()) holder.replaceWith(el);
      for (const el of root.querySelectorAll("." + hiddenClass)) el.classList.remove(hiddenClass);
      for (const name of [joinClass, emptyClass, proseClass])
        for (const el of root.querySelectorAll("." + name)) el.classList.remove(name);
      for (const figure of root.querySelectorAll("." + textClass)) showText(figure, false);
      for (const page of root.querySelectorAll("." + cropClass)) {
        page.classList.remove(cropClass);
        page.style.removeProperty("--line-numbers-left");
        page.style.removeProperty("--line-numbers-right");
      }
    });
  };
}
