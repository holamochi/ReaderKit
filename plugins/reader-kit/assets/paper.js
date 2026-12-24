"use strict";
// The text of a whole paper with its page numbers, for questions about it.

// One line per row, for tables that Zotero has read as cells.
function tableText(node) {
  const words = (n) => (typeof n.text === "string" ? n.text : Array.from(n.content || [], words).join(" "));
  const tidy = (s) => s.replace(/\s+/g, " ").trim();
  const rows = Array.from(node.content || []);
  if (rows.every((r) => typeof r.text === "string")) return tidy(rows.map((r) => r.text).join(""));
  return rows.map((row) => Array.from(row.content || [row], (cell) => tidy(words(cell))).join(" | ")).join("\n");
}

// [{ page, text, reference }] in reading order. `page` counts from 0.
function readParagraphs(structure, segments, { buildSegments, segmentText }, targets, gapsOf) {
  const out = segments.map((s) => ({ order: s.id.split(".").map(Number), page: s.pages[0] ?? 0, text: segmentText(s, gapsOf, true), reference: s.reference, heading: structure.content[s.id.split(".")[0]]?.type === "heading" }));
  Array.from(structure.content || []).forEach((node, i) => {
    if (node.type !== "table" || node.flowClass === "excluded" || targets.texts.has(String(i))) return;
    const text = tableText(node);
    if (text) out.push({ order: [i], page: node.anchor?.pageRects?.[0]?.[0] ?? 0, text: "[Table]\n" + text, reference: false });
  });
  const before = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) - (b[i] ?? -1);
    return 0;
  };
  return out.filter((p) => p.text).sort((a, b) => before(a.order, b.order));
}

// Chooses what fits into `limit` characters: the first pages, the pages around
// the current one, then the rest in order, references last.
// Returns { text, pages: [included page numbers], total, partial }.
function choosePages(paragraphs, limit, current = 0) {
  const pages = new Map();
  for (const p of paragraphs) {
    const key = p.reference ? "r" + p.page : p.page;
    if (!pages.has(key)) pages.set(key, { page: p.page, reference: p.reference, text: "" });
    pages.get(key).text += p.text + "\n\n";
  }
  const all = [...pages.values()];
  const rank = (p) => (p.reference ? 1e6 + p.page : p.page < 2 ? p.page : Math.abs(p.page - current) <= 2 ? 10 + Math.abs(p.page - current) : 100 + p.page);
  const chosen = new Set();
  let size = 0;
  for (const p of [...all].sort((a, b) => rank(a) - rank(b))) {
    if (chosen.size && size + p.text.length > limit) {
      if (p.reference) continue;
      break;
    }
    chosen.add(p);
    size += p.text.length;
  }
  const body = all.filter((p) => !p.reference);
  const included = body.filter((p) => chosen.has(p));
  const text = all
    .filter((p) => chosen.has(p))
    .map((p) => `[p. ${p.page + 1}]${p.reference ? " References" : ""}\n${p.text.trim()}`)
    .join("\n\n");
  return { text, pages: included.map((p) => p.page + 1), total: body.length, partial: included.length < body.length };
}

// "1–4, 7" for [1, 2, 3, 4, 7]
function pageList(pages) {
  const runs = [];
  for (const p of [...pages].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && p <= last[1] + 1) last[1] = p;
    else runs.push([p, p]);
  }
  return runs.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(", ");
}

function createPapers({ plan, segments, pageText, missingSpaces }) {
  const cache = new Map(); // item id -> { paragraphs, isReviewCopy, spaced }

  // Finds the spaces that the structure has lost, with the text layer of the open PDF.
  async function findGaps(structure, base) {
    const pages = new Set(Array.from(structure.content || [], (n) => n.anchor?.pageRects?.map((r) => r[0]) || []).flat());
    const text = base && pages.size <= 80 && pageText(base);
    if (!text) return undefined;
    const refs = new Map(await Promise.all([...pages].map(async (i) => [i, await text.get(i).catch(() => null)])));
    return (block) => block.pages.flatMap((i) => (refs.get(i)?.out.size ? missingSpaces(block.raw, refs.get(i)) : []));
  }

  async function structureOf(item, view) {
    if (view?._structure) return view._structure;
    const reader = await Zotero.SDT.getReader(item.id);
    return reader ? reader.materialize() : null;
  }

  // `view` is the paper in Reading Mode and `base` in the PDF view, if it is open.
  async function load(item, view, base) {
    const known = cache.get(item.id);
    if (known && (known.spaced || !base)) return known;
    const structure = item.isPDFAttachment() ? await structureOf(item, view).catch((e) => (Zotero.logError(e), null)) : null;
    let paper;
    if (structure) {
      const targets = plan(structure);
      const gapsOf = await findGaps(structure, base).catch((e) => (Zotero.logError(e), undefined));
      paper = { paragraphs: readParagraphs(structure, segments.buildSegments(structure, targets), segments, targets, gapsOf), isReviewCopy: targets.count > 0, spaced: !!gapsOf };
    } else {
      // Books and web pages, or a PDF without structure: the text Zotero has indexed.
      const text = item.isAttachment() ? await item.attachmentText : "";
      paper = { paragraphs: text ? [{ page: 0, text, reference: false }] : [], isReviewCopy: false, spaced: true };
    }
    cache.set(item.id, paper);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return paper;
  }

  return {
    load,
    // The page number of the first paragraph that contains the words, or null.
    async findPage(item, view, words) {
      const plain = (s) => s.replace(/<\/?su[bp]>/g, "").replace(/[\s\u00AD-]+/g, "").toLowerCase();
      const wanted = plain(words).slice(0, 60);
      const { paragraphs } = await load(item, view);
      return paragraphs.find((p) => plain(p.text).includes(wanted))?.page ?? null;
    },
  };
}
