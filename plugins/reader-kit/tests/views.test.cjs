const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(__dirname + "/../assets/views.js", "utf8");
const loadWith = (Zotero) => new Function("Zotero", source + "\nreturn { hasTabs, viewsIn, currentView, isReady, partOf, isLibraryTab, typedIn };")(Zotero);

const prefs = { get: () => "fields" };
const withRows = (searchText) => ({ collectionTreeRows: [{ searchText }] });

test("Zotero 10 has one library in each window", () => {
  const views = loadWith({ Prefs: prefs });
  const document = { getElementById: (id) => "part " + id };
  const pane = { document, itemsView: withRows("night"), collectionsView: {} };
  const win = { ZoteroPane: pane, Zotero_Tabs: { selectedType: "library" } };
  document.defaultView = win;
  assert.equal(views.hasTabs(win), false);
  assert.deepEqual(views.viewsIn(win), [pane]);
  assert.equal(views.currentView(win), pane);
  assert.equal(views.isReady(pane), true);
  assert.equal(views.isReady({ itemsView: null }), false);
  assert.equal(views.partOf(pane, "zotero-item-pane"), "part zotero-item-pane");
  assert.equal(views.isLibraryTab(win), true);
  assert.equal(views.isLibraryTab({ Zotero_Tabs: { selectedType: "reader" } }), false);
  assert.deepEqual(views.typedIn(pane), { text: "night", mode: "fields", query: null });
});

test("Zotero 11 has any number of libraries in a window", () => {
  const views = loadWith({ Prefs: prefs });
  const [first, second] = [{ loaded: true, itemsView: {}, collectionsView: {}, getElement: (id) => "own " + id }, { loaded: false, itemsView: {}, collectionsView: {} }];
  const win = { ZoteroPane: { libraryViews: new Set([first, second]), libraryView: second }, Zotero_Tabs: { selectedIsLibrary: false, selectedType: "library" } };
  assert.deepEqual(views.viewsIn(win), [first, second]);
  assert.equal(views.currentView(win), second);
  assert.deepEqual([first, second].map(views.isReady), [true, false]);
  assert.equal(views.partOf(first, "zotero-item-pane"), "own zotero-item-pane");
  assert.equal(views.isLibraryTab(win), false);
  const empty = { ZoteroPane: { libraryViews: [], libraryView: undefined } };
  assert.deepEqual(views.viewsIn(empty), []);
  assert.equal(views.currentView(empty), null);
});

test("a window without a library has none", () => {
  const views = loadWith({ Prefs: prefs });
  assert.deepEqual(views.viewsIn({}), []);
  assert.equal(views.hasTabs({}), false);
});

test("what is typed can be words or a query", () => {
  const asked = [];
  const SearchQuery = {
    getSearch(words, options) {
      asked.push([words, options]);
      return /:/.test(words) ? { words, ...options } : null;
    },
  };
  const views = loadWith({ Prefs: { ...prefs, getForWindow: () => "everything" }, SearchQuery });
  const viewWith = (value, isQuery, searchText = "") => ({
    ownerDocument: { defaultView: {} },
    _quickSearchIsQuery: isQuery,
    itemsView: withRows(searchText),
    getElement: () => ({ searchTextbox: { value } }),
  });
  const { text, mode, query } = views.typedIn(viewWith("by:smith", true));
  assert.deepEqual([text, mode], ["by:smith", "everything"]);
  assert.deepEqual(query(7), { words: "by:smith", libraryID: 7, mode: "everything" });
  assert.deepEqual(views.typedIn(viewWith("night", false, "night")), { text: "night", mode: "everything", query: null });
  assert.deepEqual(views.typedIn(viewWith("half a query", true, "half")), { text: "half", mode: "everything", query: null });
  assert.equal(asked.length, 3);
});
