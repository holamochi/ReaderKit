"use strict";
// Reading Mode shows figures, tables and formulas as images of the PDF page.
// A click opens such an image over the whole reader. It appears at once from
// the image on the page and is then drawn again from the PDF in more detail.
const MARGIN = 32; // space around the image, in CSS pixels
const MAX_ENLARGE = 4; // small formulas do not fill the window
const CLICK_ZOOM = 2.5;
const MAX_ZOOM = 8;
const MAX_PIXELS = 16e6; // of the detailed image

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

// Size of the image when it opens. `shown` is its width on the page.
function fitSize(width, height, shown, boxWidth, boxHeight) {
  const room = Math.min((boxWidth - 2 * MARGIN) / width, (boxHeight - 2 * MARGIN) / height);
  const scale = Math.max(0.01, Math.min(room, (shown * MAX_ENLARGE) / width));
  return { width: width * scale, height: height * scale };
}

// Keep the point under the pointer in place. All positions are measured from
// the centre of the window, where the image is centred as well.
function zoomAt({ zoom, x, y }, factor, px, py) {
  const next = clamp(zoom * factor, 1, MAX_ZOOM);
  const k = next / zoom;
  return { zoom: next, x: px - (px - x) * k, y: py - (py - y) * k };
}

// The image can be moved until its edge reaches the margin.
function limitPan({ zoom, x, y }, size, boxWidth, boxHeight) {
  const reach = (length, box) => Math.max(0, (length * zoom - box) / 2 + MARGIN);
  const [rx, ry] = [reach(size.width, boxWidth), reach(size.height, boxHeight)];
  const fits = (length, box) => length * zoom <= box - 2 * MARGIN;
  return {
    zoom,
    x: fits(size.width, boxWidth) ? 0 : clamp(x, -rx, rx),
    y: fits(size.height, boxHeight) ? 0 : clamp(y, -ry, ry),
  };
}

// Shares cut off by a clip-path such as "inset(0px 15.2% 0px 0px)", which
// Reader Hide Line Numbers uses to remove line numbers from an image.
function readInset(clipPath, width, height) {
  const values = clipPath?.match(/^inset\(([^)]*)\)$/)?.[1].trim().split(/\s+/);
  const [top = "0", right = top, bottom = top, left = right] = values || [];
  const share = (value, length) => {
    const n = parseFloat(value) || 0;
    return clamp(value.endsWith("%") ? n / 100 : n / length, 0, 0.9);
  };
  return {
    top: share(top, height),
    right: share(right, width),
    bottom: share(bottom, height),
    left: share(left, width),
  };
}

// The part of one PDF page that an image shows, as [x0, y0, x1, y1]. An image
// has one element for every page that its block touches.
function pageRegion(rects, order) {
  const regions = new Map();
  for (const [page, x0, y0, x1, y1] of rects) {
    const r = regions.get(page) || [x0, y0, x1, y1];
    regions.set(page, [Math.min(r[0], x0), Math.min(r[1], y0), Math.max(r[2], x1), Math.max(r[3], y1)]);
  }
  const page = [...regions.keys()].sort((a, b) => a - b)[order];
  return page === undefined ? null : { page, rect: regions.get(page) };
}

const id = "reader-image-zoom@local";
const overlayClass = "reader-image-zoom";
const imageSelector = ".sdt-source-crop[data-source-crop-state=loaded] .sdt-source-crop-page";
const css = `.${overlayClass}{position:fixed;inset:0;z-index:2147483000;overflow:hidden;outline:none;
display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.82);cursor:zoom-out;
user-select:none;touch-action:none}
.${overlayClass} canvas{flex:none;cursor:zoom-in;transform-origin:center;background:#fff}
.${overlayClass}.zoomed canvas{cursor:grab}
.${overlayClass}.dragging canvas{cursor:grabbing}`;
const readers = new Map();
const views = new Map();
let active = false;
const unwrap = (x) => x?.wrappedJSObject || x;

// Draw one region of a PDF page in as much detail as the pixel limit allows.
async function renderRegion(base, page, rect, isLive) {
  const win = unwrap(base._iframeWindow);
  const pdfPage = unwrap(await win.PDFViewerApplication.pdfDocument.getPage(page + 1));
  if (!isLive()) return null;
  const content = (object) => Cu.cloneInto(object, win);
  const region = (options) => {
    const viewport = pdfPage.getViewport(content(options));
    const [ax, ay, bx, by] = Array.from(viewport.convertToViewportRectangle(content(rect)));
    return { viewport, x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
  };
  const one = region({ scale: 1 });
  const scale = Math.min(16, Math.sqrt(MAX_PIXELS / (one.width * one.height)));
  const { x, y, width, height } = region({ scale });
  const { viewport } = region({ scale, offsetX: -x, offsetY: -y });
  const canvas = win.document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d", content({ alpha: false }));
  context.skipBlender = true; // Zotero's sign to keep the colours of the PDF
  const options = new win.Object();
  options.canvasContext = context;
  options.viewport = viewport;
  await pdfPage.render(options).promise;
  return canvas;
}

function openImage(state, element) {
  closeImage(state);
  const { reader, view, base } = state;
  const img = element.querySelector("img");
  const host = reader._iframeWindow;
  const doc = host.document;
  const box = element.getBoundingClientRect();
  if (!img?.naturalWidth || !box.width || !box.height) return;
  const inset = readInset(view._iframeWindow.getComputedStyle(element).clipPath, box.width, box.height);
  const part = { width: 1 - inset.left - inset.right, height: 1 - inset.top - inset.bottom };

  const overlay = doc.createElement("div");
  overlay.className = overlayClass;
  overlay.tabIndex = -1;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", element.closest("[aria-label]")?.getAttribute("aria-label") || "Image");
  const style = doc.createElement("style");
  style.textContent = css;
  const canvas = doc.createElement("canvas");
  canvas.style.filter = view._iframeWindow.getComputedStyle(img).filter;
  // Copy a source to the visible canvas, without the parts that are cut off.
  const draw = (source, width, height, crop) => {
    canvas.width = Math.round(width * (crop ? part.width : 1));
    canvas.height = Math.round(height * (crop ? part.height : 1));
    canvas
      .getContext("2d")
      .drawImage(source, crop ? -width * inset.left : 0, crop ? -height * inset.top : 0, width, height);
  };
  draw(img, img.naturalWidth, img.naturalHeight, true);
  overlay.append(style, canvas);
  doc.body.append(overlay);

  let size;
  let place = { zoom: 1, x: 0, y: 0 };
  let drag = null;
  const update = (next = place) => {
    const [w, h] = [overlay.clientWidth, overlay.clientHeight];
    size = fitSize(box.width * part.width, box.height * part.height, box.width * part.width, w, h);
    place = limitPan(next, size, w, h);
    canvas.style.width = size.width + "px";
    canvas.style.height = size.height + "px";
    canvas.style.transform = `translate(${place.x}px,${place.y}px) scale(${place.zoom})`;
    overlay.classList.toggle("zoomed", place.zoom > 1);
  };
  const point = (event) => {
    const r = overlay.getBoundingClientRect();
    return [event.clientX - r.left - r.width / 2, event.clientY - r.top - r.height / 2];
  };
  const close = () => closeImage(state);
  const onKey = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "+" || event.key === "=") update(zoomAt(place, 1.4, 0, 0));
    else if (event.key === "-") update(zoomAt(place, 1 / 1.4, 0, 0));
    else if (event.key === "0") update({ zoom: 1, x: 0, y: 0 });
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onResize = () => update();
  overlay.addEventListener("wheel", (event) => {
    event.preventDefault();
    event.stopPropagation();
    // A pinch arrives as a wheel event with the Ctrl key.
    if (event.ctrlKey || event.metaKey) update(zoomAt(place, Math.exp(-event.deltaY * 0.01), ...point(event)));
    else update({ ...place, x: place.x - event.deltaX, y: place.y - event.deltaY });
  }, { passive: false });
  overlay.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    event.preventDefault();
    overlay.focus();
    overlay.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, from: place, onImage: event.target === canvas, moved: false };
  });
  overlay.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    drag.moved ||= Math.hypot(dx, dy) > 4;
    if (!drag.moved || place.zoom === 1) return;
    overlay.classList.add("dragging");
    update({ zoom: place.zoom, x: drag.from.x + dx, y: drag.from.y + dy });
  });
  const release = (event) => {
    event.stopPropagation();
    const done = drag;
    drag = null;
    overlay.classList.remove("dragging");
    if (!done || done.moved || event.type !== "pointerup") return;
    if (!done.onImage) close();
    else if (place.zoom > 1) update({ zoom: 1, x: 0, y: 0 });
    else update(zoomAt(place, CLICK_ZOOM, ...point(event)));
  };
  overlay.addEventListener("pointerup", release);
  overlay.addEventListener("pointercancel", release);
  host.addEventListener("keydown", onKey, true);
  host.addEventListener("resize", onResize);
  const open = (state.open = {
    close() {
      host.removeEventListener("keydown", onKey, true);
      host.removeEventListener("resize", onResize);
      overlay.remove();
      // Give the memory back at once.
      canvas.width = canvas.height = 0;
    },
  });
  update();
  overlay.focus();

  // Then replace the image by a sharper one.
  const figure = element.closest("[data-ref-path]");
  const path = figure.dataset.refPath.split(".").map(Number);
  let block = view._structure;
  for (const i of path) block = block?.content?.[i];
  const order = Array.from(figure.querySelectorAll(".sdt-source-crop-page")).indexOf(element);
  const region = pageRegion(Array.from(block?.anchor?.pageRects || [], (r) => Array.from(r)), order);
  const isLive = () => active && state.open === open;
  if (!region || !base?._iframeWindow) return;
  renderRegion(base, region.page, region.rect, isLive)
    .then((detail) => {
      if (!detail) return;
      if (isLive() && detail.width > img.naturalWidth) {
        draw(detail, detail.width, detail.height, true);
        overlay.dataset.detail = "true";
      }
      detail.width = detail.height = 0;
    })
    .catch((e) => {
      if (isLive()) Zotero.logError(e);
    });
}

function closeImage(state) {
  const { open, view } = state;
  if (!open) return;
  state.open = null;
  try {
    open.close();
    if (!view._destroyed) view._iframeWindow.focus();
  } catch (e) {
    Zotero.logError(e);
  }
}

async function handleView(reader, view, base) {
  if (!active || !view || views.has(view)) return;
  const state = { reader, view, base };
  views.set(view, state);
  const live = () => active && views.get(view) === state && !view._destroyed;
  try {
    await view.initializedPromise;
    if (!live()) return;
    const doc = view._iframeDocument;
    if (!doc.querySelector("#sdt-content.sdt-pdf")) return;
    const style = doc.createElement("style");
    style.textContent = `${imageSelector}{cursor:zoom-in}`;
    doc.head.append(style);
    const onClick = (event) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const element = event.target.closest?.(imageSelector);
      // Leave a selection and the annotation tools alone.
      const tool = view._tool?.type;
      if (!element || (tool && tool !== "pointer") || !doc.getSelection()?.isCollapsed) return;
      openImage(state, element);
    };
    doc.addEventListener("click", onClick);
    const onLeave = () => release(view);
    doc.defaultView.addEventListener("pagehide", onLeave);
    state.release = () => {
      closeImage(state);
      doc.removeEventListener("click", onClick);
      doc.defaultView?.removeEventListener("pagehide", onLeave);
      style.remove();
    };
  } catch (e) {
    if (live()) Zotero.logError(e);
  }
}

function release(view) {
  const state = views.get(view);
  views.delete(view);
  try {
    state?.release?.();
  } catch (e) {
    Zotero.logError(e);
  }
}

function scan(reader) {
  if (!active || reader._isUninitialized) return;
  try {
    const r = reader._internalReader;
    if (!r) return;
    for (const [view, st] of views) if (st.reader === reader && view._destroyed) release(view);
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
    const host = reader._iframeWindow;
    const watch = new host.MutationObserver(() => scan(reader));
    state.cleanup = () => {
      watch.disconnect();
      host.removeEventListener("pagehide", state.cleanup);
      readers.delete(reader);
      for (const [v, s] of views) if (s.reader === reader) release(v);
    };
    host.addEventListener("pagehide", state.cleanup, { once: true });
    for (const pane of host.document.querySelectorAll("#primary-view,#secondary-view"))
      watch.observe(pane, { childList: true });
    scan(reader);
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
  for (const v of [...views.keys()]) release(v);
}
function install() {}
function uninstall() {}
