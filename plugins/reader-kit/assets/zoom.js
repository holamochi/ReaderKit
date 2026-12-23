"use strict";
// Reading Mode shows figures, tables and formulas as images of the PDF page.
// A click opens such an image over the whole reader. It appears at once from
// the image on the page and is then drawn again from the PDF in more detail.
// It flies out of its place on the page and back. bootstrap.js adds
// panel/motion.js as `motion`.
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
// removes line numbers from an image on the page.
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

const overlayClass = "reader-image-zoom";
const imageSelector = ".sdt-source-crop[data-source-crop-state=loaded] .sdt-source-crop-page";
const zoomCss = `.${overlayClass}{position:fixed;inset:0;z-index:2147483000;overflow:hidden;outline:none;
display:flex;align-items:center;justify-content:center;cursor:zoom-out;
user-select:none;touch-action:none}
.${overlayClass} .shade{position:absolute;inset:0;background:rgba(0,0,0,.82)}
.${overlayClass} canvas{position:relative;flex:none;cursor:zoom-in;transform-origin:center;background:#fff;border-radius:3px}
.${overlayClass}.stepping canvas{transition:transform .32s SPRING}
.${overlayClass}.zoomed canvas{cursor:grab}
.${overlayClass}.dragging canvas{cursor:grabbing}
.${overlayClass} button{position:absolute;bottom:18px;right:18px;padding:8px 18px;border:0;border-radius:99px;background:#4072e5;color:#fff;font:600 13px system-ui;box-shadow:0 2px 10px rgba(0,0,0,.4);transition:background-color .14s,scale .3s SPRING}
.${overlayClass} button:hover{background:#4f80f0}
.${overlayClass} button:active{background:#335fc4;scale:.95;transition-duration:0s}
@media (prefers-reduced-motion:reduce){.${overlayClass} :is(canvas,button){transition:none!important}}`;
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

// A copy that is not larger than a model can use, on white paper.
function toDataURL(doc, canvas) {
  const copy = doc.createElement("canvas");
  const scale = Math.min(1, 1500 / Math.max(canvas.width, canvas.height));
  copy.width = Math.round(canvas.width * scale);
  copy.height = Math.round(canvas.height * scale);
  const context = copy.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, copy.width, copy.height);
  context.drawImage(canvas, 0, 0, copy.width, copy.height);
  return copy.toDataURL("image/png");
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
  style.textContent = zoomCss.replaceAll("SPRING", motion.SPRING);
  const shade = doc.createElement("div");
  shade.className = "shade";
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
  overlay.append(style, shade, canvas);
  if (state.ask) {
    const button = doc.createElement("button");
    button.textContent = Zotero.locale.startsWith("zh") ? "问 AI" : "Ask AI";
    button.addEventListener("pointerdown", (event) => event.stopPropagation());
    button.addEventListener("click", () => {
      const url = toDataURL(doc, canvas);
      closeImage(state, true);
      state.ask(url);
    });
    overlay.append(button);
  }
  doc.body.append(overlay);

  let size;
  let place = { zoom: 1, x: 0, y: 0 };
  let drag = null;
  // With `steps` it goes there smoothly. What a hand moves follows it at once.
  const update = (next = place, steps = false) => {
    overlay.classList.toggle("stepping", steps);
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
  const close = () => closeImage(state, true);
  const onKey = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "+" || event.key === "=") update(zoomAt(place, 1.4, 0, 0), true);
    else if (event.key === "-") update(zoomAt(place, 1 / 1.4, 0, 0), true);
    else if (event.key === "0") update({ zoom: 1, x: 0, y: 0 }, true);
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
    else if (place.zoom > 1) update({ zoom: 1, x: 0, y: 0 }, true);
    else update(zoomAt(place, CLICK_ZOOM, ...point(event)), true);
  };
  overlay.addEventListener("pointerup", release);
  overlay.addEventListener("pointercancel", release);
  host.addEventListener("keydown", onKey, true);
  host.addEventListener("resize", onResize);
  // The transform that puts the image back on its place on the page.
  const onPage = () => {
    const now = element.isConnected && element.getBoundingClientRect();
    if (!now?.width) return "scale(0.9)";
    const frame = view._iframe?.getBoundingClientRect() || { x: 0, y: 0 };
    const r = overlay.getBoundingClientRect();
    const x = frame.x + now.x + now.width * (inset.left + part.width / 2) - r.x - r.width / 2;
    const y = frame.y + now.y + now.height * (inset.top + part.height / 2) - r.y - r.height / 2;
    return `translate(${x}px,${y}px) scale(${(now.width * part.width) / size.width})`;
  };
  let isGoing = false;
  const open = (state.open = {
    // It flies back and the reader can go on at once.
    close(slowly) {
      host.removeEventListener("keydown", onKey, true);
      host.removeEventListener("resize", onResize);
      if (isGoing) return;
      isGoing = true;
      const end = () => {
        overlay.remove();
        // Give the memory back at once.
        canvas.width = canvas.height = 0;
      };
      if (!slowly) return end();
      overlay.classList.remove("stepping");
      overlay.style.pointerEvents = "none";
      overlay.querySelector("button")?.remove();
      if (motion.isCalm(canvas)) return void motion.leave(overlay, "none", end);
      const time = 300;
      motion.animate(canvas, [{}, { transform: onPage() }], { duration: time, easing: motion.SPRING, fill: "forwards" });
      motion.leave(shade, "none", end, time);
    },
  });
  update();
  motion.arrive(shade);
  if (motion.isCalm(canvas)) motion.arrive(canvas);
  else motion.animate(canvas, [{ transform: onPage() }, {}], { duration: motion.TIME.slide, easing: motion.SPRING });
  if (state.ask) motion.arrive(overlay.querySelector("button"), "translateY(16px)", motion.TIME.slide);
  const arrived = Zotero.Promise.delay(motion.TIME.slide);
  overlay.focus();

  // Then replace the image by a sharper one.
  const figure = element.closest("[data-ref-path]");
  const path = figure.dataset.refPath.split(".").map(Number);
  let block = view._structure;
  for (const i of path) block = block?.content?.[i];
  const order = Array.from(figure.querySelectorAll(".sdt-source-crop-page")).indexOf(element);
  const region = pageRegion(Array.from(block?.anchor?.pageRects || [], (r) => Array.from(r)), order);
  const isLive = () => state.open === open;
  if (!region || !base?._iframeWindow) return;
  renderRegion(base, region.page, region.rect, isLive)
    .then(async (detail) => {
      // To draw it takes a moment, which would show in the movement.
      await arrived;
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

function closeImage(state, slowly = false) {
  const { open, view } = state;
  if (!open) return;
  state.open = null;
  try {
    open.close(slowly);
    if (!view._destroyed) view._iframeWindow.focus();
  } catch (e) {
    Zotero.logError(e);
  }
}

// Open images with a click. Returns a function that takes this back.
// `ask` gets an image as a data URL, if it can be asked about.
function applyZoom(reader, view, base, ask = null) {
  const state = { reader, view, base, ask };
  const doc = view._iframeDocument;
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
  return () => {
    closeImage(state);
    if (view._destroyed) return;
    doc.removeEventListener("click", onClick);
    style.remove();
  };
}
