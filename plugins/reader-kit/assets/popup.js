"use strict";
// Small panels below the buttons that Reader Kit adds to the toolbar of the
// reader. Only one is open at a time.
var popupCss = `.reader-kit-bar{display:flex;align-items:center}
.reader-kit-bar .more{width:14px}
.reader-kit-bar .active{color:var(--accent-blue,#4072e5)}
.reader-kit-bar .news{position:relative}
.reader-kit-bar .news::after{position:absolute;top:3px;right:2px;width:7px;height:7px;border-radius:50%;background:var(--accent-red,#db2c3a);content:""}
.reader-kit-bar .count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--fill-secondary)}
.reader-kit-pop{position:fixed;z-index:1000;min-width:180px;max-width:320px;padding:5px;border-radius:7px;background:var(--color-toolbar,Canvas);color:var(--fill-primary);box-shadow:0 0 0 .5px rgba(0,0,0,.25),0 5px 18px rgba(0,0,0,.28);font-size:13px;line-height:1.45}
.reader-kit-pop p{margin:6px 8px 8px}
.reader-kit-pop hr{margin:5px 8px;border:0;border-top:1px solid color-mix(in srgb,currentColor 16%,transparent)}
.reader-kit-pop button{display:block;width:100%;padding:5px 9px;border:0;border-radius:5px;background:none;color:inherit;font:inherit;text-align:start}
.reader-kit-pop button:hover,.reader-kit-pop button:focus-visible{background:var(--accent-blue,#4072e5);color:#fff}
.reader-kit-pop.terms{width:300px}
.reader-kit-pop.terms .scope{display:flex;gap:6px;margin:0 8px 8px}
.reader-kit-pop.terms textarea{box-sizing:border-box;width:calc(100% - 16px);margin:0 8px 8px;resize:vertical;font:12px ui-monospace,Menlo,monospace}
.reader-kit-pop .row{display:flex;gap:6px;justify-content:flex-end;padding:0 5px 4px}
.reader-kit-pop .row button{width:auto;border:1px solid color-mix(in srgb,currentColor 30%,transparent)}
.reader-kit-pop .row button.main{background:var(--accent-blue,#4072e5);color:#fff}`;

function addPopupStyle(doc) {
  if (doc.querySelector("style.reader-kit-bar-style")) return;
  const style = doc.createElement("style");
  style.className = "reader-kit-bar-style";
  style.textContent = popupCss;
  doc.head.append(style);
}

// An icon in the style of Zotero's own: thin lines in the colour of the text.
function lineIcon(doc, paths) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ width: 20, height: 20, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": 1.35, "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(k, v);
  const path = doc.createElementNS(NS, "path");
  path.setAttribute("d", paths);
  svg.append(path);
  return svg;
}

function addChoice(parent, label, className, action) {
  const button = parent.ownerDocument.createElement("button");
  Object.assign(button, { textContent: label, className });
  button.addEventListener("click", action);
  parent.append(button);
  return button;
}

// Every window a click can land in: the toolbar, the pages of the paper inside
// it, the main window around it and the column beside it.
function windowsAround(win) {
  const all = new Set();
  const visit = (w) => {
    if (!w || all.has(w)) return;
    all.add(w);
    for (const frame of w.document?.querySelectorAll("iframe, browser") || []) {
      try {
        visit(frame.contentWindow);
      } catch (e) {}
    }
  };
  // The reader sits in a <browser> or <iframe> of the main window.
  let top = Cu.unwaiveXrays(win);
  for (;;) {
    const host = top.docShell?.chromeEventHandler?.ownerGlobal;
    if (!host || host === top) break;
    top = host;
  }
  visit(top);
  visit(Cu.unwaiveXrays(win));
  return [...all];
}

let closeOpenPopup = null;
let shutBy = null; // the button whose click has just closed its own panel
function closePopup() {
  closeOpenPopup?.(null);
}

// `fill(panel, close)` puts in the content. Resolves with the value given to
// close(), or null when it is closed in another way. With `keep` a click
// elsewhere does not close it, because something is being written.
function openPopup(anchor, button, fill, { keep = false } = {}) {
  closePopup();
  const again = shutBy === button;
  shutBy = null;
  if (again) return Promise.resolve(null);
  const doc = anchor.ownerDocument;
  const win = doc.defaultView;
  const panel = doc.createElement("div");
  panel.className = "reader-kit-pop";
  return new Promise((resolve) => {
    let windows = [];
    const close = (value) => {
      if (closeOpenPopup !== close) return;
      closeOpenPopup = null;
      for (const w of windows) {
        if (Cu.isDeadWrapper(w)) continue;
        w.removeEventListener("pointerdown", outside, true);
        w.removeEventListener("keydown", onKey, true);
        w.removeEventListener("deactivate", onLeave);
      }
      if (!Cu.isDeadWrapper(panel)) panel.remove();
      resolve(value);
    };
    // The same click is heard in every window it passes through.
    const outside = (e) => {
      const target = Cu.unwaiveXrays(e.composedTarget || e.originalTarget || e.target);
      // Something in another window can be in neither, and must not be asked.
      const isIn = (el) => target.ownerDocument === Cu.unwaiveXrays(doc) && Cu.unwaiveXrays(el).contains(target);
      if (isIn(panel) || (keep && !isIn(button))) return;
      if (isIn(button)) {
        shutBy = button;
        win.setTimeout(() => shutBy === button && (shutBy = null), 400);
      }
      close(null);
    };
    const onKey = (e) => e.key === "Escape" && close(null);
    const onLeave = () => keep || close(null); // another application or window
    closeOpenPopup = close;
    // Keys pressed in a panel are not shortcuts of the reader.
    panel.addEventListener("keydown", (e) => e.key === "Escape" || e.stopPropagation());
    fill(panel, close);
    doc.body.append(panel);
    const { left, bottom } = anchor.getBoundingClientRect();
    panel.style.top = bottom + 6 + "px";
    panel.style.left = Math.max(6, Math.min(left, win.innerWidth - panel.offsetWidth - 6)) + "px";
    windows = windowsAround(win);
    for (const w of windows) {
      w.addEventListener("pointerdown", outside, true);
      w.addEventListener("keydown", onKey, true);
      w.addEventListener("deactivate", onLeave);
    }
  });
}
