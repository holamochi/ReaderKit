"use strict";
// Watches the open readers and applies the features that are switched on in
// the settings. The features themselves are in assets/.
const id = "reader-kit@local";
const branch = "extensions.zotero.readerKit.";
const features = [
  "enabled",
  "lineNumbers",
  "paragraphs",
  "tableText",
  "furniture",
  "captions",
  "imageZoom",
  "wordSpacing",
  "translation",
  "library",
  "chat",
  "notes",
  "citations",
  "resume",
  "pet",
];
const spacingPlugin = "reader-word-spacing@local"; // now part of Reader Kit
const APP_SHUTDOWN = 2;
const SETTINGS = "chrome://reader-kit/content/settings/window.html";
// Everything else that can be set. A reset clears these as well.
const options = ["translateWith", "language", "translationSize", "sidebarWidth", "chatModel", "chatEffort", "chatScope", "chatLanguage", "chatDetail", "chatInstructions", "chatFollow", "chatDrawing", "petSize", "petCoat", "petPlays", "petTalks", "petSleep", "petPlace", "libraryPanel", "autoReading", "libraryColumns", "updateMode"];
const texts = "reader-kit.ftl";
const readers = new Map();
const views = new Map();
const problems = new Map(); // feature -> its last error, for the settings page
let assets = {}; // the scripts, loaded anew at every start
let translator, library, sidebar, resume, pet, updater, config, AddonManager;
let chromePages = null;
let hasSpacingPlugin = false;
let observers = [];
let active = false;

const readOptions = () =>
  Object.fromEntries(features.map((name) => [name, !!Zotero.Prefs.get(branch + name, true)]));

// One feature that fails must not take the others with it.
function guard(feature, action) {
  try {
    return action();
  } catch (e) {
    problems.set(feature, String(e.message || e));
    Zotero.logError(e);
  }
}

// In this order: the translation goes below the paragraphs as they are shown.
function applyFeatures(view, state) {
  const options = readOptions();
  if (!options.enabled) return;
  const { reader, base } = state;
  const { cleanup, zoom, spacing } = assets;
  const add = (feature, action) => {
    const restore = guard(feature, action);
    if (restore) state.restore.push([feature, restore]);
  };
  if (options.lineNumbers || options.captions)
    add(options.lineNumbers ? "lineNumbers" : "captions", () => cleanup.applyCleanup(view, options));
  if (options.imageZoom) add("imageZoom", () => zoom.applyZoom(reader, view, base, sidebar.canAsk(reader) ? (url) => sidebar.askAboutImage(reader, url) : null));
  if (options.wordSpacing && !hasSpacingPlugin)
    add("wordSpacing", () => spacing.applySpacing(view, base, cleanup.updateLayout));
  if (options.translation) add("translation", () => translator.apply(reader, view, base));
  if (options.citations) add("citations", () => assets.citations.applyCitations(view));
  if (options.resume) add("resume", () => resume.apply(reader, view));
}

function restorePage(state) {
  for (const [feature, restore] of state.restore.splice(0).reverse()) guard(feature, restore);
}

function leave(view) {
  const reader = views.get(view)?.reader;
  views.delete(view);
  if (active && reader && isOn("resume")) resume.left(reader).catch(Zotero.logError);
  guard("translation", () => translator?.drop(view));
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
    const onLeave = () => leave(view);
    page.addEventListener("pagehide", onLeave);
    state.leave = () => page.removeEventListener("pagehide", onLeave);
    applyFeatures(view, state);
  } catch (e) {
    if (live()) Zotero.logError(e);
  }
}

function release(view) {
  const state = views.get(view);
  if (!state) return;
  restorePage(state);
  leave(view);
  try {
    if (!view._destroyed && !Cu.isDeadWrapper(view._iframeDocument)) state.leave?.();
  } catch (e) {
    Zotero.logError(e);
  }
}

// A change in the settings shows at once in every open paper.
function onSettingsChange() {
  for (const [view, state] of views) {
    if (!state.ready || view._destroyed) continue;
    restorePage(state);
    applyFeatures(view, state);
  }
  guard("translation", () => {
    translator.prune();
    showButtons();
  });
  guard("library", showColumns);
  guard("chat", () => sidebar.refresh());
  guard("pet", () => pet.refresh());
}

function showColumns() {
  if (isOn("library") && config.get("libraryColumns") !== false) library.addColumns();
  else library.removeColumns();
}

function showButtons() {
  const { enabled, translation } = readOptions();
  translator.showButtons(enabled && translation);
}

// Reader Word Spacing does the same as one of the features. Never both.
async function checkSpacingPlugin() {
  const addon = await AddonManager.getAddonByID(spacingPlugin);
  if (!active || hasSpacingPlugin === !!addon?.isActive) return;
  hasSpacingPlugin = !hasSpacingPlugin;
  onSettingsChange();
}
const addonListener = Object.fromEntries(
  ["onEnabled", "onDisabled", "onInstalled", "onUninstalled"].map((event) => [
    event,
    (addon) => addon.id === spacingPlugin && checkSpacingPlugin().catch(Zotero.logError),
  ]),
);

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
    addMissingButtons(reader);
    scan(reader);
    resume.open(reader).catch((e) => guard("resume", () => { throw e; }));
    library.opened(reader).catch((e) => guard("library", () => { throw e; }));
  } catch (e) {
    readers.delete(reader);
    if (active) Zotero.logError(e);
  }
}

function addButtons(event) {
  guard("translation", () => {
    translator.addButton(event);
    showButtons();
  });
  guard("chat", () => sidebar.addButton(event));
}

// Zotero announces a toolbar when it draws one. A paper that was open before
// the plugin started has to get its buttons here.
function addMissingButtons(reader) {
  const doc = reader._iframeWindow.document;
  const sections = doc.querySelector(".toolbar .custom-sections");
  if (!sections || sections.querySelector(".reader-kit-bar,.reader-kit-side")) return;
  const append = (button) => {
    const section = doc.createElement("div");
    section.className = "section";
    section.append(button);
    sections.append(section);
  };
  addButtons({ reader, doc, append });
}

const onSelection = (event) => guard("chat", () => sidebar.onSelection(event));

function onToolbar(event) {
  track(event.reader);
  addButtons(event);
}

const isOn = (name) => {
  const options = readOptions();
  return !!(options.enabled && options[name]);
};

const settingsWindow = () => [...Services.wm.getEnumerator(null)].find((win) => win.location.href === SETTINGS);

// The window with all settings, at one of its sections. A window that opens
// inside the answer to a promise blocks Zotero for good, so it waits for a
// turn of its own.
function openSettings(section = "") {
  const main = Zotero.getMainWindow();
  main.setTimeout(() => {
    const open = settingsWindow();
    if (!open) return void main.openDialog(SETTINGS, "", "chrome,dialog=no,resizable,centerscreen,width=920,height=700", { section });
    open.focus();
    if (section) open.wrappedJSObject.showSection(section);
  }, 0);
}

async function startup({ rootURI, version }) {
  active = true;
  // The settings window needs an address of its own with the rights of Zotero.
  chromePages = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup).registerChrome(Services.io.newURI(rootURI + "manifest.json"), [["content", "reader-kit", "assets/"]]);
  const defaults = Services.prefs.getDefaultBranch(branch);
  for (const name of features) defaults.setBoolPref(name, true);
  const load = (name) => {
    const target = {};
    Services.scriptloader.loadSubScriptWithOptions(rootURI + name, { target, ignoreCache: true, allowUnsafeURL: true });
    return target;
  };
  const names = ["cleanup", "zoom", "spacing", "segments", "services", "local", "translators", "popup", "store", "config", "translate", "paper", "marks", "firstpage", "views", "bulk", "library", "notefiles", "sidebar", "plugins", "citations", "resume", "pet", "updates"];
  assets = Object.fromEntries(names.map((name) => [name, load(`assets/${name}.js`)]));
  assets.cat = load("assets/panel/cat.js");
  assets.motion = load("assets/panel/motion.js");
  for (const name of ["popup", "zoom", "citations"]) assets[name].motion = assets.motion;
  const { cleanup, spacing, segments, services, store } = assets;
  services.local = assets.local;
  assets.translators.services = services;
  ({ AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"));
  hasSpacingPlugin = false;
  problems.clear();
  config = assets.config.createConfig({ branch, services, translators: assets.translators, store });
  translator = assets.translate.createTranslator({
    plan: cleanup.plan,
    updateLayout: cleanup.updateLayout,
    pageText: spacing.pageText,
    missingSpaces: spacing.missingSpaces,
    text: segments,
    services,
    translators: assets.translators,
    popup: assets.popup,
    store,
    readService: config.readTranslator,
    choices: config.listWays,
    choose: (id) => config.set("translateWith", id),
    readLanguage: config.readLanguage,
    readSize: config.readSize,
    openSettings,
    copy: (words) => Zotero.Utilities.Internal.copyTextToClipboard(words),
    notice: (...what) => pet?.notice(...what),
    problem: (e) => guard("translation", () => { throw e; }),
  });
  const papers = assets.paper.createPapers({ plan: cleanup.plan, segments, pageText: spacing.pageText, missingSpaces: spacing.missingSpaces });
  library = assets.library.createLibrary({
    views: assets.views,
    marks: assets.marks,
    bulk: assets.bulk,
    firstpage: assets.firstpage,
    store,
    get: config.get,
    set: config.set,
    papers,
    translate: assets.translate.createTextTranslator({ services, translators: assets.translators, store, config }),
    isOn,
    changed: (view) => sidebar.libraryChanged(view),
    problem: (e) => guard("library", () => { throw e; }),
  });
  sidebar = assets.sidebar.createSidebar({
    rootURI,
    papers,
    library,
    views: assets.views,
    choosePages: assets.paper.choosePages,
    pageList: assets.paper.pageList,
    services,
    config,
    store,
    tools: assets.local,
    noteFiles: assets.notefiles.createNoteFiles(),
    popup: assets.popup,
    motion: assets.motion,
    openSettings,
    explain: assets.translate.explain,
    notice: (...what) => pet?.notice(...what),
    moved: (win, floor) => pet?.follow(win, floor),
    petRoom: () => pet?.room() || 0,
    rest: (win, on) => pet?.rest(win, on),
    isOn,
    problem: (e) => guard("chat", () => { throw e; }),
  });
  pet = assets.pet.createPet({
    rootURI,
    cat: assets.cat,
    motion: assets.motion,
    isOn,
    get: config.get,
    set: config.set,
    ask: (win) => sidebar.openChat(win),
    openSettings,
    problem: (e) => guard("pet", () => { throw e; }),
  });
  resume = assets.resume.createResume({ store, isOn, problem: (e) => guard("resume", () => { throw e; }) });
  updater = assets.updates.createUpdater({
    AddonManager,
    version,
    get: config.get,
    set: config.set,
    isBusy: () => sidebar.isBusy() || translator.isBusy(),
    async beforeInstall() {
      await sidebar.saveNotes();
      return !!settingsWindow();
    },
    notice: (what, number) => pet.tellNews(what, number),
    reopen: () => openSettings("general"),
    problem: (e) => guard("updates", () => { throw e; }),
  });
  updater.watch(() => {
    const number = updater.isWanted() ? updater.state.update.version : "";
    sidebar.showNews(number);
    pet.showNews(number);
  });
  // For the settings window.
  Zotero.ReaderKit = {
    version,
    config,
    problems,
    settings: [...features, ...options, "service", "services", "updateSkipped", "updatedNotes"],
    openSettings,
    resetSettings() {
      for (const name of [...features, ...options]) Zotero.Prefs.clear(branch + name, true);
      library.forget();
      showColumns();
      pet.restyle();
      sidebar.refresh();
      sidebar.modelsChanged();
    },
    providers: services.PROVIDERS,
    destination: services.destination,
    tools: assets.local.TOOLS,
    toolState: assets.local.toolState,
    toolsForgotten: assets.local.forgetTools,
    stream: services.streamText,
    languages: Object.keys(services.LANGUAGES),
    hasKey: store.hasKey,
    saveKey: store.saveKey,
    modelsChanged() {
      assets.local.forgetTools();
      sidebar.modelsChanged();
    },
    sidebarChanged: () => sidebar.refresh(),
    bulk: library.bulk,
    libraryChanged: () => guard("library", () => (library.forget(), showColumns(), sidebar.refresh())),
    explain: (e, name) => assets.translate.explain(e, name),
    readSharedTerms: async () => translator.writeTerms(await store.readTerms("")),
    saveSharedTerms: (lines) => translator.setSharedTerms(translator.parseTerms(lines)),
    countTranslations: store.countTranslations,
    clearTranslations: store.clearTranslations,
    pet: { restyle: () => (pet.restyle(), sidebar.refresh()), goHome: () => pet.goHome() },
    petDefaults: assets.pet.PET_DEFAULTS,
    updates: updater,
    plugins: assets.plugins.createPluginManager({ AddonManager, isOn, icon: rootURI + "assets/plugins.svg" }),
  };
  Zotero.PreferencePanes.register({
    pluginID: id,
    id: "reader-kit-pane",
    label: Zotero.locale.startsWith("zh") ? "阅读工具箱" : "Reader Kit",
    image: rootURI + "assets/icon.svg",
    src: rootURI + "assets/pane.xhtml",
  });
  guard("plugins", () => {
    for (const win of Zotero.getMainWindows()) win.MozXULElement.insertFTLIfNeeded(texts);
    Zotero.MenuManager.registerMenu({
      menuID: "reader-kit-tools",
      pluginID: id,
      target: "main/menubar/tools",
      menus: [
        { menuType: "menuitem", l10nID: "reader-kit-menu-settings", onCommand: () => openSettings() },
        { menuType: "menuitem", l10nID: "reader-kit-menu-plugins", onCommand: () => openSettings("plugins") },
      ],
    });
  });
  observers = [...features, "translationSize"].map((name) => Zotero.Prefs.registerObserver(branch + name, onSettingsChange, true));
  Zotero.Reader.registerEventListener("renderToolbar", onToolbar, id);
  Zotero.Reader.registerEventListener("renderTextSelectionPopup", onSelection, id);
  AddonManager.addAddonListener(addonListener);
  await Zotero.uiReadyPromise;
  if (!active) return;
  await checkSpacingPlugin().catch(Zotero.logError);
  if (!active) return;
  guard("library", () => {
    library.start();
    showColumns();
  });
  guard("chat", () => sidebar.startup());
  sidebar.offerMarks().catch((e) => guard("library", () => { throw e; }));
  guard("pet", () => pet.refresh());
  updater.start().catch((e) => guard("updates", () => { throw e; }));
  for (const reader of Zotero.Reader._readers) track(reader);
}

function onMainWindowLoad({ window }) {
  window.MozXULElement.insertFTLIfNeeded(texts);
  guard("chat", () => sidebar?.addDock(window));
  guard("pet", () => pet?.add(window));
}

// Since Zotero 11: a tab with a library is ready or goes away.
function onLibraryViewLoad({ window, libraryView }) {
  guard("library", () => sidebar?.addView(window, libraryView));
}
function onLibraryViewUnload({ window, libraryView }) {
  guard("library", () => sidebar?.removeView(window, libraryView));
}

function onMainWindowUnload({ window }) {
  guard("chat", () => sidebar?.removeDock(window));
  guard("pet", () => pet?.remove(window));
}

// Not async: Zotero removes everything that was registered for a plugin after
// its shutdown has ended. If that took a while, an update would lose what its
// new version has registered by then.
function shutdown(data, reason) {
  active = false;
  AddonManager?.removeAddonListener(addonListener);
  guard("updates", () => updater?.stop());
  for (const observer of observers) Zotero.Prefs.unregisterObserver(observer);
  Zotero.Reader.unregisterEventListener("renderToolbar", onToolbar);
  Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", onSelection);
  for (const state of [...readers.values()]) state.cleanup?.();
  readers.clear();
  for (const view of [...views.keys()]) release(view);
  guard("translation", () => translator.shutdown());
  guard("chat", () => sidebar.shutdown());
  guard("library", () => library.stop());
  guard("pet", () => pet.shutdown());
  // The next version brings its own styles into papers that stay open. What is
  // still fading out goes at once.
  for (const reader of Zotero.Reader._readers)
    guard("styles", () => {
      const win = reader._iframeWindow;
      if (win && !Cu.isDeadWrapper(win)) for (const el of win.document.querySelectorAll('style[class^="reader-kit"],.reader-kit-pop,.reader-image-zoom')) el.remove();
    });
  for (const win of Zotero.getMainWindows()) win.document.querySelector(`link[href="${texts}"]`)?.remove();
  guard("settings", () => settingsWindow()?.close());
  delete Zotero.ReaderKit;
  chromePages?.destruct();
  // The next start waits for this before it opens the database, see store.js.
  const closing = assets.store.close().catch(Zotero.logError);
  Zotero.ReaderKitClosing = closing;
  if (reason === APP_SHUTDOWN) return closing;
}
function install() {}
function uninstall() {}
