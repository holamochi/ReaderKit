"use strict";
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

const id = "reader-word-spacing@local";
const gapClass = "reader-word-space";
const readers = new Map();
const views = new Map();
let active = false;
const unwrap = (x) => x?.wrappedJSObject || x;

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
  const walker = doc.createTreeWalker(block, 4);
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

function updateLayout(view, root, action) {
  const doc = root.ownerDocument;
  const anchor = Array.from(root.children).find((el) => el.getBoundingClientRect().bottom > 0);
  const top = anchor?.getBoundingClientRect().top;
  action();
  if (anchor?.isConnected) doc.defaultView.scrollBy(0, anchor.getBoundingClientRect().top - top);
  view._handleViewUpdate(true);
}
async function handleView(reader, view, base) {
  if (!active || !view || views.has(view)) return;
  const state = { reader };
  views.set(view, state);
  const live = () => active && views.get(view) === state && !view._destroyed;
  try {
    await view.initializedPromise;
    if (!live()) return;
    const doc = view._iframeDocument,
      root = doc.querySelector("#sdt-content");
    const pdf = unwrap(base?._iframeWindow)?.PDFViewerApplication?.pdfDocument;
    if (!root || !pdf || !root.classList.contains("sdt-pdf")) return;
    state.root = root;
    state.hide = () => views.delete(view);
    doc.defaultView.addEventListener("pagehide", state.hide, { once: true });
    const style = (state.style = doc.createElement("style"));
    style.textContent = "." + gapClass + '::before {content:" ";white-space:normal;}';
    doc.head.appendChild(style);
    const groups = new Map();
    for (const el of root.querySelectorAll(
      "p[data-ref-path],h1[data-ref-path],h2[data-ref-path],h3[data-ref-path],h4[data-ref-path],h5[data-ref-path],h6[data-ref-path],li[data-ref-path],figcaption[data-ref-path]",
    )) {
      if (
        el.closest("table,pre,.sdt-reference,.sdt-math,.bilingual-reader-translation") ||
        el.querySelector("p,li,pre,table,." + gapClass)
      )
        continue;
      const page = pageOf(view, el);
      if (!Number.isInteger(page) || page < 0 || page >= pdf.numPages) continue;
      if (!groups.has(page)) groups.set(page, []);
      groups.get(page).push(el);
    }
    const long = pdf.numPages > 60;
    const stopScrolling = () => {
      if (state.scroll) doc.defaultView.removeEventListener("scroll", state.scroll);
      state.scroll = null;
    };
    let busy = false;
    let queued = false;
    const processPages = async () => {
      if (!live()) return;
      // The first Find builds a permanent index for this open reading view.
      if (!groups.size || Object.hasOwn(view, "_searchContext")) {
        stopScrolling();
        return;
      }
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      try {
        const first = view.getVisibleBlockIndex?.();
        const current =
          view._structure.content[first]?.anchor?.pageRects?.[0]?.[0] ??
          (base._iframeWindow.PDFViewerApplication.page || 1) - 1;
        const ordered = Array.from(groups.keys())
          .filter((i) => !long || Math.abs(i - current) <= 3)
          .sort((a, b) => Math.abs(current - a) - Math.abs(current - b));
        for (let i = 0; i < ordered.length && live(); i += 4) {
          const fixes = [];
          for (const index of ordered.slice(i, i + 4)) {
            if (!live()) return;
            const elements = groups.get(index);
            groups.delete(index);
            let ref;
            try {
              const page = unwrap(await pdf.getPage(index + 1));
              if (!live()) return;
              const content = unwrap(await page.getTextContent());
              if (!live()) return;
              ref = pdfSpaces(content.items);
            } catch (e) {
              if (live()) Zotero.logError(e);
              continue;
            }
            if (!ref.out.size) continue;
            for (const el of elements) {
              const src = el.textContent;
              if (src.length > 20000) continue;
              const gaps = missingSpaces(src, ref);
              if (gaps.length) fixes.push({ el, src, gaps });
            }
          }
          if (Object.hasOwn(view, "_searchContext")) {
            stopScrolling();
            return;
          }
          if (fixes.length && live())
            updateLayout(view, root, () => {
              const sel = doc.getSelection();
              for (const { el, src, gaps } of fixes) {
                if (el.isConnected && el.textContent === src && canSplit(view, el, sel))
                  insertGaps(el, gaps);
              }
            });
          if (i + 4 < ordered.length) await Zotero.Promise.delay(30);
        }
      } catch (e) {
        if (live()) Zotero.logError(e);
      } finally {
        busy = false;
        if (live() && !groups.size) stopScrolling();
        if (queued && live()) {
          queued = false;
          state.scroll?.();
        }
      }
    };
    if (long) {
      state.scroll = () => {
        if (state.queued || !live()) return;
        state.queued = true;
        Zotero.Promise.delay(180).then(() => {
          state.queued = false;
          if (live()) processPages();
        });
      };
      doc.defaultView.addEventListener("scroll", state.scroll);
    }
    await processPages();
  } catch (e) {
    if (live()) Zotero.logError(e);
  }
}
function release(view, state) {
  views.delete(view);
  try {
    const { root, style, hide } = state;
    if (!root?.isConnected || view._destroyed) return;
    root.ownerDocument.defaultView.removeEventListener("pagehide", hide);
    if (state.scroll) root.ownerDocument.defaultView.removeEventListener("scroll", state.scroll);
    updateLayout(view, root, () => {
      for (const marker of root.querySelectorAll("." + gapClass)) {
        marker.remove();
      }
      // Leave split text nodes in place so Find and saved selections keep valid references.
      style.remove();
    });
  } catch (e) {
    Zotero.logError(e);
  }
}
function scan(reader) {
  if (!active || reader._isUninitialized) return;
  try {
    const r = reader._internalReader;
    if (!r) return;
    for (const [view, st] of views) if (st.reader === reader && view._destroyed) views.delete(view);
    handleView(reader, r._primarySDTView, r._primaryView);
    handleView(reader, r._secondarySDTView, r._secondaryView);
  } catch (e) {
    Zotero.logError(e);
  }
}
async function track(reader) {
  if (!active || reader.type !== "pdf" || readers.has(reader)) return;
  const state = {};
  readers.set(reader, state);
  try {
    await reader._initPromise;
    if (!active || reader._isUninitialized || readers.get(reader) !== state) return;
    const doc = reader._iframeWindow.document;
    const changed = () => scan(reader);
    const host = reader._iframeWindow || Zotero.getMainWindow();
    const watch = new host.MutationObserver(changed);
    state.cleanup = () => {
      watch.disconnect();
      doc.defaultView.removeEventListener("pagehide", state.cleanup);
      readers.delete(reader);
      for (const [v, s] of views) if (s.reader === reader) release(v, s);
    };
    doc.defaultView.addEventListener("pagehide", state.cleanup, { once: true });
    for (const pane of doc.querySelectorAll("#primary-view,#secondary-view"))
      watch.observe(pane, { childList: true });
    changed();
  } catch (e) {
    readers.delete(reader);
    if (active) Zotero.logError(e);
  }
}
function onToolbar({ reader }) {
  track(reader);
}
async function startup() {
  active = true;
  Zotero.Reader.registerEventListener("renderToolbar", onToolbar, id);
  await Zotero.uiReadyPromise;
  if (active) for (const r of Zotero.Reader._readers) track(r);
}
function shutdown() {
  active = false;
  Zotero.Reader.unregisterEventListener("renderToolbar", onToolbar);
  for (const r of readers.values()) r.cleanup?.();
  readers.clear();
  for (const [v, s] of views) release(v, s);
}
function install() {}
function uninstall() {}
