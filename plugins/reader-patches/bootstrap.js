"use strict";
// Watches the open readers and applies the patches that are switched on in the
// settings. The patches themselves are in assets/cleanup.js and assets/zoom.js.
const id = "reader-patches@local";
const branch = "extensions.zotero.readerPatches.";
const features = [
  "enabled",
  "lineNumbers",
  "paragraphs",
  "tableText",
  "furniture",
  "captions",
  "imageZoom",
];
const readers = new Map();
const views = new Map();
let cleanup, zoom; // the two scripts, loaded anew at every start
let observers = [];
let active = false;

const readOptions = () =>
  Object.fromEntries(features.map((name) => [name, !!Zotero.Prefs.get(branch + name, true)]));

function applyPatches(view, state) {
  const options = readOptions();
  if (!options.enabled) return;
  const add = (patch) => {
    // One patch that fails must not take the others with it.
    try {
      const restore = patch();
      if (restore) state.restore.push(restore);
    } catch (e) {
      Zotero.logError(e);
    }
  };
  if (options.lineNumbers || options.captions) add(() => cleanup.applyCleanup(view, options));
  if (options.imageZoom) add(() => zoom.applyZoom(state.reader, view, state.base));
}

function restorePage(state) {
  for (const restore of state.restore.splice(0).reverse()) {
    try {
      restore();
    } catch (e) {
      Zotero.logError(e);
    }
  }
}

async function handleView(reader, view, base) {
  if (!active || !view || views.has(view)) return;
  const state = { reader, base, restore: [], ready: false };
  views.set(view, state);
  const live = () => active && views.get(view) === state && !view._destroyed;
  try {
    await view.initializedPromise;
    if (!live() || !view._iframeDocument.querySelector("#sdt-content.sdt-pdf")) return;
    state.ready = true;
    const page = view._iframeDocument.defaultView;
    const onLeave = () => views.delete(view);
    page.addEventListener("pagehide", onLeave);
    state.leave = () => page.removeEventListener("pagehide", onLeave);
    applyPatches(view, state);
  } catch (e) {
    if (live()) Zotero.logError(e);
  }
}

function release(view) {
  const state = views.get(view);
  views.delete(view);
  if (!state) return;
  restorePage(state);
  try {
    if (!view._destroyed) state.leave?.();
  } catch (e) {
    Zotero.logError(e);
  }
}

// A change in the settings shows at once in every open paper.
function onSettingsChange() {
  for (const [view, state] of views) {
    if (!state.ready || view._destroyed) continue;
    restorePage(state);
    applyPatches(view, state);
  }
}

function scan(reader) {
  if (!active || reader._isUninitialized) return;
  try {
    const r = reader._internalReader;
    if (!r) return;
    for (const [view, state] of views) if (state.reader === reader && view._destroyed) release(view);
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
      for (const [view, s] of views) if (s.reader === reader) release(view);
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

async function startup({ rootURI }) {
  active = true;
  const defaults = Services.prefs.getDefaultBranch(branch);
  for (const name of features) defaults.setBoolPref(name, true);
  const load = (name) => {
    const target = {};
    Services.scriptloader.loadSubScriptWithOptions(rootURI + name, { target, ignoreCache: true });
    return target;
  };
  cleanup = load("assets/cleanup.js");
  zoom = load("assets/zoom.js");
  Zotero.PreferencePanes.register({
    pluginID: id,
    id: "reader-patches-pane",
    label: Zotero.locale.startsWith("zh") ? "阅读补丁" : "Reader Patches",
    image: rootURI + "assets/icon.svg",
    src: rootURI + "assets/settings.xhtml",
    scripts: [rootURI + "assets/settings.js"],
    stylesheets: [rootURI + "assets/settings.css"],
  });
  observers = features.map((name) => Zotero.Prefs.registerObserver(branch + name, onSettingsChange, true));
  Zotero.Reader.registerEventListener("renderToolbar", onToolbar, id);
  await Zotero.uiReadyPromise;
  if (active) for (const reader of Zotero.Reader._readers) track(reader);
}

function shutdown() {
  active = false;
  for (const observer of observers) Zotero.Prefs.unregisterObserver(observer);
  Zotero.Reader.unregisterEventListener("renderToolbar", onToolbar);
  for (const state of [...readers.values()]) state.cleanup?.();
  readers.clear();
  for (const view of [...views.keys()]) release(view);
}
function install() {}
function uninstall() {}
