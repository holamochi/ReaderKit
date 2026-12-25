"use strict";
// Where the library is on screen. Since Zotero 11 a window shows it in as many
// tabs as wanted, or in none, and each tab has folders, a list and a pane of its
// own. In Zotero 10 every window has one library, which belongs to ZoteroPane.
// Both are called a view here and have collectionsView, itemsView and
// getCollectionTreeRows().
function hasTabs(win) {
  return !!win.ZoteroPane && "libraryViews" in win.ZoteroPane;
}

function viewsIn(win) {
  if (hasTabs(win)) return [...win.ZoteroPane.libraryViews];
  return win.ZoteroPane ? [win.ZoteroPane] : [];
}

// The one that is on screen, or was before a paper was chosen.
function currentView(win) {
  return (hasTabs(win) ? win.ZoteroPane.libraryView : win.ZoteroPane) || null;
}

function isReady(view) {
  return !!(view.itemsView && view.collectionsView && view.loaded !== false);
}

// Only the first library of a window has parts with the ids that are known.
function partOf(view, id) {
  return view.getElement ? view.getElement(id) : view.document.getElementById(id);
}

function isLibraryTab(win) {
  return win.Zotero_Tabs.selectedIsLibrary ?? win.Zotero_Tabs.selectedType === "library";
}

// What is typed in the search field. Since Zotero 11 that can be a query like
// "by:smith", which takes the place of every other filter of the list.
function typedIn(view) {
  const win = (view.ownerDocument || view.document).defaultView;
  const name = "search.quicksearch-mode";
  const mode = Zotero.Prefs.getForWindow ? Zotero.Prefs.getForWindow(win, name) : Zotero.Prefs.get(name);
  const words = view._quickSearchIsQuery ? partOf(view, "zotero-tb-search").searchTextbox.value : "";
  const query = (libraryID) => Zotero.SearchQuery.getSearch(words, { libraryID, mode });
  if (words && query()) return { text: words, mode, query };
  return { text: view.itemsView.collectionTreeRows[0]?.searchText || "", mode, query: null };
}
