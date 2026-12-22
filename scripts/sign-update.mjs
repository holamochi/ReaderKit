// Signs what a plugin is told about its new version, so that nobody who gets
// into a server can hand out another package. Node.js 20+, no dependencies.
//
//   node scripts/sign-update.mjs keygen
//   node scripts/sign-update.mjs sign reader-kit
//   node scripts/sign-update.mjs verify dist/reader-kit/update.json
//
// The private key stays outside the repository, in ~/.config/reader-kit by
// default (READER_KIT_KEY names another file). Whoever has it can update every
// installation, and without it nobody can: keep a copy in a safe place.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = process.env.READER_KIT_KEY || path.join(os.homedir(), ".config", "reader-kit", "update-key.pem");
const REPOSITORY = "holamochi/awesome-zotero-plugin";
const SERVER = "https://zotero.guzilab.com";

const rawPublicKey = (key) => crypto.createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
const keyInPlugin = (slug) => fs.readFileSync(path.join(ROOT, "plugins", slug, "assets", "updates.js"), "utf8").match(/^var UPDATE_KEY = "([^"]+)";/m)?.[1];

export function sign(payload, privateKey) {
  const text = JSON.stringify(payload);
  return { payload: text, signature: crypto.sign(null, Buffer.from(text), privateKey).toString("base64") };
}

export function verify({ payload, signature }, publicKey) {
  const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(publicKey, "base64")]), format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(payload), key, Buffer.from(signature, "base64"));
}

// What the plugin is told: which package, where it is, and what is new.
export function describe(slug, xpi, date = new Date().toISOString().slice(0, 10)) {
  const folder = path.join(ROOT, "plugins", slug);
  const { version, applications } = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json"), "utf8"));
  const { id, strict_min_version: min, strict_max_version: max } = applications.zotero;
  const file = `${slug}-${version}.xpi`;
  const bytes = fs.readFileSync(xpi);
  return {
    id,
    version,
    date,
    min,
    max,
    size: bytes.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    links: [`${SERVER}/${slug}/${file}`, `https://github.com/${REPOSITORY}/releases/download/${slug}-v${version}/${slug}.xpi`],
    notes: JSON.parse(fs.readFileSync(path.join(folder, "notes", version + ".json"), "utf8")),
  };
}

function main([command, name]) {
  if (command === "keygen") {
    if (fs.existsSync(KEY)) throw new Error(`${KEY} exists already. A new key would cut off everyone who has the plugin.`);
    fs.mkdirSync(path.dirname(KEY), { recursive: true, mode: 0o700 });
    const { privateKey } = crypto.generateKeyPairSync("ed25519");
    fs.writeFileSync(KEY, privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
    console.log(`Private key: ${KEY}\nPublic key:  ${rawPublicKey(privateKey)}`);
  } else if (command === "sign") {
    const key = crypto.createPrivateKey(fs.readFileSync(KEY));
    if (rawPublicKey(key) !== keyInPlugin(name)) throw new Error("This key does not belong to the public key in the plugin.");
    const folder = path.join(ROOT, "dist", name);
    const payload = describe(name, path.join(folder, `${name}.xpi`));
    const file = path.join(folder, "update.json");
    fs.writeFileSync(file, JSON.stringify(sign(payload, key), null, 2) + "\n");
    fs.copyFileSync(path.join(folder, `${name}.xpi`), path.join(folder, `${name}-${payload.version}.xpi`));
    console.log(`${name} ${payload.version} → ${path.relative(ROOT, file)}`);
  } else if (command === "verify") {
    const feed = JSON.parse(fs.readFileSync(name, "utf8"));
    const slug = JSON.parse(feed.payload).links[0].split("/").at(-2);
    if (!verify(feed, keyInPlugin(slug))) throw new Error("The signature is wrong.");
    console.log("The signature is right.\n" + JSON.stringify(JSON.parse(feed.payload), null, 2));
  } else throw new Error("Use keygen, sign <plugin> or verify <file>.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
