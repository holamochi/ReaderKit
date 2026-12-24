"use strict";
// Opens a paper again in Reading Mode where it was left. Zotero opens every
// PDF in the PDF view and only remembers the page there.
const keyOf = (reader) => {
  const item = Zotero.Items.get(reader.itemID);
  return item.libraryID + "/" + item.key;
};

function createResume({ store, isOn, problem }) {
  const asked = new WeakSet(); // readers that were looked at once
  const places = new WeakMap(); // reader -> where to go when Reading Mode is open

  // The block at the top of the window and how far it is scrolled.
  function placeOf(view) {
    const root = view._iframeDocument.querySelector("#sdt-content");
    for (const el of root.querySelectorAll(":scope>[data-ref-path]")) {
      const { top, bottom, height } = el.getBoundingClientRect();
      if (bottom > 0 && height > 0) return { path: el.dataset.refPath, offset: Math.round(top) };
    }
    return null;
  }

  return {
    // Called once for each opened paper.
    async open(reader) {
      if (asked.has(reader) || !isOn("resume")) return;
      asked.add(reader);
      const internal = reader._internalReader;
      const place = await store.readPlace(keyOf(reader));
      if (!place || internal._primarySDTView || reader._isUninitialized) return;
      places.set(reader, place);
      await internal._handleReadingModeEnabledChange(true);
    },

    // Remembers the place while a paper is read. Returns a function that stops it.
    apply(reader, view) {
      const win = view._iframeWindow;
      const key = keyOf(reader);
      const place = places.get(reader);
      places.delete(reader);
      asked.add(reader);
      if (place) {
        // After the other features have changed the page.
        Zotero.Promise.delay(150).then(() => {
          if (view._destroyed) return;
          const block = view._iframeDocument.querySelector(`#sdt-content>[data-ref-path="${place.path.replace(/[^\d.]/g, "")}"]`);
          if (block) win.scrollBy(0, block.getBoundingClientRect().top - place.offset);
        });
      }
      let last = null;
      let waiting = false;
      const pageOf = (path) => view._structure?.content?.[Number(path)]?.anchor?.pageRects?.[0]?.[0];
      const save = () => {
        if (!last) return;
        store.savePlace(key, last).catch(problem);
        const page = pageOf(last.path);
        if (Number.isInteger(page)) store.saveProgress(key, { page, pages: reader._internalReader?._state?.primaryViewStats?.pagesCount || 0 }).catch(problem);
      };
      const onScroll = async () => {
        if (waiting) return;
        waiting = true;
        await Zotero.Promise.delay(600);
        waiting = false;
        if (view._destroyed || Cu.isDeadWrapper(win)) return;
        last = placeOf(view) || last;
        save();
      };
      win.addEventListener("scroll", onScroll);
      last = placeOf(view);
      if (!place) save();
      return () => {
        if (!view._destroyed) win.removeEventListener("scroll", onScroll);
      };
    },

    // Reading Mode was switched off in an open paper, so it stays off next time.
    async left(reader) {
      await Zotero.Promise.delay(700);
      if (reader._isUninitialized || !Zotero.Reader._readers.includes(reader) || Cu.isDeadWrapper(reader._iframeWindow)) return;
      const internal = reader._internalReader;
      if (internal && !internal._primarySDTView && !internal._secondarySDTView) await store.savePlace(keyOf(reader), null);
    },
  };
}
