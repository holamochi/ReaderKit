// Notes from Markdown files and to them: the dialogs, the files and the images
// beside them. The text itself is converted in the sidebar (panel/note-md.js).
var NOTE_LIMIT = 5e6; // bytes of a text
var IMAGE_LIMIT = 40e6;

const say = (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en);

// The kind of an image by its first bytes, "" for anything else.
function imageType(bytes) {
  const head = Array.from(bytes.slice(0, 16), (n) => String.fromCharCode(n)).join("");
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (/^RIFF[^]{4}WEBP/.test(head)) return "image/webp";
  if (head.startsWith("BM")) return "image/bmp";
  if (/^[^]{4}ftypavi[fs]/.test(head)) return "image/avif";
  const start = new TextDecoder().decode(bytes.slice(0, 1000));
  return /^\ufeff?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[^]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(start) ? "image/svg+xml" : "";
}

// Mostly UTF-8. Older files from Windows are not.
function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("gb18030").decode(bytes);
  }
}

// An address in Markdown may not contain these. Other letters stay legible.
function encodePath(path) {
  return path.replace(/[\s()<>%#?"\\]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
}

function createNoteFiles() {
  const opened = new Map(); // number -> path of a file that was chosen
  let count = 0;
  let written = "";

  // Answers with the chosen paths, none if the dialog was closed.
  async function ask(win, { title, name }) {
    const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(win, title, name ? picker.modeSave : picker.modeOpenMultiple);
    picker.appendFilter("Markdown", name ? "*.md" : "*.md; *.markdown; *.mdown; *.mkd; *.txt");
    if (name) {
      picker.defaultString = name;
      picker.defaultExtension = "md";
    }
    if ((await picker.show()) === picker.returnCancel) return [];
    return name ? [picker.file] : picker.files;
  }

  async function open(win) {
    const paths = await ask(win, { title: say("选择 Markdown 文件", "Choose Markdown files") });
    return Promise.all(
      paths.map(async (path) => {
        const name = PathUtils.filename(path);
        if ((await IOUtils.stat(path)).size > NOTE_LIMIT) throw new Error(say(`${name} 太大了，不像是一条笔记。`, `${name} is too large for a note.`));
        const text = decodeText(await IOUtils.read(path));
        if (text.includes("\0")) throw new Error(say(`${name} 不是文本文件。`, `${name} is not a text file.`));
        opened.set(++count, path);
        return { file: count, name: name.replace(/\.[^.]+$/, ""), text };
      }),
    );
  }

  // Where an image can be: as the address says, or, as only Obsidian knows, by
  // its name in one of the usual folders of the note or of the whole vault.
  async function placesOf(path, src) {
    if (/^file:/i.test(src)) return [Services.io.newURI(src).QueryInterface(Ci.nsIFileURL).file.path];
    const clean = src.split(/[?#]/)[0];
    const words = [src, clean];
    try {
      words.unshift(decodeURIComponent(clean));
    } catch {}
    const folder = PathUtils.parent(path);
    const from = (base, relative) => {
      const steps = relative.split(/[\\/]/).filter((step) => step && step !== ".");
      let at = base;
      for (const step of steps) at = step === ".." ? PathUtils.parent(at) || at : PathUtils.join(at, step);
      return at;
    };
    const places = [];
    for (const word of new Set(words)) places.push(PathUtils.isAbsolute(word) ? word : from(folder, word));
    if (/[\\/]/.test(words[0].replace(/^\.[\\/]/, ""))) return places;
    const folders = [folder];
    for (let at = folder, i = 0; at && i < 8; at = PathUtils.parent(at), i++) if (await IOUtils.exists(PathUtils.join(at, ".obsidian"))) folders.push(at);
    for (const base of folders) for (const part of ["", "attachments", "assets", "images", "附件"]) places.push(from(base, `${part}/${words[0]}`));
    return places;
  }

  // An image beside a chosen file, as a blob for Zotero. null if there is none.
  async function image(win, file, src) {
    const path = opened.get(file);
    if (!path) return null;
    for (const place of await placesOf(path, src)) {
      const { type, size } = await IOUtils.stat(place).catch(() => ({}));
      if (type !== "regular" || size > IMAGE_LIMIT) continue;
      const bytes = await IOUtils.read(place);
      const kind = imageType(bytes);
      if (kind) return new win.Blob([bytes], { type: kind });
    }
    return null;
  }

  async function freePath(path) {
    const [, stem, end] = path.match(/^([^]*?)(\.[^.\\/]+)?$/);
    for (let i = 2; await IOUtils.exists(path); i++) path = `${stem} ${i}${end || ""}`;
    return path;
  }

  // `images` maps the keys in the text to files. They are copied to a folder
  // beside the text, where the text looks for them.
  async function save(win, { title, text, images }) {
    const name = Zotero.File.getValidFileName(title).slice(0, 90).trim() || say("笔记", "Note");
    let [path] = await ask(win, { title: say("导出为 Markdown", "Export as Markdown"), name: name + ".md" });
    if (!path) return null;
    // The dialog has asked about the name that was typed, not about this one.
    if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(path)) path = await freePath(path + ".md");
    const folder = path.replace(/\.[^.]+$/, "") + ".assets";
    const lost = [];
    const names = new Map();
    for (const [key, source] of images) {
      if (!source) {
        lost.push(key);
        continue;
      }
      const target = key + (/\.[a-z]+$/i.exec(source)?.[0] || "");
      await IOUtils.makeDirectory(folder, { ignoreExisting: true });
      await IOUtils.copy(source, PathUtils.join(folder, target));
      names.set(key, encodePath(`${PathUtils.filename(folder)}/${target}`));
    }
    const missing = say("（图片不在这台电脑上）", "(this image is not on this computer)");
    await IOUtils.writeUTF8(path, text.replace(/!\[\]\(asset:([A-Z0-9]{8})\)/g, (m, key) => (names.has(key) ? `![](${names.get(key)})` : images.has(key) ? missing : m)));
    written = path;
    return { name: PathUtils.filename(path), lost: lost.length };
  }

  return { open, image, save, show: () => written && Zotero.File.reveal(written) };
}
