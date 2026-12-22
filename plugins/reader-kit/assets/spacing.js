"use strict";
// Spaces that Reading Mode lost between words. The text layer of the PDF still
// has them. The spacing code comes from Reader Word Spacing 1.0.1.

// PDF.js represents gaps around font switches as separate space items.
// Accept only horizontal same-line evidence and unique local text matches.
function pdfSpaces(items) {
  const out = new Set();
  let text = "";
  for (let i = 0; i < items.length; i++) {
    const item = items[i],
      left = items[i - 1],
      right = items[i + 1];
    if (
      item.str === " " &&
      left?.str &&
      right?.str &&
      !item.hasEOL &&
      !left.hasEOL &&
      left.dir === "ltr" &&
      right.dir === "ltr" &&
      !left.transform[1] &&
      !right.transform[1] &&
      Math.abs(left.transform[5] - right.transform[5]) < 0.8 &&
      item.width > Math.max(left.height, right.height) * 0.12 &&
      item.width <= 1.35 * Math.max(left.height, right.height) &&
      /[A-Za-z0-9.,:;!?%)\]]$/u.test(left.str) &&
      /^[A-Za-z0-9(]/u.test(right.str)
    )
      out.add(text.length);
    if (typeof item.str === "string")
      text += item.str
        .normalize("NFKC")
        .replace(/\s/gu, "")
        .replace(item.hasEOL ? /[-\u2010\u00ad]$/u : /\u00ad$/u, "");
  }
  return { text, out };
}
function missingSpaces(s, ref) {
  const indices = [];
  let compact = "";
  for (let j = 0; j < s.length; ) {
    const c = String.fromCodePoint(s.codePointAt(j));
    if (!/\s/u.test(c)) {
      indices[compact.length] = j;
      compact += c.normalize("NFKC");
    }
    j += c.length;
  }
  if (compact.length < 12) return [];
  const hits = [];
  for (let k = 1; k < compact.length; k++) {
    const at = indices[k];
    if (!at || !/[A-Za-z0-9.,:;!?%)\]]/u.test(s[at - 1]) || !/[A-Za-z0-9(]/u.test(s[at])) continue;
    // Try a longer context for repeated phrases, but never choose between
    // two indistinguishable positions or across different PDF pages.
    for (const radius of [12, 28, 56]) {
      const begin = Math.max(0, k - radius);
      const chunk = compact.slice(begin, k + radius);
      const m = ref.text.indexOf(chunk);
      if (m < 0) break;
      if (ref.text.indexOf(chunk, m + 1) !== -1) continue;
      if (ref.out.has(m + k - begin)) hits.push(at);
      break;
    }
  }
  return hits;
}

const gapClass = "reader-word-space";
const TRANSLATION = "reader-kit-translation";
const unwrap = (x) => x?.wrappedJSObject || x;

// Text of the PDF pages of one view. Several features read the same pages.
const documents = new WeakMap();
function pageText(base) {
  const pdf = unwrap(base?._iframeWindow)?.PDFViewerApplication?.pdfDocument;
  if (!pdf) return null;
  if (!documents.has(pdf)) {
    const pages = new Map();
    const read = async (index) => {
      const page = unwrap(await pdf.getPage(index + 1));
      return pdfSpaces(unwrap(await page.getTextContent()).items);
    };
    documents.set(pdf, {
      count: pdf.numPages,
      get(index) {
        if (!(index >= 0 && index < pdf.numPages)) return Promise.resolve(null);
        if (!pages.has(index))
          pages.set(index, read(index).catch((e) => (Zotero.logError(e), null)));
        return pages.get(index);
      },
    });
  }
  return documents.get(pdf);
}

// Zotero keeps text nodes and UTF-16 offsets for Find and the most recent
// caret. Splitting one of those nodes would make the saved offsets stale.
function canSplit(view, block, selection) {
  if (Object.hasOwn(view, "_searchContext")) return false;
  const saved = view._lastSelectionRange;
  if (saved && (block.contains(saved.startContainer) || block.contains(saved.endContainer)))
    return false;
  if (!selection?.rangeCount) return true;
  return selection.isCollapsed
    ? !block.contains(selection.anchorNode)
    : !selection.containsNode(block, true);
}

function insertGaps(block, gaps) {
  const doc = block.ownerDocument;
  // Empty spans provide line-break opportunities without moving any UTF-16
  // offsets or changing textContent (used as the bilingual cache key).
  const walker = doc.createTreeWalker(block, 4, (n) =>
    n.parentElement.closest("." + TRANSLATION) ? 2 : 1,
  );
  const parts = [];
  let offset = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    parts.push({ node: n, start: offset });
    offset += n.length;
  }
  for (const at of gaps.reverse()) {
    const part = parts.findLast((p) => p.start <= at);
    if (!part || part.node.parentElement.closest("code, sup, sub, math, a")) continue;
    const target = part.node;
    const next = part.start === at ? target : target.splitText(at - part.start);
    const gap = doc.createElement("span");
    gap.className = gapClass;
    gap.setAttribute("aria-hidden", "true");
    next.before(gap);
  }
}

function pageOf(view, el) {
  const n = view._structure.content[Number(el.dataset.refPath.split(".")[0])];
  const rects = n?.anchor?.pageRects;
  if (rects?.length && rects.every((r) => r[0] === rects[0][0])) return rects[0][0];
}

// The text of a block without a translation that was put into it.
const ownText = (el) =>
  Array.from(el.childNodes, (n) => (n.classList?.contains(TRANSLATION) ? "" : n.textContent)).join("");

const BLOCKS = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "figcaption"];

// Change the page and return a function that restores it. Pages are read and
// repaired one after another, the one on screen first.
function applySpacing(view, base, updateLayout) {
  const doc = view._iframeDocument;
  const root = doc.querySelector("#sdt-content");
  const text = pageText(base);
  if (!text) return null;
  let live = true;
  const isLive = () => live && !view._destroyed && root.isConnected;
  const style = doc.createElement("style");
  style.textContent = "." + gapClass + '::before {content:" ";white-space:normal;}';
  doc.head.appendChild(style);
  const groups = new Map();
  for (const el of root.querySelectorAll(BLOCKS.map((b) => b + "[data-ref-path]").join())) {
    if (el.closest("table,pre,.sdt-reference,.sdt-math") || el.querySelector("p,li,pre,table,." + gapClass)) continue;
    const page = pageOf(view, el);
    if (!Number.isInteger(page) || page < 0 || page >= text.count) continue;
    if (!groups.has(page)) groups.set(page, []);
    groups.get(page).push(el);
  }
  const long = text.count > 60;
  let busy = false;
  let queued = false;
  const processPages = async () => {
    // The first Find builds a permanent index for this open reading view.
    if (!isLive() || !groups.size || Object.hasOwn(view, "_searchContext")) return;
    if (busy) return void (queued = true);
    busy = true;
    try {
      const first = view.getVisibleBlockIndex?.();
      const current =
        view._structure.content[first]?.anchor?.pageRects?.[0]?.[0] ??
        (base._iframeWindow.PDFViewerApplication.page || 1) - 1;
      const ordered = Array.from(groups.keys())
        .filter((i) => !long || Math.abs(i - current) <= 3)
        .sort((a, b) => Math.abs(current - a) - Math.abs(current - b));
      for (let i = 0; i < ordered.length && isLive(); i += 4) {
        const fixes = [];
        for (const index of ordered.slice(i, i + 4)) {
          const elements = groups.get(index);
          groups.delete(index);
          const ref = await text.get(index);
          if (!isLive()) return;
          if (!ref?.out.size) continue;
          for (const el of elements) {
            const src = ownText(el);
            if (src.length > 20000) continue;
            const gaps = missingSpaces(src, ref);
            if (gaps.length) fixes.push({ el, src, gaps });
          }
        }
        if (Object.hasOwn(view, "_searchContext")) return;
        if (fixes.length)
          updateLayout(view, root, () => {
            const selection = doc.getSelection();
            for (const { el, src, gaps } of fixes)
              if (el.isConnected && ownText(el) === src && canSplit(view, el, selection)) insertGaps(el, gaps);
          });
        if (i + 4 < ordered.length) await Zotero.Promise.delay(30);
      }
    } catch (e) {
      if (isLive()) Zotero.logError(e);
    } finally {
      busy = false;
      if (queued) {
        queued = false;
        processPages();
      }
    }
  };
  let waiting = false;
  const onScroll = async () => {
    if (waiting) return;
    waiting = true;
    await Zotero.Promise.delay(180);
    waiting = false;
    processPages();
  };
  if (long) doc.defaultView.addEventListener("scroll", onScroll);
  processPages();
  return () => {
    live = false;
    if (view._destroyed || !root.isConnected) return;
    doc.defaultView.removeEventListener("scroll", onScroll);
    updateLayout(view, root, () => {
      // Leave split text nodes in place so Find and saved selections keep valid references.
      for (const gap of root.querySelectorAll("." + gapClass)) gap.remove();
      style.remove();
    });
  };
}
