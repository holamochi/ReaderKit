"use strict";
// Looks for new versions of Reader Kit and lets the reader decide. What is new
// is described by a file with a signature. Only the holder of the private key
// can write it, so the servers it comes from need not be trusted.
var UPDATE_KEY = "h0SwoTJfw938hRT0rtGPA6MVMIPzWCb3jzGncl3NWVg=";
var UPDATE_SOURCES = [
  "https://zotero.guzilab.com/reader-kit/update.json",
  "https://raw.githubusercontent.com/holamochi/awesome-zotero-plugin/main/updates/reader-kit.signed.json",
];
const OWN_ID = "reader-kit@local";
const SECURE = /^https:\/\//;
const DAY = 86400;
const LARGEST = 50e6;

var UpdateError = class extends Error {
  // kind: network, signature, content, package, install
  constructor(kind, detail = "") {
    super(detail || kind);
    this.kind = kind;
  }
};

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

// The description of a version, or an UpdateError. Nothing in the file is
// looked at before its signature was found to be right.
async function readUpdate(text, key, subtle) {
  let feed;
  try {
    feed = JSON.parse(text);
  } catch (e) {
    throw new UpdateError("content", "not JSON");
  }
  if (typeof feed?.payload !== "string" || typeof feed.signature !== "string") throw new UpdateError("content", "no signature");
  let isRight = false;
  try {
    const publicKey = await subtle.importKey("raw", bytesOf(key), "Ed25519", false, ["verify"]);
    isRight = await subtle.verify("Ed25519", publicKey, bytesOf(feed.signature), new TextEncoder().encode(feed.payload));
  } catch (e) {}
  if (!isRight) throw new UpdateError("signature");
  const update = JSON.parse(feed.payload);
  const isFine =
    update.id === OWN_ID &&
    /^\d+\.\d+\.\d+$/.test(update.version) &&
    /^[\da-f]{64}$/.test(update.sha256) &&
    update.size > 0 &&
    update.size < LARGEST &&
    Array.isArray(update.links) &&
    update.links.length > 0 &&
    update.links.every((link) => SECURE.test(link));
  if (!isFine) throw new UpdateError("content", "incomplete");
  return update;
}

// `compare` works like Services.vc.compare.
function isUseful(update, { version, zotero }, compare) {
  return compare(update.version, version) > 0 && compare(zotero, update.min) >= 0 && compare(zotero, update.max) <= 0;
}

function createUpdater({ AddonManager, version, get, set, isBusy, beforeInstall, notice, reopen, problem }) {
  const state = { phase: "", update: null, error: "" };
  const watchers = new Set();
  let timer = null;
  let running = null;
  let closed = false;
  const now = () => Math.floor(Date.now() / 1000);
  const mode = () => (/^(auto|off)$/.test(get("updateMode")) ? get("updateMode") : "ask");
  const change = (changes) => {
    Object.assign(state, changes);
    for (const watcher of [...watchers]) {
      try {
        watcher();
      } catch (e) {
        // A window that is gone.
        watchers.delete(watcher);
      }
    }
  };

  async function load(url, limit, idle) {
    const controller = new (Zotero.getMainWindow().AbortController)();
    const stop = setTimeout(() => controller.abort(), idle);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: "omit", cache: "no-store" });
      if (!response.ok) throw new UpdateError("network", `${response.status}`);
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > limit) throw new UpdateError("content", "too large");
      return buffer;
    } catch (e) {
      throw e instanceof UpdateError ? e : new UpdateError("network", String(e.message || e));
    } finally {
      clearTimeout(stop);
    }
  }

  // Asks one address after the other until one gives a proper answer.
  async function look() {
    let last = null;
    for (const url of UPDATE_SOURCES) {
      try {
        const text = new TextDecoder().decode(await load(url, 200000, 15000));
        return await readUpdate(text, UPDATE_KEY, Zotero.getMainWindow().crypto.subtle);
      } catch (e) {
        // A wrong signature matters more than an address that does not answer.
        if (!last || e.kind === "signature") last = e;
        Zotero.debug(`Reader Kit: ${url}: ${e.kind} ${e.message}`);
      }
    }
    throw last;
  }

  // Only someone who has asked wants to hear that no server could be reached.
  function check(byHand = false) {
    running ||= (async () => {
      change({ phase: "checking", error: "" });
      try {
        const update = await look();
        set("updateCheckedAt", now());
        change({ phase: "", update: isUseful(update, { version, zotero: Zotero.version }, Services.vc.compare) ? update : null });
      } catch (e) {
        change({ phase: "", error: byHand ? e.kind || "other" : "" });
        if (!e.kind) problem(e);
      } finally {
        running = null;
      }
      return state;
    })();
    return running;
  }

  // A version to speak about: neither skipped nor put off.
  const isNews = () => !!state.update && get("updateSkipped") !== state.update.version;
  const isWanted = () => isNews() && now() >= (get("updateLater") || 0);

  async function install() {
    const { update } = state;
    if (!update || state.phase === "installing") return;
    change({ phase: "installing", error: "" });
    let file = null;
    try {
      let bytes = null;
      let last = null;
      for (const link of update.links) {
        try {
          const buffer = await load(link, LARGEST, 120000);
          const sum = hex(await Zotero.getMainWindow().crypto.subtle.digest("SHA-256", buffer));
          if (buffer.byteLength !== update.size || sum !== update.sha256) throw new UpdateError("package");
          bytes = new Uint8Array(buffer);
          break;
        } catch (e) {
          if (!last || e.kind === "package") last = e;
        }
      }
      if (!bytes) throw last;
      file = PathUtils.join(PathUtils.tempDir, `reader-kit-${update.version}-${Date.now()}.xpi`);
      await IOUtils.write(file, bytes);
      const work = await AddonManager.getInstallForFile(Zotero.File.pathToFile(file));
      if (work.addon?.id !== OWN_ID || work.addon.version !== update.version) throw new UpdateError("package");
      set("updatedReopen", !!(await beforeInstall()));
      // For the new version, which says that it is there.
      set("updatedTo", update.version);
      set("updatedNotes", JSON.stringify(update.notes || {}));
      await work.install();
    } catch (e) {
      set("updatedTo", "");
      set("updatedNotes", "");
      if (!e.kind) problem(e);
      change({ phase: "", error: e.kind || "install" });
    } finally {
      if (file) IOUtils.remove(file, { ignoreAbsent: true }).catch(() => {});
    }
  }

  async function routine() {
    if (closed) return;
    if (mode() !== "off" && (!state.checked || now() - (get("updateCheckedAt") || 0) >= DAY)) {
      state.checked = true;
      await check();
      if (closed) return;
      if (isNews() && mode() === "auto") {
        // Not while an answer or a translation is on its way.
        for (let i = 0; i < 60 && isBusy() && !closed; i++) await Zotero.Promise.delay(30000);
        if (!closed) await install();
      } else if (isWanted()) notice("update", state.update.version);
    }
    if (!closed) timer = setTimeout(routine, 3600000);
  }

  return {
    state,
    check,
    install,
    isWanted,
    watch: (watcher) => watchers.add(watcher),
    unwatch: (watcher) => watchers.delete(watcher),
    later() {
      set("updateLater", now() + 3 * DAY);
      change({});
    },
    skip() {
      if (state.update) set("updateSkipped", state.update.version);
      change({});
    },
    thanks() {
      set("updatedNotes", "");
      change({});
    },
    async start() {
      // Zotero would install a new version by itself. Here the reader decides,
      // unless they turn that on again in Zotero.
      if (!get("updatesTaken")) {
        const own = await AddonManager.getAddonByID(OWN_ID);
        if (own) own.applyBackgroundUpdates = AddonManager.AUTOUPDATE_DISABLE;
        set("updatesTaken", true);
      }
      if (get("updatedTo") === version) {
        notice("updated", version);
        // The window with the button was closed together with the old version.
        if (get("updatedReopen")) reopen();
      }
      set("updatedReopen", false);
      set("updatedTo", "");
      timer = setTimeout(routine, 40000);
    },
    stop() {
      closed = true;
      clearTimeout(timer);
      watchers.clear();
    },
  };
}
