"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// A library of `n` unread papers. Every third was open before, the last two
// have a status, and paper 5 cannot be changed.
function make(n, { failAt } = {}) {
  const papers = new Map(Array.from({ length: n }, (_, i) => [i + 1, { status: "new", tags: [] }]));
  papers.get(n - 1).status = "In Progress";
  papers.get(n).status = "Read";
  const prefs = {};
  const told = [];
  let saves = 0;
  const file = (id) => ({ isFileAttachment: () => true, attachmentLastRead: id % 6 === 0 ? 1700000000 : null, getAttachmentLastPageIndex: () => (id % 6 === 3 ? 0 : null) });
  const Zotero = {
    locale: "zh-CN",
    Libraries: { userLibraryID: 1 },
    Collections: { get: (id) => (id === 7 ? { id, deleted: false } : false) },
    Items: { get: (x) => (Array.isArray(x) ? x.map(file) : { isRegularItem: () => true, getAttachments: () => [x] }) },
    Notifier: { Queue: class {}, commit: async (queue) => told.push(queue) },
    Promise: { delay: async () => {} },
  };
  const context = vm.createContext({ Zotero });
  vm.runInContext(fs.readFileSync(__dirname + "/../assets/bulk.js", "utf8"), context);
  const bulk = context.createBulk({
    get: (name) => prefs[name],
    set: (name, value) => (prefs[name] = value),
    library: {
      load: async () => papers,
      idsBelow: () => new Set([1, 2, 3]),
      statuses: () => [],
      statusOf: (id) => papers.get(id)?.status,
      async mark(ids, wanted, options) {
        assert.equal(options.skipDateModifiedUpdate, true);
        if (++saves === failAt) throw new Error("disk full");
        const done = ids.filter((id) => id !== 5);
        for (const id of done) papers.get(id).status = wanted(id);
        return done;
      },
    },
  });
  const having = (status) => [...papers].filter(([, p]) => p.status === status).map(([id]) => id);
  return { bulk, papers, prefs, told, having };
}
const all = { place: "1", which: "all", status: "Read" };

test("unread papers, those that were open before, or everything", async () => {
  const { bulk } = make(30);
  assert.deepEqual({ ...(await bulk.count({ ...all, which: "new" })) }, { count: 28, marked: 0 });
  assert.deepEqual({ ...(await bulk.count({ ...all, which: "opened" })) }, { count: 9, marked: 0 });
  assert.deepEqual({ ...(await bulk.count(all)) }, { count: 29, marked: 1 });
  assert.deepEqual({ ...(await bulk.count({ ...all, place: "1/7" })) }, { count: 3, marked: 0 });
  // A collection that is gone is not the whole library.
  assert.deepEqual({ ...(await bulk.count({ ...all, place: "1/8" })) }, { count: 0, marked: 0 });
});

test("many papers are marked in parts, told once, and undone", async () => {
  const { bulk, papers, told, having } = make(250);
  const steps = [];
  assert.equal(await bulk.mark(all, (done, of) => steps.push([done, of])), 248);
  assert.deepEqual(steps, [[99, 249], [199, 249], [248, 249]]);
  assert.equal(told.length, 1);
  assert.equal(having("Read").length, 249);
  assert.deepEqual({ ...bulk.last() }, { count: 248, status: "Read" });
  papers.get(10).status = "In Progress"; // changed by hand meanwhile
  assert.equal(await bulk.undo(), 247);
  assert.deepEqual(having("In Progress"), [10, 249]);
  assert.deepEqual(having("Read"), [250]);
  assert.equal(bulk.last(), null);
  assert.equal(await bulk.undo(), 0);
});

test("what was done before an error can be undone", async () => {
  const { bulk, told, having } = make(250, { failAt: 2 });
  await assert.rejects(bulk.mark(all), /disk full/);
  assert.equal(told.length, 1);
  assert.equal(having("Read").length, 100);
  assert.equal(await bulk.undo(), 99);
  assert.deepEqual(having("Read"), [250]);
});

test("two changes do not run into each other", async () => {
  const { bulk } = make(250);
  const first = bulk.mark(all);
  await assert.rejects(bulk.mark(all), /还没完成/);
  assert.equal(await first, 248);
});

test("the question comes once, and again after an undo", async () => {
  assert.equal(await make(11).bulk.question(), null); // too few to ask
  const { bulk, prefs, having } = make(30);
  assert.deepEqual({ ...(await bulk.question()) }, { unread: 28, opened: 9 });
  prefs.libraryAsked = "shown";
  assert.equal(await bulk.answer("opened"), 9);
  assert.equal(await bulk.question(), null);
  await bulk.undo();
  assert.deepEqual(having("Read"), [30]);
  assert.deepEqual({ ...(await bulk.question()) }, { unread: 28, opened: 9 });
  await bulk.answer("none");
  assert.equal(await bulk.question(), null);
  assert.deepEqual(having("Read"), [30]);
});
