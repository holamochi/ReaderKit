"use strict";
// Small panels below the buttons that Reader Kit adds to the toolbar of the
// reader. Only one is open at a time. bootstrap.js adds panel/motion.js as `motion`.
var popupCss = `.reader-kit-bar{display:flex;align-items:center}
.reader-kit-bar .more{width:14px}
.reader-kit-bar button{transition:color .14s,background-color .14s}
.reader-kit-bar button:active{opacity:.6}
.reader-kit-bar .active{color:var(--accent-blue,#4072e5)}
.reader-kit-bar .news{position:relative}
.reader-kit-bar .news::after{position:absolute;top:3px;right:2px;width:7px;height:7px;border-radius:50%;background:var(--accent-red,#db2c3a);box-shadow:0 0 0 1.5px var(--color-toolbar,Canvas);content:""}
.reader-kit-bar .count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--fill-secondary)}
.reader-kit-pop{position:fixed;z-index:1000;min-width:180px;max-width:320px;--round:12px;--space:5px;padding:var(--space);border-radius:var(--round);background:color-mix(in srgb,var(--color-toolbar,Canvas) 92%,transparent);backdrop-filter:blur(28px) saturate(1.7);color:var(--fill-primary);box-shadow:0 0 0 .5px light-dark(rgba(0,0,0,.24),rgba(0,0,0,.7)),inset 0 0 0 1px light-dark(rgba(255,255,255,.5),rgba(255,255,255,.14)),0 2px 6px rgba(0,0,0,.1),0 14px 38px rgba(0,0,0,.24);font-size:13px;line-height:1.45}
@media (prefers-reduced-transparency:reduce){.reader-kit-pop{background:var(--color-toolbar,Canvas)}}
.reader-kit-pop p{margin:6px 8px 8px}
.reader-kit-pop hr{margin:5px 9px;border:0;border-top:.5px solid color-mix(in srgb,currentColor 24%,transparent)}
.reader-kit-pop button{display:block;width:100%;padding:5px 9px;border:0;border-radius:calc(var(--round) - var(--space));background:none;color:inherit;font:inherit;text-align:start}
.reader-kit-pop button:hover,.reader-kit-pop button:focus-visible{outline:0;background:color-mix(in srgb,var(--accent-blue,#4072e5) 92%,#000);color:#fff}
.reader-kit-pop button:active{background:color-mix(in srgb,var(--accent-blue,#4072e5) 80%,#000)}
.reader-kit-pop.terms{width:300px}
.reader-kit-pop.terms .scope{display:flex;margin:0 8px 8px;padding:2px;border-radius:9px;background:color-mix(in srgb,currentColor 9%,transparent)}
.reader-kit-pop.terms .scope button{padding:3px 10px;border-radius:7px;background:none;color:inherit;text-align:center;opacity:.65}
.reader-kit-pop.terms .scope button:hover{opacity:1}
.reader-kit-pop.terms .scope button.main{background:light-dark(#fff,#505054);box-shadow:0 0 0 .5px rgba(0,0,0,.06),0 1px 3px rgba(0,0,0,.16);opacity:1}
.reader-kit-pop.terms textarea{box-sizing:border-box;width:calc(100% - 16px);margin:0 8px 8px;padding:6px 8px;border:.5px solid color-mix(in srgb,currentColor 28%,transparent);border-radius:8px;background:color-mix(in srgb,currentColor 5%,transparent);color:inherit;outline:0;resize:vertical;font:12px ui-monospace,Menlo,monospace}
.reader-kit-pop.terms textarea:focus{border-color:var(--accent-blue,#4072e5);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent-blue,#4072e5) 28%,transparent)}
.reader-kit-pop .row{display:flex;gap:6px;justify-content:flex-end;padding:0 5px 4px}
.reader-kit-pop .row button{width:auto;padding:4px 14px;border-radius:99px;background:color-mix(in srgb,currentColor 9%,transparent)}
.reader-kit-pop .row button.main{background:color-mix(in srgb,var(--accent-blue,#4072e5) 92%,#000);color:#fff}`;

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
    const frame = top.docShell?.chromeEventHandler;
    // Its window has another name since Zotero 11.
    const host = frame?.documentGlobal ?? frame?.ownerGlobal;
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
      if (!Cu.isDeadWrapper(panel)) {
        panel.classList.add("leaving");
        motion.leave(panel, "scale(0.97)");
      }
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
    const { left, top, bottom } = anchor.getBoundingClientRect();
    // Above its button if there is no room below.
    const isAbove = bottom + 12 + panel.offsetHeight > win.innerHeight && top - 12 - panel.offsetHeight > 0;
    panel.style.top = (isAbove ? top - 6 - panel.offsetHeight : bottom + 6) + "px";
    panel.style.left = Math.max(6, Math.min(left, win.innerWidth - panel.offsetWidth - 6)) + "px";
    // It grows out of its button and goes back there.
    const { left: x, width } = button.getBoundingClientRect();
    panel.style.transformOrigin = `${x + width / 2 - parseFloat(panel.style.left)}px ${isAbove ? "100%" : 0}`;
    motion.arrive(panel, "scale(0.92)", 260);
    windows = windowsAround(win);
    for (const w of windows) {
      w.addEventListener("pointerdown", outside, true);
      w.addEventListener("keydown", onKey, true);
      w.addEventListener("deactivate", onLeave);
    }
  });
}
