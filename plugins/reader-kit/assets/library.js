"use strict";
// The library behind the panel: what is noted about the papers, how many there
// are of each kind, the list of Zotero that follows a choice, and the changes to
// papers. How the notes are written into an entry is in marks.js.
const sayLibrary = (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en);
const PALETTE = ["blue", "green", "orange", "purple", "red", "yellow", "gray"];
const STATUSES = {
  new: ["未读", "Unread", "gray"],
  "In Progress": ["在读", "Reading", "blue"],
  Read: ["已读", "Read", "green"],
  // Zotero Reading List has these as well.
  "To Read": ["想读", "To read", "orange"],
  "Not Reading": ["不读了", "Not reading", "red"],
};
const OWN_KEYS = ["status", "rating", "tags", "remark", "affiliation"];
const DEFAULT_PROPS = [
  { id: "status", type: "select", options: ["new", "In Progress", "Read"].map((id) => ({ id, fixed: true })) },
  { id: "rating", type: "rating" },
  { id: "tags", type: "multi", zotero: true },
  { id: "remark", type: "text" },
];
const PROP_NAMES = { status: ["状态", "Status"], rating: ["评级", "Rating"], tags: ["标签", "Tags"], remark: ["批注", "Remark"] };
const FIELDS = {
  authors: ["作者", "Authors", true],
  affiliation: ["第一单位", "Institution", true],
  venue: ["出版", "Published in", true],
  date: ["年份", "Year", true],
  DOI: ["DOI", "DOI", true],
  collections: ["文件夹", "Collections", true],
  publisher: ["出版社", "Publisher"],
  volume: ["卷", "Volume"],
  issue: ["期", "Issue"],
  pages: ["页码", "Pages"],
  language: ["语言", "Language"],
  url: ["网址", "URL"],
  citationKey: ["引用键", "Citation key"],
  dateAdded: ["加入时间", "Added"],
};
const BLOCKS = { place: ["接着读", "Continue reading"], folders: ["文件夹", "Collections"], abstract: ["摘要", "Abstract"], file: ["文件", "File"] };
// Where a paper came out is another field for each kind of entry.
const VENUES = {
  journalArticle: ["publicationTitle"],
  conferencePaper: ["proceedingsTitle", "conferenceName", "publisher"],
  preprint: ["repository"],
  bookSection: ["bookTitle", "publisher"],
  book: ["publisher"],
  thesis: ["university"],
  report: ["institution"],
};
const OPENALEX = "https://api.openalex.org/works/doi:";

function createLibrary({ views, marks, bulk: { createBulk }, firstpage, store, get, set, papers, translate, isOn, changed, problem }) {
  const say = sayLibrary;
  const index = new Map(); // library -> Map(id of an entry -> its values)
  const loading = new Map(); // library -> promise
  const states = new Map(); // view of the library -> { filters, table, rows, text, … }
  const found = new Map(); // key -> { type, values }, properties met in entries
  const below = new Map(); // collection -> ids of the entries in and below it
  let statuses = null; // what the column with the status needs of setup()
  let undo = null;
  let observer = null;
  let prefObservers = [];
  let columns = [];
  const run = async (action) => {
    try {
      return await action();
    } catch (e) {
      problem(e);
    }
  };

  // ---- what the panel shows ----
  function readSetup() {
    try {
      return JSON.parse(get("libraryPanel") || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  const optionName = (prop, { id, name }) => name || (prop.id === "status" && STATUSES[id] ? say(...STATUSES[id]) : id);
  const optionColor = (prop, { id, color }, i) => color || (prop.id === "status" && STATUSES[id]?.[2]) || PALETTE[i % PALETTE.length];

  // The saved arrangement, and after it what is new: a part that came with an
  // update, or a property that another computer has written into an entry.
  function setup() {
    const saved = readSetup();
    const props = [...(saved.props || [])];
    for (const prop of DEFAULT_PROPS) if (!props.some((p) => p.id === prop.id)) props.push(prop);
    for (const [id, { type }] of found) if (!props.some((p) => p.id === id)) props.push({ id, type });
    const complete = (list = [], all) => {
      const known = list.filter(({ id }) => Object.hasOwn(all, id));
      const missing = Object.keys(all).filter((id) => !known.some((e) => e.id === id));
      return [...known, ...missing.map((id) => ({ id, shown: all === BLOCKS || !!all[id][2] }))].map((e) => ({ ...e, name: say(...all[e.id]) }));
    };
    return {
      props: props.map((p) => {
        const usual = DEFAULT_PROPS.find((d) => d.id === p.id);
        const prop = { ...usual, shown: true, ...p, name: p.name || (usual ? say(...PROP_NAMES[p.id]) : p.id), options: [] };
        if (prop.type !== "select" && prop.type !== "multi") return prop;
        const options = [...(p.options || usual?.options || [])];
        for (const o of usual?.options || []) if (!options.some((x) => x.id === o.id)) options.push(o);
        for (const value of found.get(p.id)?.values || []) if (!options.some((o) => o.id === value)) options.push({ id: value });
        prop.options = options.map((o, i) => ({ id: o.id, fixed: !!o.fixed, name: optionName(prop, o), color: optionColor(prop, o, i) }));
        return prop;
      }),
      fields: complete(saved.fields, FIELDS),
      blocks: complete(saved.blocks, BLOCKS),
    };
  }

  function saveSetup({ props, fields, blocks }) {
    statuses = null;
    const short = ({ id, shown }) => ({ id, shown });
    const own = (prop, o) => ({ id: o.id, ...(o.fixed && { fixed: true }), ...(o.name !== optionName(prop, { id: o.id }) && { name: o.name }), color: o.color });
    set(
      "libraryPanel",
      JSON.stringify({
        props: props.map((p) => ({ id: p.id, type: p.type, shown: p.shown, ...(p.zotero ? { zotero: true } : { options: p.options.map((o) => own(p, o)) }), ...(PROP_NAMES[p.id] && p.name !== say(...PROP_NAMES[p.id]) && { name: p.name }) })),
        fields: fields.map(short),
        blocks: blocks.map(short),
      }),
    );
  }

  // ---- the index ----
  // The lines with the properties: in Extra, or in the note of a file on its own.
  const readLines = (item) => (item.isRegularItem() ? item.getField("extra") : marks.linesInNote(item.getNote()));
  const writeLines = (item, lines) => (item.isRegularItem() ? item.setField("extra", lines) : item.setNote(marks.noteWithLines(item.getNote(), lines)));
  const setMark = (item, key, type, value) => writeLines(item, marks.writeMark(readLines(item), key, type, value));

  function valuesOf(item) {
    const values = { status: "new", tags: [] };
    if (item.isRegularItem() || isPaper(item))
      for (const [key, { type, value }] of Object.entries(marks.readMarks(readLines(item)))) {
        values[key] = value;
        if (key === "status") {
          if (value === "New") values.status = "new";
          else if (!STATUSES[value]?.length || /^(To Read|Not Reading)$/.test(value)) meet("status", "select", [value]);
        } else if (!OWN_KEYS.includes(key)) meet(key, type, type === "select" ? [value] : type === "multi" ? value : []);
      }
    const automatic = Zotero.Prefs.get("tagSelector.showAutomatic") !== false;
    values.tags = item.getTags().filter((t) => automatic || t.type !== 1).map((t) => t.tag);
    return values;
  }
  function meet(key, type, values) {
    const known = found.get(key) || { type, values: new Set() };
    const size = known.values.size;
    for (const v of values) known.values.add(v);
    if (!found.has(key) || known.values.size > size) statuses = null;
    found.set(key, known);
  }
  // An entry, or a file on its own that can be read here.
  const isFile = (item) => item.isPDFAttachment() || item.isEPUBAttachment() || item.isSnapshotAttachment();
  const isPaper = (item) => !!item && !item.deleted && !item.isFeedItem && item.isTopLevelItem() && (item.isRegularItem() || isFile(item));

  function load(libraryID) {
    if (!loading.has(libraryID)) {
      loading.set(
        libraryID,
        (async () => {
          const library = Zotero.Libraries.get(libraryID);
          if (!library.getDataLoaded("item")) await library.waitForDataLoad("item");
          const map = new Map();
          index.set(libraryID, map);
          const items = await Zotero.Items.getAll(libraryID, true);
          for (const item of items) if (!item.isRegularItem() && isPaper(item)) await item.loadDataType("note");
          for (const [i, item] of items.entries()) {
            if (isPaper(item)) map.set(item.id, valuesOf(item));
            if (i % 2000 === 1999) await Zotero.Promise.delay(0);
          }
          return map;
        })(),
      );
      loading.get(libraryID).catch(() => loading.delete(libraryID));
    }
    return loading.get(libraryID);
  }

  function renew(id) {
    const item = Zotero.Items.get(id);
    if (!item) {
      for (const map of index.values()) map.delete(id);
      return;
    }
    const map = index.get(item.libraryID);
    if (!map) return;
    if (isPaper(item)) map.set(id, valuesOf(item));
    else map.delete(id);
  }

  // ---- where Zotero is ----
  // Null where the pane of Zotero has something of its own to do: the bin, feeds
  // and duplicates.
  function scopeOf(view) {
    const rows = view?.getCollectionTreeRows() || [];
    if (!rows.length || rows.some((r) => r.isTrash() || r.isFeedsOrFeed() || r.isDuplicates() || r.isShare?.() || r.isBucket?.())) return null;
    const [first] = rows;
    const one = rows.length === 1;
    return {
      rows,
      libraries: [...new Set(rows.map((r) => r.ref.libraryID))],
      libraryID: first.ref.libraryID,
      isAll: rows.every((r) => r.isLibrary(true)),
      collection: one && first.isCollection() ? first.ref : null,
      name: one ? first.getName() : say(`${rows.length} 个文件夹`, `${rows.length} collections`),
    };
  }

  // The papers in the view that is chosen on the left, whatever is filtered.
  async function valuesIn(scope) {
    const maps = await Promise.all(scope.libraries.map(load));
    if (scope.isAll) return new Map(maps.flatMap((m) => [...m]));
    const all = new Map();
    for (const row of scope.rows)
      for (const id of await row.getSearchResults(false, { unfiltered: true })) {
        const map = index.get(row.ref.libraryID);
        const top = map.has(id) ? id : Zotero.Items.get(id)?.topLevelItem?.id;
        if (map.has(top)) all.set(top, map.get(top));
      }
    return all;
  }

  // ---- collections within collections ----
  function idsBelow(collection, seen = new Set()) {
    if (below.has(collection.id)) return below.get(collection.id);
    const ids = new Set(collection.getChildItems(true));
    if (!seen.has(collection.id)) {
      seen.add(collection.id);
      for (const child of collection.getChildCollections()) for (const id of idsBelow(child, seen)) ids.add(id);
    }
    below.set(collection.id, ids);
    return ids;
  }
  function pathOf(collection) {
    const path = [];
    for (let c = collection; c && path.length < 30; c = c.parentID ? Zotero.Collections.get(c.parentID) : null) path.unshift({ id: c.id, name: c.name });
    return path;
  }
  // The next level down, each with everything that is below it.
  function foldersIn(scope) {
    const map = index.get(scope.libraryID);
    const list = scope.collection ? scope.collection.getChildCollections() : scope.isAll && scope.libraries.length === 1 ? Zotero.Collections.getByLibrary(scope.libraryID) : [];
    return list
      .map((c) => {
        let [total, read, reading] = [0, 0, 0];
        for (const id of idsBelow(c)) {
          const status = map.get(id)?.status;
          if (!status) continue;
          total++;
          if (status === "Read") read++;
          else if (status === "In Progress") reading++;
        }
        return { id: c.id, name: c.name, total, read, reading, deeper: c.getChildCollections(true).length };
      })
      .sort((a, b) => Zotero.localeCompare(a.name, b.name));
  }

  // ---- the state of what is chosen ----
  function stateOf(view) {
    if (!states.has(view)) states.set(view, { view, filters: {}, table: "", rows: [], text: "", job: Promise.resolve(), lastFolder: null });
    return states.get(view);
  }
  const isFiltered = (filters) => Object.values(filters).some((f) => (Array.isArray(f) ? f.length : f));
  const colorOf = (libraryID, tag) => Zotero.Tags.getColor(libraryID, tag)?.color || "";

  async function overview(view) {
    const scope = scopeOf(view);
    if (!scope) return null;
    const state = stateOf(view);
    const all = await valuesIn(scope);
    const { props, blocks } = setup();
    const list = [...all.values()];
    const { shown, counts } = marks.countChoices(list, props, state.filters);
    const usual = isFiltered(state.filters) ? marks.countChoices(list, props, {}).counts : counts;
    for (const prop of props) {
      if (!prop.zotero) continue;
      const names = Object.keys(usual[prop.id]).sort((a, b) => usual[prop.id][b] - usual[prop.id][a] || Zotero.localeCompare(a, b));
      const colors = Zotero.Tags.getColors(scope.libraryID);
      // Tags with a colour are the ones someone has picked out.
      prop.options = [...names.filter((n) => colors.has(n)), ...names.filter((n) => !colors.has(n))].slice(0, 400).map((name) => ({ id: name, name, color: colors.get(name)?.color || "" }));
    }
    if (scope.collection) state.lastFolder = scope.collection.id;
    const isHome = scope.libraries.length === 1 && scope.libraryID === Zotero.Libraries.userLibraryID;
    const last = state.lastFolder && Zotero.Collections.get(state.lastFolder);
    const collection = scope.collection;
    return {
      props,
      blocks,
      filters: state.filters,
      total: all.size,
      shown,
      counts,
      isAll: scope.isAll,
      name: scope.name,
      path: collection ? [{ id: 0, name: Zotero.Libraries.getName(scope.libraryID) }, ...pathOf(collection)] : [],
      folders: foldersIn(scope),
      hasDeeper: !!collection?.getChildCollections(true).length,
      deeper: !!Zotero.Prefs.get("recursiveCollections"),
      lastFolder: last && !last.deleted && scope.isAll && last.libraryID === scope.libraryID ? last.name : "",
      reading: await readingNow(all),
      question: isHome ? await bulk.question() : null,
    };
  }

  // The papers that are being read, the one of today first.
  async function readingNow(all) {
    const list = [];
    for (const [id, { status }] of all) {
      if (status !== "In Progress") continue;
      const item = Zotero.Items.get(id);
      const files = item.isRegularItem() ? Zotero.Items.get(item.getAttachments()) : [item];
      const read = Math.max(0, ...files.map((a) => a.attachmentLastRead || 0));
      list.push({ item, read });
    }
    list.sort((a, b) => b.read - a.read || b.item.id - a.item.id);
    return Promise.all(list.slice(0, 2).map(async ({ item }) => ({ id: item.id, title: item.getDisplayTitle(), ...(await placeIn(await fileOf(item))) })));
  }

  // ---- the list of Zotero ----
  // It gets the matching papers through the filter that its own advanced search
  // uses. The words in the search field go along, because Zotero leaves them out
  // while such a filter is set.
  const isMine = (state, row) => !!state.table && Object.values(row.advancedSearch?.conditions || {}).some((c) => c.condition === "tempTable" && c.value === state.table);

  function applyFilter(view) {
    const state = stateOf(view);
    state.job = state.job.then(() => run(() => applyNow(state)));
    return state.job;
  }
  const drop = (table) => table && Zotero.DB.queryAsync(`DROP TABLE IF EXISTS ${table}`, false, { noCache: true }).catch(Zotero.logError);
  async function applyNow(state) {
    const list = state.view.itemsView;
    const old = state.table;
    if (!list) return;
    const scope = scopeOf(state.view);
    const { text, mode, query } = views.typedIn(state.view);
    if (!isFiltered(state.filters) || !scope) {
      state.table = "";
      state.rows = [];
      if (old && list.collectionTreeRows.some((row) => isMine({ table: old }, row))) await list.setFilter("advanced-search", query?.() || null);
      return drop(old);
    }
    const { props } = setup();
    let ids = [];
    for (const map of await Promise.all(scope.libraries.map(load))) for (const [id, values] of map) if (marks.fits(values, props, state.filters)) ids.push(id);
    if (query) {
      const hits = new Set((await Promise.all(scope.libraries.map((id) => query(id).search()))).flat());
      ids = ids.filter((id) => hits.has(id));
    }
    const table = await Zotero.Search.idsToTempTable(ids, { idColumn: "id" });
    const search = new Zotero.Search();
    search.libraryID = scope.libraryID;
    search.addCondition("tempTable", "is", table);
    if (text && !query) search.addCondition("quicksearch-" + mode, "contains", text);
    Object.assign(state, { table, text, rows: list.collectionTreeRows });
    state.busy = true;
    try {
      await list.setFilter("advanced-search", search);
    } finally {
      state.busy = false;
    }
    drop(old);
  }

  // After every refresh of the list: another folder needs the filter again, new
  // words in the search field too. If the same folder has lost it, Zotero wants
  // to show something that the filter hides, and the filter goes.
  function onRefresh(state) {
    if (!state.table || state.busy || state.searching) return;
    const rows = state.view.itemsView.collectionTreeRows;
    const isSame = rows.length === state.rows.length && rows.every((r) => state.rows.includes(r));
    if (!isSame) return void applyFilter(state.view);
    if (!rows.every((r) => isMine(state, r))) {
      state.filters = {};
      state.table = "";
      changed(state.view);
    } else if (views.typedIn(state.view).text !== state.text) applyFilter(state.view);
  }

  // Zotero follows the search field in up to two steps, and a query in it drives
  // out the filter. Afterwards the filter goes along with what is typed now.
  function watchSearch(state) {
    const { view } = state;
    const { search } = view;
    const own = async function (...args) {
      state.searching = (state.searching || 0) + 1;
      try {
        return await search.apply(this, args);
      } finally {
        if (!--state.searching && state.table) applyFilter(view);
      }
    };
    view.search = own;
    return () => view.search === own && (view.search = search);
  }

  function setFilter(view, id, value) {
    const state = stateOf(view);
    if (id === undefined) state.filters = {};
    else if (Array.isArray(state.filters[id]) || typeof value === "string") {
      const list = state.filters[id] || [];
      state.filters[id] = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    } else state.filters[id] = value;
    applyFilter(view);
    return overview(view);
  }

  // ---- one paper or several ----
  // What the panel shows for a selection, or null if the pane of Zotero is needed.
  function selectionIn(view) {
    if (!view?.itemsView || !scopeOf(view)) return null;
    const list = view.itemsView.getSelectedItems();
    if (list.some((i) => !(i instanceof Zotero.Item) || i.isNote() || i.isAnnotation() || i.deleted)) return null;
    // A file below its entry stands for the entry.
    const items = [...new Set(list.map((i) => i.parentItem || i))];
    return { items: items.length > 1 ? items.filter(isPaper) : items };
  }

  async function fileOf(item) {
    if (item.isAttachment()) return item.isFileAttachment() ? item : null;
    const best = await item.getBestAttachment();
    return best && best.isFileAttachment() ? best : null;
  }
  const keyOf = (item) => item.libraryID + "/" + item.key;

  // How far it was read. Reading Mode has a place of its own, see resume.js.
  async function placeIn(file) {
    if (!file) return { page: 0, pages: 0 };
    const own = (await store.readPlace(keyOf(file))) && (await store.readProgress(keyOf(file)));
    if (own) return { page: own.page + 1, pages: own.pages };
    const last = file.isPDFAttachment() ? file.getAttachmentLastPageIndex() : null;
    const { total } = (await Zotero.FullText.getPages(file.id)) || {};
    return { page: file.attachmentLastRead && Number.isInteger(last) ? last + 1 : 0, pages: total || 0 };
  }

  const nameOfAuthor = ({ firstName, lastName, fieldMode }) => (fieldMode === 1 ? lastName : /[\u3400-\u9FFF]/.test(lastName + firstName) ? lastName + firstName : `${firstName} ${lastName}`.trim());
  const isValid = (item, field) => {
    const id = Zotero.ItemFields.getID(field);
    return !!id && Zotero.ItemFields.isValidForType(id, item.itemTypeID);
  };
  // The field that says where this paper came out: one that is filled in, or the first.
  function venueField(item) {
    const list = [...(VENUES[Zotero.ItemTypes.getName(item.itemTypeID)] || []), "publicationTitle", "publisher"].filter((f) => isValid(item, f));
    return list.find((f) => item.getField(f)) || list[0] || "";
  }

  const shortNames = (names) => (names.length > 3 ? names.slice(0, 3).join(say("、", ", ")) + say(` 等 ${names.length} 人`, ` and ${names.length - 3} more`) : names.join(say("、", ", ")));
  const personOf = (name, creatorTypeID) => {
    const at = name.lastIndexOf(" ");
    return at < 0 ? { lastName: name, firstName: "", fieldMode: 1, creatorTypeID } : { firstName: name.slice(0, at).trim(), lastName: name.slice(at + 1), fieldMode: 0, creatorTypeID };
  };

  // { id, name, text, brief, fixed } or null if this kind of entry does not have it.
  function factOf(item, { id, name }) {
    const fact = (text, brief = text, more = {}) => ({ id, name, text, brief, ...more });
    if (id === "authors") {
      const primary = Zotero.CreatorTypes.getPrimaryIDForType(item.itemTypeID);
      const names = item.getCreators().filter((c) => c.creatorTypeID === primary).map(nameOfAuthor);
      return fact(names.join("\n"), shortNames(names), { long: true });
    }
    if (id === "affiliation") return fact(marks.readMarks(item.getField("extra")).affiliation?.value || "", undefined, { canFind: true });
    if (id === "collections") return { id, name, fixed: true, paths: item.getCollections().map((c) => Zotero.Collections.get(c)).filter((c) => c && !c.deleted).map((c) => ({ id: c.id, names: pathOf(c).map((p) => p.name) })) };
    if (id === "dateAdded") return fact(Zotero.Date.sqlToDate(item.dateAdded, true).toLocaleDateString(Zotero.locale), undefined, { fixed: true });
    const field = id === "venue" ? venueField(item) : id;
    if (!field || !isValid(item, field)) return null;
    const text = item.getField(field, false, true);
    if (id !== "date") return fact(text);
    const plain = Zotero.Date.multipartToStr(text);
    return fact(plain, item.getField("year") || plain);
  }

  async function describe(items) {
    const { props, fields, blocks } = setup();
    const [item] = items;
    const isEntry = item.isRegularItem();
    await Promise.all(items.filter((i) => i.isAttachment()).map((i) => i.loadDataType("note")));
    const usable = items.every(isPaper) ? props : props.filter((p) => p.zotero);
    const values = items.map(valuesOf);
    const answer = {
      ids: items.map((i) => i.id),
      props: usable.map((p) => (p.zotero ? { ...p, options: [...new Set(values.flatMap((v) => v.tags))].map((t) => ({ id: t, name: t, color: colorOf(item.libraryID, t) })) } : p)),
      blocks,
      values: Object.fromEntries(usable.map((p) => [p.id, marks.commonValue(values, p)])),
      editable: items.every((i) => i.isEditable()),
      title: item.getDisplayTitle(),
    };
    const files = items.filter((i) => i.isAttachment() && isPaper(i)).length;
    if (items.length > 1) return { ...answer, files, titles: items.slice(0, 4).map((i) => i.getDisplayTitle()) };
    const file = await fileOf(item);
    let size = 0;
    let missing = false;
    if (file) {
      const path = await file.getFilePathAsync();
      missing = !path;
      if (path) size = (await IOUtils.stat(path).catch(() => ({}))).size || 0;
    }
    return {
      ...answer,
      isEntry,
      facts: isEntry ? fields.filter((f) => f.shown).map((f) => factOf(item, f)).filter(Boolean) : files ? factsOfFile(item) : [],
      // What the file says comes a moment later, see "library.firstpage".
      isFile: files > 0 && item.isPDFAttachment(),
      abstract: isEntry && isValid(item, "abstractNote") ? item.getField("abstractNote") : "",
      file: file && { id: file.id, name: file.attachmentFilename || file.getDisplayTitle(), size, missing, linked: file.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINKED_FILE },
      canFindFile: !file && isEntry && Zotero.Attachments.canFindFileForItem(item),
      canRecognize: !isEntry && Zotero.RecognizeDocument.canRecognize(item),
      ...(await placeIn(file)),
    };
  }

  // Every tag of the library, for choosing one.
  async function allTags(ids) {
    const { libraryID } = Zotero.Items.get(ids[0]);
    const counts = new Map();
    for (const { tags } of (await load(libraryID)).values()) for (const t of tags) counts.set(t, (counts.get(t) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || Zotero.localeCompare(a[0], b[0])).map(([name]) => ({ id: name, name, color: colorOf(libraryID, name) }));
  }

  // ---- files without an entry ----
  const read = new Map(); // id of a file -> what its first page says
  function firstPage(file) {
    if (!read.has(file.id)) {
      const job = (async () => {
        if (!file.isPDFAttachment() || !(await file.getFilePathAsync())) return null;
        const [{ paragraphs }, data] = await Promise.all([papers.load(file), Zotero.PDFWorker.getRecognizerData(file.id, true)]);
        const words = [];
        const walk = (part) => {
          if (!Array.isArray(part)) return;
          if (part.length > 10 && typeof part.at(-1) === "string") words.push(part);
          else part.forEach(walk);
        };
        walk(data.pages[0]);
        return firstpage.readFirstPage({
          paragraphs: paragraphs.filter((p) => p.page <= 1).slice(0, 60),
          words,
          height: Number(data.pages[0]?.[1]) || 800,
          created: String(data.metadata?.CreationDate || ""),
          metaTitle: String(data.metadata?.Title || ""),
          capitalize: (title) => Zotero.Utilities.capitalizeTitle(title.toLowerCase(), true),
        });
      })();
      read.set(file.id, job);
      if (read.size > 60) read.delete(read.keys().next().value);
      job.catch(() => read.delete(file.id));
    }
    return read.get(file.id);
  }

  // The same rows as for an entry, with what the file itself says.
  function factsOfFile(file, page) {
    return setup()
      .fields.filter((f) => f.shown)
      .map((field) => {
        const { id, name } = field;
        if (id === "collections" || id === "dateAdded") return factOf(file, field);
        const fact = (text, brief = text, more = {}) => ({ id, name, text, brief, ...more });
        if (!page) return /^(authors|affiliation|venue|date|DOI)$/.test(id) ? fact("", "", { waiting: page === undefined, long: id === "authors" }) : null;
        if (id === "authors") return { ...fact(page.authors.join("\n"), shortNames(page.authors), { long: true }), ...(page.anonymous && { empty: say("匿名投稿，没有写作者", "Anonymous, no authors given") }) };
        if (id === "venue") return fact(page.venue && page.venue + (page.review ? say("（审稿中）", " (under review)") : ""));
        if (id === "date") return fact(page.date, page.date.slice(0, 4));
        if (id === "affiliation" || id === "DOI") return fact(page[id]);
        return null;
      })
      .filter(Boolean);
  }

  const SERVER = /^(arXiv|bioRxiv|medRxiv|ChemRxiv|PsyArXiv|SSRN)$/i;
  // Makes an entry from what the file says and puts the file below it.
  async function makeEntries(ids) {
    const files = pick(ids).filter((i) => i.isAttachment() && isPaper(i));
    const made = [];
    for (const file of files) {
      const page = await firstPage(file).catch(() => null);
      const before = { file, lines: marks.linesInNote(file.getNote()), tags: file.getTags(), collections: file.getCollections() };
      const isMeeting = !!page?.venue && !SERVER.test(page.venue);
      const entry = new Zotero.Item(isMeeting ? "conferencePaper" : "preprint");
      entry.libraryID = file.libraryID;
      entry.setField("title", page?.title || file.getDisplayTitle().replace(/\.pdf$/i, ""));
      if (page) {
        if (page.venue) entry.setField(isMeeting ? "conferenceName" : "repository", page.venue + (page.review ? " (under review)" : ""));
        for (const [field, text] of [["date", page.date], ["DOI", page.DOI], ["abstractNote", page.abstract]]) if (text && isValid(entry, field)) entry.setField(field, text);
        entry.setCreators(page.authors.map((name) => personOf(name, Zotero.CreatorTypes.getPrimaryIDForType(entry.itemTypeID))));
        if (page.affiliation) setMark(entry, "affiliation", "text", page.affiliation);
      }
      entry.setCollections(before.collections);
      await Zotero.DB.executeTransaction(async () => {
        await entry.save({ skipSelect: true });
        file.parentID = entry.id;
        await file.save({ skipSelect: true });
      });
      await handOver(file);
      renew(entry.id);
      renew(file.id);
      made.push({ ...before, entry });
    }
    undo = async () => {
      for (const { file, entry, lines, tags, collections } of made) {
        await Zotero.DB.executeTransaction(async () => {
          // Only what is on its own can be in a collection.
          file.parentID = false;
          await file.save({ skipSelect: true });
          file.setCollections(collections);
          file.setNote(marks.noteWithLines(file.getNote(), lines));
          file.setTags(tags);
          await file.save({ skipSelect: true });
        });
        await entry.eraseTx();
        renew(file.id);
      }
      return made.map(({ file }) => file.id);
    };
    return made.map(({ entry }) => entry);
  }

  // ---- changes ----
  const pick = (ids) => Zotero.Items.get(ids).filter((i) => i && !i.deleted && i.isEditable());
  async function saveAll(items, change, options = {}) {
    await Zotero.DB.executeTransaction(async () => {
      for (const item of items) {
        change(item);
        await item.save({ skipSelect: true, ...options });
        // Before Zotero draws the list again.
        renew(item.id);
      }
    });
  }
  const writeValue = (item, prop, value) => {
    if (prop.zotero) {
      const old = item.getTags();
      const wanted = value || [];
      // A tag that stays keeps its kind, those that are not shown stay as well.
      const shown = valuesOf(item).tags;
      item.setTags([...old.filter((t) => wanted.includes(t.tag) || !shown.includes(t.tag)), ...wanted.filter((v) => !old.some((t) => t.tag === v)).map((tag) => ({ tag }))]);
    } else setMark(item, prop.id, prop.type, prop.id === "status" && value === "new" ? undefined : value);
  };

  // One status for many papers, see bulk.js.
  const statusProp = () => setup().props.find((p) => p.id === "status");
  const bulk = createBulk({
    get,
    set,
    library: {
      load,
      idsBelow,
      statuses: () => statusProp().options,
      statusOf: (id) => index.get(Zotero.Items.get(id)?.libraryID)?.get(id)?.status,
      // Returns the ids of those that could be changed.
      async mark(ids, wanted, options) {
        const items = pick(ids).filter(isPaper);
        const prop = statusProp();
        await saveAll(items, (item) => writeValue(item, prop, wanted(item.id)), options);
        return items.map((i) => i.id);
      },
    },
  });

  // `value` sets, `add` and `drop` change one of several choices.
  async function change({ ids, prop: id, value, add, drop }) {
    const prop = setup().props.find((p) => p.id === id);
    const items = pick(ids).filter((i) => prop.zotero || isPaper(i));
    if (!prop || !items.length) return null;
    const before = new Map(items.map((i) => [i.id, valuesOf(i)[id]]));
    const clean = (v) => (typeof v === "string" && prop.type !== "text" ? (prop.zotero ? v.trim() : marks.cleanName(v)) : v);
    const next = (old = []) => (add !== undefined ? [...new Set([...old, clean(add)])] : drop !== undefined ? old.filter((v) => v !== drop) : value === null ? undefined : clean(value));
    await saveAll(items, (item) => writeValue(item, prop, next(before.get(item.id))));
    undo = () => saveAll(pick([...before.keys()]), (item) => writeValue(item, prop, before.get(item.id)));
    return describe(Zotero.Items.get(ids));
  }

  async function saveFact({ id, field, text }) {
    let [item] = pick([id]);
    if (!item) return null;
    // A file cannot hold it, so it gets its entry first.
    const isNew = item.isAttachment();
    if (isNew) [item] = await makeEntries([id]);
    if (!item) return null;
    const back = undo;
    const words = text.trim();
    if (field === "authors") {
      const type = Zotero.CreatorTypes.getPrimaryIDForType(item.itemTypeID);
      const old = item.getCreators();
      const isAuthor = (c) => c.creatorTypeID === type;
      const names = words.split(/\s*[\n;；]\s*/).filter(Boolean);
      const people = names.map((name) => {
        return old.find((c) => isAuthor(c) && nameOfAuthor(c) === name) || personOf(name, type);
      });
      await saveAll([item], () => item.setCreators([...people, ...old.filter((c) => !isAuthor(c))]));
    } else if (field === "affiliation") await saveAll([item], () => setMark(item, "affiliation", "text", words));
    else {
      const name = field === "venue" ? venueField(item) : field;
      if (Object.hasOwn(FIELDS, field) && name && isValid(item, name)) await saveAll([item], () => item.setField(name, words));
    }
    if (isNew) undo = back;
    return { ...(await describe([item])), made: isNew ? 1 : 0 };
  }

  // Asks OpenAlex with the DOI, then looks at the first page of the paper.
  async function findAffiliation({ id }) {
    const [item] = pick([id]);
    if (!item) return null;
    const arXiv = `${item.getField("extra")} ${isValid(item, "archiveID") ? item.getField("archiveID") : ""} ${item.getField("url")}`.match(/arxiv(?:\.org\/(?:abs|pdf)\/|:\s*)(\d{4}\.\d{4,5})/i)?.[1];
    const doi = (isValid(item, "DOI") && item.getField("DOI")) || (arXiv ? "10.48550/arXiv." + arXiv : "");
    let name = "";
    if (doi)
      try {
        const { response } = await Zotero.HTTP.request("GET", `${OPENALEX}${encodeURIComponent(doi)}?select=authorships`, { responseType: "json", timeout: 12000, successCodes: [200] });
        const first = response?.authorships?.[0];
        const written = first?.raw_affiliation_strings?.[0] || "";
        name = written && written.length < 60 && !written.includes(",") ? written : (first?.institutions?.[0]?.display_name || "").replace(/ \([^()]+\)$/, "");
      } catch (e) {
        Zotero.debug(`Reader Kit: OpenAlex: ${e}`);
      }
    const file = !name && (await fileOf(item));
    if (file) name = (await firstPage(file).catch(() => null))?.affiliation || "";
    return name ? saveFact({ id, field: "affiliation", text: name }) : { nothing: true };
  }

  // ---- the file ----
  async function rename({ id }) {
    const file = Zotero.Items.get(id);
    const item = file.parentItem;
    if (!item || !file.isEditable()) return null;
    const old = file.attachmentFilename;
    const ending = old.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] || "";
    const name = Zotero.Attachments.getFileBaseNameFromItem(item) + ending;
    if (name === old) return { same: true };
    const done = await file.renameAttachmentFile(name, { overwrite: false, unique: true });
    if (done !== true) throw new Error(say("文件没有改名，它可能正被别的程序使用。", "The file was not renamed. Another program may be using it."));
    undo = () => file.renameAttachmentFile(old, { overwrite: false, unique: false });
    return { name: file.attachmentFilename, info: await describe([item]) };
  }

  // ---- arranging ----
  async function countUses(id, option) {
    const maps = [...index.values()];
    return maps.flatMap((m) => [...m]).filter(([, v]) => (option === undefined ? v[id] !== undefined : Array.isArray(v[id]) ? v[id].includes(option) : v[id] === option)).map(([key]) => key);
  }
  // Names stand in the entries, so a new name is written into each that has the
  // old one. Entries of a library that cannot be changed keep it.
  async function arrange({ action, id, ...data }) {
    const all = setup();
    const { props } = all;
    const prop = props.find((p) => p.id === id);
    const free = (name, taken) => {
      const base = marks.cleanName(name) || say("新属性", "New property");
      let n = 1;
      let result = base;
      while (taken(result)) result = `${base} ${++n}`;
      return result;
    };
    const isTaken = (name) => OWN_KEYS.includes(name) || props.some((p) => p !== prop && p.id === name);
    let made = id;
    if (action === "order") for (const part of ["props", "fields", "blocks"]) data[part] && all[part].sort((a, b) => data[part].indexOf(a.id) - data[part].indexOf(b.id));
    if (action === "show") for (const entry of [...props, ...all.fields, ...all.blocks]) if (entry.id === id && all[data.part].includes(entry)) entry.shown = !!data.shown;
    if (action === "add") {
      made = free(data.name || "", isTaken);
      const options = data.type === "select" || data.type === "multi" ? [say("选项一", "Choice 1"), say("选项二", "Choice 2")].map((name, i) => ({ id: name, name, color: PALETTE[i] })) : [];
      props.push({ id: made, name: made, type: data.type, shown: true, options });
    }
    if (action === "rename" && prop) {
      if (PROP_NAMES[prop.id]) prop.name = data.name.trim() || say(...PROP_NAMES[prop.id]);
      else if (marks.cleanName(data.name) && marks.cleanName(data.name) !== prop.id) {
        made = free(data.name, isTaken);
        await saveAll(pick(await countUses(prop.id)), (item) => {
          const lines = readLines(item);
          writeLines(item, marks.writeMark(marks.writeMark(lines, prop.id, prop.type, undefined), made, prop.type, marks.readMarks(lines)[prop.id]?.value));
        });
        found.delete(prop.id);
        Object.assign(prop, { id: made, name: made });
      }
    }
    if (action === "remove" && prop && !OWN_KEYS.includes(prop.id)) {
      await saveAll(pick(await countUses(prop.id)), (item) => setMark(item, prop.id, prop.type, undefined));
      found.delete(prop.id);
      props.splice(props.indexOf(prop), 1);
    }
    if (prop && !prop.zotero && /^option/.test(action)) {
      const option = prop.options.find((o) => o.id === data.option);
      const taken = (name) => prop.options.some((o) => o !== option && (o.id === name || o.name === name));
      const replace = async (name) => {
        await saveAll(pick(await countUses(prop.id, option.id)), (item) => {
          const old = valuesOf(item)[prop.id];
          writeValue(item, prop, Array.isArray(old) ? old.map((v) => (v === option.id ? name : v)).filter(Boolean) : name);
        });
        found.get(prop.id)?.values.delete(option.id);
      };
      if (action === "option.add") {
        const name = free(data.name || say("新选项", "New choice"), (n) => prop.options.some((o) => o.id === n || o.name === n));
        prop.options.push({ id: name, name, color: PALETTE[prop.options.length % PALETTE.length] });
        made = name;
      }
      if (action === "option.color" && option) option.color = data.color;
      if (action === "option.rename" && option && data.name.trim()) {
        if (option.fixed) option.name = data.name.trim();
        else {
          const name = free(data.name, taken);
          if (name !== option.id) {
            await replace(name);
            Object.assign(option, { id: name, name });
          }
          made = name;
        }
      }
      if (action === "option.remove" && option && !option.fixed) {
        await replace(undefined);
        prop.options.splice(prop.options.indexOf(option), 1);
      }
    }
    saveSetup(all);
    changed();
    return { ...setup(), made };
  }

  // ---- what the page asks for ----
  function handlers(win, selected) {
    const { ZoteroPane: pane } = win;
    const view = views.currentView(win);
    return {
      "library.overview": () => overview(view),
      "library.filter": (data) => setFilter(view, data.id, data.value),
      "library.describe": async () => {
        const items = selected();
        return items.length ? { ...(await describe(items)), filtered: !!view && isFiltered(stateOf(view).filters) } : null;
      },
      "library.setup": async () => {
        await Promise.all([...index.keys()].map(load));
        return setup();
      },
      "library.answer": async (data) => ({ count: await bulk.answer(data.which) }),
      "library.unmark": bulk.undo,
      "library.arrange": arrange,
      "library.uses": async (data) => (await countUses(data.id, data.option)).length,
      "library.set": change,
      "library.fact": async (data) => {
        const next = await saveFact(data);
        if (next?.made) await pane.selectItem(next.ids[0]);
        return next;
      },
      "library.affiliation": findAffiliation,
      "library.tags": (data) => allTags(data.ids),
      "library.translate": async (data) => {
        const item = Zotero.Items.get(data.id);
        if (item.isRegularItem()) return translate(item.getField("abstractNote"), item.getDisplayTitle());
        const page = await firstPage(item);
        return translate(page.abstract, page.title);
      },
      "library.firstpage": async (data) => {
        const file = Zotero.Items.get(data.id);
        const page = await firstPage(file);
        return { facts: factsOfFile(file, page), title: page?.title || "", abstract: page?.abstract || "", anonymous: !!page?.anonymous };
      },
      "library.entries": async (data) => {
        const made = await makeEntries(data.ids);
        if (!made.length) return null;
        await pane.selectItems(made.map((i) => i.id));
        return { ...(await describe(made)), made: made.length };
      },
      "library.undo": async () => {
        const back = undo;
        undo = null;
        const ids = await back?.();
        // Entries that were made from files are gone, the files are there again.
        if (Array.isArray(ids)) await pane.selectItems(ids);
      },
      "library.folder": async (data) => {
        // From a paper in a window without a library, one is opened.
        const { collectionsView } = view || (await pane.openLibraryViewForLibrary(Zotero.Collections.get(data.id).libraryID));
        if (data.last) return collectionsView.selectCollection(stateOf(view).lastFolder);
        return data.id ? collectionsView.selectCollection(data.id) : collectionsView.selectLibrary(scopeOf(view)?.libraryID);
      },
      "library.deeper": (data) => Zotero.Prefs.set("recursiveCollections", !!data.on),
      "file.open": async (data) => {
        const file = await fileOf(Zotero.Items.get(data.id));
        if (file) await pane.viewAttachment(file.id);
      },
      "file.reveal": async (data) => {
        const path = await Zotero.Items.get(data.id).getFilePathAsync();
        if (path) await Zotero.File.reveal(path);
      },
      "file.rename": rename,
      "file.find": async (data) => {
        const file = await Zotero.Attachments.addAvailableFile(Zotero.Items.get(data.id));
        return file ? describe([Zotero.Items.get(data.id)]) : { nothing: true };
      },
      "file.recognize": () => pane.recognizeSelected(),
    };
  }

  // ---- columns of the list ----
  const drawn = new Set(); // libraries whose files were drawn again after their notes were read
  async function showFiles(libraryID) {
    if (drawn.has(libraryID)) return;
    drawn.add(libraryID);
    const map = await load(libraryID);
    const files = [...map.keys()].filter((id) => Zotero.Items.get(id)?.isAttachment());
    if (files.length) await Zotero.Notifier.trigger("refresh", "item", files);
  }

  function addColumns() {
    if (columns.length) return;
    // The note of a file is not there from the start as Extra is.
    const read = (item) => {
      if (!isPaper(item)) return null;
      const values = index.get(item.libraryID)?.get(item.id);
      if (values || item.isRegularItem()) return values || valuesOf(item);
      run(() => showFiles(item.libraryID));
      return null;
    };
    const HTML = "http://www.w3.org/1999/xhtml";
    const cell = (doc, column) => {
      const el = doc.createElementNS(HTML, "span");
      el.className = `cell ${column.className}`;
      return el;
    };
    const register = (options) => Zotero.ItemTreeManager.registerColumn({ pluginID: "reader-kit@local", enabledTreeIDs: ["main"], defaultIn: ["*"], zoteroPersist: ["width", "hidden", "sortDirection"], ...options });
    columns = [
      register({
        dataKey: "readerKitStatus",
        label: say("状态", "Status"),
        width: "84",
        minWidth: 72,
        staticWidth: true,
        // The number sorts it, the name is shown.
        dataProvider: (item) => {
          const values = read(item);
          if (!values) return "";
          statuses ||= new Map(setup().props.find((p) => p.id === "status").options.map((o, i) => [o.id, `${String(i).padStart(2, "0")}|${o.color}|${o.name}`]));
          return statuses.get(values.status) || "";
        },
        renderCell: (i, data, column, first, doc) => {
          const el = cell(doc, column);
          const [at, color, name] = (data || "").split("|");
          if (!name) return el;
          const dot = doc.createElementNS(HTML, "span");
          const tint = COLUMN_COLORS[color] || color;
          dot.style.cssText = `display:inline-block;width:8px;height:8px;margin-inline-end:6px;border-radius:50%;${at === "00" ? "box-shadow:inset 0 0 0 1.5px currentColor;opacity:.6" : `background:${tint}`}`;
          el.append(dot, name);
          return el;
        },
      }),
      register({
        dataKey: "readerKitRating",
        label: say("评级", "Rating"),
        width: "94",
        minWidth: 72,
        staticWidth: true,
        dataProvider: (item) => String(read(item)?.rating || ""),
        renderCell: (i, data, column, first, doc) => {
          const el = cell(doc, column);
          el.textContent = "★".repeat(Number(data) || 0);
          el.style.textOverflow = "clip";
          return el;
        },
      }),
    ].filter(Boolean);
  }
  function removeColumns() {
    for (const key of columns.splice(0)) Zotero.ItemTreeManager.unregisterColumn(key);
  }

  // ---- start and end ----
  let telling = null;
  const tellAll = () => {
    if (telling) return;
    telling = Zotero.Promise.delay(90).then(() => {
      telling = null;
      changed();
    });
  };
  // A file has got its entry. What was noted on the file goes there.
  async function handOver(file) {
    await file.loadDataType("note");
    const lines = marks.linesInNote(file.getNote());
    const tags = file.getTags();
    const entry = file.parentItem;
    if ((!lines && !tags.length) || !entry?.isRegularItem() || !entry.isEditable()) return;
    await saveAll([entry, file], (item) => {
      if (item === entry) {
        writeLines(entry, marks.joinLines(readLines(entry), lines));
        for (const { tag, type } of tags) entry.addTag(tag, type || 0);
      } else {
        item.setNote(marks.noteWithLines(file.getNote(), ""));
        item.setTags([]);
      }
    });
  }

  const onNotify = async (event, type, ids) => {
    if (event === "refresh") return;
    if (type === "item" || type === "item-tag") {
      for (const id of new Set(ids.map((i) => (type === "item-tag" ? Number(String(i).split("-")[0]) : i)))) {
        const item = Zotero.Items.get(id) || null;
        const wasPaper = index.get(item?.libraryID)?.has(id);
        if (item?.isAttachment() && !item.deleted) {
          if (item.isTopLevelItem()) await item.loadDataType("note");
          else if (wasPaper) await handOver(item);
        }
        renew(id);
        // The list has drawn a new file before it was known here.
        if (item?.isAttachment() && !wasPaper && index.get(item.libraryID)?.has(id)) Zotero.Notifier.trigger("refresh", "item", [id]).catch(problem);
      }
    } else {
      below.clear();
    }
    tellAll();
  };

  return {
    setup,
    bulk,
    // Whether the question about the papers that are there already waits for its
    // first time on screen.
    hasQuestion: async (view) => !get("libraryAsked") && (!view || scopeOf(view)?.libraryID === Zotero.Libraries.userLibraryID) && !!(await bulk.question()),
    selectionIn,
    scopeOf,
    fileOf,
    placeIn,
    handlers,
    describe,
    addColumns,
    removeColumns,
    // The arrangement was changed from outside.
    forget: () => (statuses = null),
    clearFilters() {
      for (const [view, state] of states) {
        if (!isFiltered(state.filters)) continue;
        state.filters = {};
        applyFilter(view);
      }
    },
    add(view) {
      const state = stateOf(view);
      const listener = () => run(() => onRefresh(state));
      view.itemsView.onRefresh.addListener(listener);
      const forgetSearch = watchSearch(state);
      state.leave = () => {
        view.itemsView?.onRefresh.removeListener(listener);
        forgetSearch();
      };
    },
    // `isGone` if Zotero takes the view away, and not the plugin leaves it.
    remove(view, isGone = false) {
      const state = states.get(view);
      states.delete(view);
      if (!state || Cu.isDeadWrapper(view)) return;
      state.leave?.();
      state.filters = {};
      if (isGone) state.job.then(() => drop(state.table));
      else if (state.table) run(() => applyNow(state));
    },
    // A paper that is open for a moment is being read, unless something else was noted.
    async opened(reader) {
      await Zotero.Promise.delay(10000);
      if (!isOn("library") || get("autoReading") === false || reader._isUninitialized) return;
      const win = reader._window || Zotero.getMainWindow();
      if (reader.tabID && win.Zotero_Tabs?.selectedID !== reader.tabID) return;
      const file = Zotero.Items.get(reader.itemID);
      const item = file?.parentItem || file;
      if (!isPaper(item) || !item.isEditable()) return;
      if (item.isAttachment()) await item.loadDataType("note");
      if (valuesOf(item).status !== "new") return;
      await saveAll([item], () => writeValue(item, statusProp(), "In Progress"), { skipDateModifiedUpdate: true });
    },
    start() {
      observer = Zotero.Notifier.registerObserver({ notify: (event, type, ids) => run(() => onNotify(event, type, ids)) }, ["item", "item-tag", "collection", "collection-item"], "reader-kit-library");
      const again = () => {
        index.clear();
        loading.clear();
        drawn.clear();
        tellAll();
      };
      prefObservers = [Zotero.Prefs.registerObserver("recursiveCollections", tellAll), Zotero.Prefs.registerObserver("tagSelector.showAutomatic", again)];
    },
    stop() {
      if (observer) Zotero.Notifier.unregisterObserver(observer);
      for (const id of prefObservers.splice(0)) Zotero.Prefs.unregisterObserver(id);
      observer = null;
      for (const view of [...states.keys()]) this.remove(view);
      removeColumns();
      index.clear();
      loading.clear();
    },
  };
}
const COLUMN_COLORS = { gray: "#8a939e", red: "#d9604f", orange: "#d98a2b", yellow: "#c9a21a", green: "#3f9d60", blue: "#4a86d8", purple: "#8a6bd6" };
