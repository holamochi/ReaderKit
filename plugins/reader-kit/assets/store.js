"use strict";
// Translations in a database of their own, keys in Zotero's login manager.
// Nothing goes into the Zotero library or its sync.
let db = null;
let opening = null;

function open() {
  opening ||= (async () => {
    const connection = new Zotero.DBConnection(PathUtils.join(Zotero.DataDirectory.dir, "reader-kit.sqlite"));
    await connection.queryAsync(
      "CREATE TABLE IF NOT EXISTS translations (hash TEXT, language TEXT, engine TEXT, text TEXT, used INTEGER, PRIMARY KEY (hash, language, engine))",
    );
    await connection.queryAsync(
      "CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, shown INTEGER, allowed INTEGER)",
    );
    await connection.queryAsync("CREATE TABLE IF NOT EXISTS terms (paper TEXT, term TEXT, use TEXT, PRIMARY KEY (paper, term))");
    db = connection;
    return connection;
  })();
  opening.catch(() => (opening = null));
  return opening;
}

async function close() {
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
  if (!key) return void (old && Services.logins.removeLogin(old));
  const LoginInfo = Components.Constructor("@mozilla.org/login-manager/loginInfo;1", Ci.nsILoginInfo, "init");
  const login = new LoginInfo(ORIGIN, null, REALM, service, await Zotero.OSKeyStore.encrypt(key), "", "");
  if (old) Services.logins.modifyLogin(old, login);
  else await Services.logins.addLoginAsync(login);
}
