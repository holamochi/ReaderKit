"use strict";
// One status for many papers. A library is often older than this plugin, and
// nobody wants to click through hundreds of papers that were read long ago.
const sayBulk = (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en);
const PART = 100; // papers that are saved together
const FEW = 10; // unread papers that are quickly marked one by one

// The papers that a change is about. Of `which` "new" are the unread ones,
// "opened" those of them that were open in Zotero before, "all" is everything.
function choosePapers(papers, { which, status }) {
  return papers.filter((p) => p.status !== status && (which === "all" || (p.status === "new" && (which === "new" || p.wasOpened()))));
}

// `library` gives what is known about the papers, see createLibrary().
function createBulk({ library, get, set }) {
  const say = sayBulk;
  let last = null; // { before: Map(id -> status), status, asked }, as long as it can be undone
  let isBusy = false;

  // What is changed in a group is seen by everyone there. So nothing is asked
  // or proposed about other libraries than one's own.
  const home = () => String(Zotero.Libraries.userLibraryID);

  // Zotero notes when a file was open, and before version 10 at which page.
  function wasOpened(id) {
    const item = Zotero.Items.get(id);
    const files = item.isRegularItem() ? Zotero.Items.get(item.getAttachments()) : [item];
    return files.some((f) => f.isFileAttachment() && (!!f.attachmentLastRead || f.getAttachmentLastPageIndex() !== null));
  }

  // `place` is "1" for a library, "1/23" for a collection and all below it.
  async function papersIn(place) {
    const [libraryID, collectionID] = place.split("/").map(Number);
    const map = await library.load(libraryID);
    let ids = [...map.keys()];
    if (collectionID) {
      const collection = Zotero.Collections.get(collectionID);
      const inside = collection && !collection.deleted ? library.idsBelow(collection) : new Set();
      ids = ids.filter((id) => inside.has(id));
    }
    return ids.map((id) => ({ id, status: map.get(id).status, wasOpened: () => wasOpened(id) }));
  }

  // Everything that can be chosen as a place, collections in the order of the tree.
  function places() {
    const list = [];
    for (const { libraryID, libraryType, name, editable } of Zotero.Libraries.getAll()) {
      if (libraryType === "feed" || !editable) continue;
      const isShared = libraryType === "group";
      list.push({ value: String(libraryID), name, within: "", isShared });
      const walk = (collections, path) => {
        for (const c of [...collections].sort((a, b) => Zotero.localeCompare(a.name, b.name))) {
          list.push({ value: `${libraryID}/${c.id}`, name: c.name, within: path.join(" › "), isShared });
          walk(c.getChildCollections(), [...path, c.name]);
        }
      };
      if (Zotero.Libraries.get(libraryID).getDataLoaded("collection")) walk(Zotero.Collections.getByLibrary(libraryID), isShared ? [name] : []);
    }
    return list;
  }

  // `marked` of them have another status than unread, which would be lost.
  async function count({ place, which, status }) {
    const chosen = choosePapers(await papersIn(place), { which, status });
    return { count: chosen.length, marked: chosen.filter((p) => p.status !== "new").length };
  }

  // Zotero hears of it once at the end, or it would draw its list for every part.
  async function write(wanted, onSaved) {
    const ids = [...wanted.keys()];
    const queue = new Zotero.Notifier.Queue();
    try {
      for (let i = 0; i < ids.length; i += PART) {
        onSaved(await library.mark(ids.slice(i, i + PART), (id) => wanted.get(id), { skipDateModifiedUpdate: true, notifierQueue: queue }));
        await Zotero.Promise.delay(0);
      }
    } finally {
      await Zotero.Notifier.commit(queue);
    }
  }
  async function alone(action) {
    if (isBusy) throw new Error(say("上一次批量标记还没完成，请稍等。", "The last change to many papers is still under way."));
    isBusy = true;
    try {
      return await action();
    } finally {
      isBusy = false;
    }
  }

  // `tell(done, all)` hears how far it is. Returns how many were changed.
  const mark = ({ place, which, status }, tell = () => {}) =>
    alone(async () => {
      const chosen = new Map(choosePapers(await papersIn(place), { which, status }).map((p) => [p.id, p.status]));
      if (!chosen.size) return 0;
      // Filled as it goes on: what is done can be undone, even if the rest fails.
      last = { before: new Map(), status, asked: get("libraryAsked") };
      const { before } = last;
      await write(new Map([...chosen.keys()].map((id) => [id, status])), (ids) => {
        for (const id of ids) before.set(id, chosen.get(id));
        tell(before.size, chosen.size);
      });
      set("libraryAsked", "done");
      return before.size;
    });

  const undo = () =>
    alone(async () => {
      if (!last) return 0;
      const { before, status, asked } = last;
      // What was changed since then stays as it is.
      const back = new Map([...before].filter(([id]) => library.statusOf(id) === status));
      let n = 0;
      await write(back, (ids) => (n += ids.length));
      last = null;
      if (asked) set("libraryAsked", asked);
      return n;
    });

  // ---- the question after the first start ----
  // How many papers it is about, or null if there is nothing to ask.
  async function question() {
    if (get("libraryAsked") === "done") return null;
    const unread = (await papersIn(home())).filter((p) => p.status === "new");
    return unread.length < FEW ? null : { unread: unread.length, opened: unread.filter((p) => p.wasOpened()).length };
  }

  async function answer(which) {
    if (which === "none") return void set("libraryAsked", "done");
    return mark({ place: home(), which, status: "Read" });
  }

  return {
    home,
    places,
    statuses: library.statuses,
    count,
    mark,
    undo,
    last: () => last && { count: last.before.size, status: last.status },
    question,
    answer,
  };
}
