"use strict";
// Translations in a database of their own, keys in Zotero's login manager.
// Nothing goes into the Zotero library or its sync.
let db = null;
let opening = null;
let closed = false;

function open() {
  // Work that ends after the plugin was switched off must not open it again.
  if (closed) return new Promise(() => {});
  opening ||= (async () => {
    await Zotero.ReaderKitClosing;
    const connection = new Zotero.DBConnection(PathUtils.join(Zotero.DataDirectory.dir, "reader-kit.sqlite"));
    await connection.queryAsync(
      "CREATE TABLE IF NOT EXISTS translations (hash TEXT, language TEXT, engine TEXT, text TEXT, used INTEGER, PRIMARY KEY (hash, language, engine))",
    );
    await connection.queryAsync(
      "CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, shown INTEGER, allowed INTEGER)",
    );
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS terms (paper TEXT, term TEXT, use TEXT, PRIMARY KEY (paper, term))");
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY, paper TEXT, title TEXT, changed INTEGER)");
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, chat INTEGER, role TEXT, text TEXT, extra TEXT)");
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS places (paper TEXT PRIMARY KEY, path TEXT, top INTEGER)");
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS progress (paper TEXT PRIMARY KEY, page INTEGER, pages INTEGER)");
    await connection.queryAsync("CREATE INDEX IF NOT EXISTS messages_chat ON messages (chat)");
    db = connection;
    return connection;
  })();
  opening.catch(() => (opening = null));
  return opening;
}

async function close() {
  closed = true;
  const connection = await opening?.catch(() => null);
  opening = db = null;
  await connection?.closeDatabase(true);
}

async function hashOf(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// The newest translation of each text, preferring the current engine.
async function findTranslations(hashes, language, engine) {
  const connection = await open();
  const found = new Map();
  for (let i = 0; i < hashes.length; i += 400) {
    const part = hashes.slice(i, i + 400);
    const rows = await connection.queryAsync(
      `SELECT hash, engine, text, used FROM translations WHERE language=? AND hash IN (${part.map(() => "?").join()}) ORDER BY used`,
      [language, ...part],
    );
    for (const row of rows || [])
      if (found.get(row.hash)?.engine !== engine || row.engine === engine)
        found.set(row.hash, { text: row.text, engine: row.engine });
  }
  return found;
}

async function saveTranslation(hash, language, engine, text) {
  await (await open()).queryAsync("REPLACE INTO translations VALUES (?,?,?,?,?)", [hash, language, engine, text, Date.now()]);
}

// Whether a service has translated anything on this computer.
async function hasTranslationsBy(id) {
  return !!(await (await open()).valueQueryAsync("SELECT 1 FROM translations WHERE engine LIKE ? LIMIT 1", [id + ":%"]));
}

async function countTranslations() {
  return (await (await open()).valueQueryAsync("SELECT COUNT(*) FROM translations")) || 0;
}

async function clearTranslations() {
  await (await open()).queryAsync("DELETE FROM translations");
}

async function forgetTranslations(hashes, language) {
  const connection = await open();
  for (let i = 0; i < hashes.length; i += 400) {
    const part = hashes.slice(i, i + 400);
    await connection.queryAsync(`DELETE FROM translations WHERE language=? AND hash IN (${part.map(() => "?").join()})`, [language, ...part]);
  }
}

// What the user chose for one paper: { shown, allowed }.
async function readPaper(id) {
  const row = await (await open()).rowQueryAsync("SELECT shown, allowed FROM papers WHERE id=?", [id]);
  return { shown: !!row?.shown, allowed: !!row?.allowed };
}

async function savePaper(id, { shown, allowed }) {
  await (await open()).queryAsync("REPLACE INTO papers VALUES (?,?,?)", [id, shown ? 1 : 0, allowed ? 1 : 0]);
}

// Terms and how to translate them, for one paper or, with "", for all papers.
async function readTerms(paper) {
  const rows = await (await open()).queryAsync("SELECT term, use FROM terms WHERE paper=? ORDER BY term COLLATE NOCASE", [paper]);
  return Array.from(rows || [], (r) => [r.term, r.use]);
}

async function saveTerms(paper, terms) {
  const connection = await open();
  await connection.executeTransaction(async () => {
    await connection.queryAsync("DELETE FROM terms WHERE paper=?", [paper]);
    for (const [term, use] of terms) await connection.queryAsync("REPLACE INTO terms VALUES (?,?,?)", [paper, term, use]);
  });
}

// Where a paper was left in Reading Mode: { path, offset }, null if it was not open there.
async function readPlace(paper) {
  const row = await (await open()).rowQueryAsync("SELECT path, top FROM places WHERE paper=?", [paper]);
  return row ? { path: row.path, offset: row.top } : null;
}

async function savePlace(paper, place) {
  const connection = await open();
  if (place) await connection.queryAsync("REPLACE INTO places VALUES (?,?,?)", [paper, place.path, place.offset]);
  else await connection.queryAsync("DELETE FROM places WHERE paper=?", [paper]);
}

// The page at that place and how many there are, counted from 0.
async function readProgress(paper) {
  const row = await (await open()).rowQueryAsync("SELECT page, pages FROM progress WHERE paper=?", [paper]);
  return row ? { page: row.page, pages: row.pages } : null;
}

async function saveProgress(paper, { page, pages }) {
  await (await open()).queryAsync("REPLACE INTO progress VALUES (?,?,?)", [paper, page, pages]);
}

// ---- chats ----
async function listChats(paper) {
  const rows = await (await open()).queryAsync("SELECT id, title, changed FROM chats WHERE paper=? ORDER BY changed DESC", [paper]);
  return Array.from(rows || [], ({ id, title, changed }) => ({ id, title, changed }));
}

async function createChat(paper, title) {
  const connection = await open();
  return connection.executeTransaction(async () => {
    const id = (await connection.valueQueryAsync("SELECT MAX(id) FROM chats")) + 1;
    await connection.queryAsync("INSERT INTO chats VALUES (?,?,?,?)", [id, paper, title, Date.now()]);
    return id;
  });
}

// [{ role, text, quotes, images, thoughts, meta }], the oldest first.
async function readMessages(chat) {
  const rows = await (await open()).queryAsync("SELECT role, text, extra FROM messages WHERE chat=? ORDER BY id", [chat]);
  return Array.from(rows || [], ({ role, text, extra }) => ({ role, text, ...JSON.parse(extra || "{}") }));
}

async function addMessage(chat, { role, text, quotes = [], images = [], thoughts = null, meta = null }) {
  const connection = await open();
  const extra = quotes.length || images.length || meta ? JSON.stringify({ quotes, images, ...(thoughts && { thoughts }), ...(meta && { meta }) }) : "";
  await connection.queryAsync("INSERT INTO messages (chat, role, text, extra) VALUES (?,?,?,?)", [chat, role, text, extra]);
  await connection.queryAsync("UPDATE chats SET changed=? WHERE id=?", [Date.now(), chat]);
}

// Removes what was answered after the last question.
async function dropAnswer(chat) {
  await (await open()).queryAsync("DELETE FROM messages WHERE chat=? AND id > (SELECT MAX(id) FROM messages WHERE chat=? AND role='user')", [chat, chat]);
}

async function deleteChat(chat) {
  const connection = await open();
  await connection.queryAsync("DELETE FROM messages WHERE chat=?", [chat]);
  await connection.queryAsync("DELETE FROM chats WHERE id=?", [chat]);
}

const ORIGIN = "chrome://reader-kit";
const REALM = "Reader Kit API key";
const findLogin = async (service) =>
  (await Services.logins.searchLoginsAsync({ origin: ORIGIN, httpRealm: REALM })).find((l) => l.username === service);

async function hasKey(service) {
  return !!(await findLogin(service));
}

async function readKey(service) {
  const login = await findLogin(service);
  return login ? Zotero.OSKeyStore.decrypt(login.password) : "";
}

// Encrypted with the keychain of the system, like Zotero's own keys. An empty key removes it.
async function saveKey(service, key) {
  const old = await findLogin(service);
  // Zotero 11 has only the ones that take their time, Zotero 10 only the others.
  const { logins } = Services;
  if (!key) return void (old && (await (logins.removeLoginAsync ? logins.removeLoginAsync(old) : logins.removeLogin(old))));
  const LoginInfo = Components.Constructor("@mozilla.org/login-manager/loginInfo;1", Ci.nsILoginInfo, "init");
  const login = new LoginInfo(ORIGIN, null, REALM, service, await Zotero.OSKeyStore.encrypt(key), "", "");
  if (!old) await logins.addLoginAsync(login);
  else await (logins.modifyLoginAsync ? logins.modifyLoginAsync(old, login) : logins.modifyLogin(old, login));
}
