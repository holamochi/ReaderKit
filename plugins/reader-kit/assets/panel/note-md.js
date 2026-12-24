// Notes as Markdown files and back. What Markdown has no sign for, such as a
// color, is written as HTML, which other editors show as well.

// ---- to Markdown ----
const PUNCTUATION = /[\p{P}\p{S}]/u;
const NOT_A_WORD = /[\s\p{P}\p{S}]/u;

// Only what would be read as a sign gets a backslash, so that the file stays legible.
// The words of a link must not contain a bracket that closes it.
function escapeMarkdown(text, inLink = false) {
  const isWord = (c) => /[\p{L}\p{N}]/u.test(c || "");
  return text
    .replace(/\\(?=[!-/:-@[-`{-~]|\s*$)/g, "\\\\")
    .replace(/[`*$]/g, "\\$&")
    .replace(/_/g, (m, i, all) => (isWord(all[i - 1]) && isWord(all[i + 1]) ? m : "\\_"))
    .replace(/~{2,}|~$|={2,}(?=\S|$)/g, (run) => run.replace(/./g, "\\$&"))
    .replace(/<(?=[a-z/!?])|&(?=#?\w+;)/gi, "\\$&")
    .replace(inLink ? /[[\]]|(?<=\])\(/g : /\[(?=[[^]|[^\]]*\]\()/g, "\\$&");
}

// An address in the text ends where it ends. Followed by something else than a
// space it is put between < and >.
const ADDRESS = /(https?:\/\/[^\s<>`"“”‘’「」『』（）《》【】，。；：、！？\u3400-\u9fff]*[\w/=&#-])/;
const escapeWords = (text, isLast) =>
  text
    .split(ADDRESS)
    .map((part, i, all) => (i % 2 ? (/^\s/.test(all[i + 1]) || (!all[i + 1] && isLast) ? part : `<${part}>`) : escapeMarkdown(part)))
    .join("");

// The same for what has a meaning at the beginning of a line.
const escapeLines = (text) =>
  text
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s+/, "")
        .replace(/^(?:#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{2,}\s*$|=+\s*$|\[(?:\\.|[^\]\\])+\]:)/, "\\$&")
        .replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2"),
    )
    .join("\n");

// `root` is the editor. Images are written as asset:KEY and listed in `images`.
function noteToMarkdown(root) {
  const images = new Set();
  const BLOCKS = "p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,pre,hr,table";
  const isMarked = (n) => n.dataset.tex !== undefined || n.dataset.raw !== undefined;
  const isBlock = (n) => n.nodeType === 1 && (n.matches(BLOCKS) || (!isMarked(n) && !!n.querySelector(BLOCKS)));

  function code(text) {
    const longest = Math.max(0, ...(text.match(/`+/g) || []).map((run) => run.length));
    const sign = "`".repeat(longest + 1);
    const space = /^`|`$|^ .* $/.test(text) ? " " : "";
    return text ? sign + space + text + space + sign : "";
  }

  // What stands beside an element: "*" for signs, " " for the end of the line.
  function beside(node, way) {
    for (let n = node; n !== root && !isBlock(n); n = n.parentNode) {
      const next = way < 0 ? n.previousSibling : n.nextSibling;
      if (!next) continue;
      if (next.nodeType === 1 && next.matches("strong,b,em,i,del,s,strike,code,[data-tex]")) return "*";
      return (way < 0 ? next.textContent.slice(-1) : next.textContent[0]) || " ";
    }
    return " ";
  }

  // Spaces and line breaks at the edges stay outside of signs, tags and links.
  const edges = (words) => words.match(/^(\s*)([^]*?)(\s*)$/);
  function within(words, wrap) {
    const [, before, core, after] = edges(words);
    return core ? before + wrap(core) + after : before + after;
  }

  const EMPHASIS = { strong: "strong,b", em: "em,i", del: "del,s,strike" };
  // **这样。**后面 is not bold by the rules of Markdown: a sign between a
  // full stop and a letter does not close. There a tag has to do it.
  function emphasis(node, sign, tag) {
    const [whole, before, core, after] = edges(inline(node.childNodes));
    // Bold inside of bold is just bold.
    if (!core || node.parentElement.closest(EMPHASIS[tag])) return whole;
    const letters = Array.from(core);
    const fails = (edge, next) => next === "*" || next === "~" || edge === "~" || (PUNCTUATION.test(edge) && !NOT_A_WORD.test(next));
    const isTag = fails(letters[0], before ? " " : beside(node, -1)) || fails(letters.at(-1), after ? " " : beside(node, 1));
    return before + (isTag ? `<${tag}>${core}</${tag}>` : sign + core + sign) + after;
  }

  const link = (words, href) => within(words, (core) => `[${core}](${/[\s()<>]/.test(href) ? `<${href.replace(/[<>\n]/g, encodeURIComponent)}>` : href})`);

  // A citation or a highlighted passage leads back to its place in Zotero.
  function atom(raw) {
    const el = new DOMParser().parseFromString(raw, "text/html").body.firstElementChild;
    const read = (name) => {
      try {
        return JSON.parse(decodeURIComponent(el.dataset[name]));
      } catch {
        return null;
      }
    };
    const placeOf = (uri) => {
      const [, group, key] = /\/(?:users\/(?:local\/)?\w+|(groups\/\d+))\/items\/([A-Z0-9]{8})\b/.exec(uri || "") || [];
      return key ? `${group || "library"}/items/${key}` : "";
    };
    const text = el.textContent.replace(/\s+/g, " ").trim();
    const annotation = read("annotation");
    const file = placeOf(annotation?.attachmentURI);
    if (file) {
      const page = Number.isInteger(annotation.position?.pageIndex) ? annotation.position.pageIndex + 1 : annotation.pageLabel;
      const query = [page && `page=${encodeURIComponent(page)}`, annotation.annotationKey && `annotation=${encodeURIComponent(annotation.annotationKey)}`];
      return link(escapeMarkdown(text, true), `zotero://open-pdf/${file}?${query.filter(Boolean).join("&")}`);
    }
    const cited = (read("citation")?.citationItems || []).map((item) => placeOf(item.uris?.[0]));
    const parts = cited.length > 1 ? text.split(/(?<=;) /) : [text];
    if (parts.length !== cited.length) return escapeMarkdown(text);
    return parts.map((part, i) => (cited[i] ? link(escapeMarkdown(part, true), `zotero://select/${cited[i]}`) : escapeMarkdown(part))).join(" ");
  }

  function write(node) {
    if (node.nodeType === 3) {
      const text = node.data.replace(/\u200b/g, "").replace(/[ \t\r\n]+/g, " ");
      return node.parentElement.closest("a") ? escapeMarkdown(text, true) : escapeWords(text, !node.nextSibling && isBlock(node.parentNode));
    }
    if (node.nodeType !== 1) return "";
    const { tex, raw, key, css, color } = node.dataset;
    const tag = node.localName;
    if (tex !== undefined) return `$${tex.replace(/\s+/g, " ").trim()}$`;
    if (tag === "img") {
      if (!key) return "";
      images.add(key);
      return `![](asset:${key})`;
    }
    if (raw !== undefined) return atom(raw);
    const inside = () => inline(node.childNodes);
    const html = (name, style = "") => within(inside(), (core) => `<${name}${style ? ` style="${escapeHTML(style)}"` : ""}>${core}</${name}>`);
    if (tag === "br") return "  \n";
    if (tag === "input") return "";
    if (tag === "strong" || tag === "b") return emphasis(node, "**", "strong");
    if (tag === "em" || tag === "i") return emphasis(node, "*", "em");
    if (/^(del|s|strike)$/.test(tag)) return emphasis(node, "~~", "del");
    if (tag === "code") return code(node.textContent.replace(/\u200b/g, "").replace(/\n/g, " "));
    if (/^(u|sub|sup)$/.test(tag)) return html(tag);
    if (tag === "mark") {
      const name = colorToken(color, "yellow");
      return html("mark", name === "yellow" ? "" : `background-color: ${NOTE_COLOR_CODES[name]}80`);
    }
    if (tag === "span" && color) return html("span", `color: ${NOTE_COLOR_CODES[colorToken(color, "red")]}`);
    if (tag === "span" && css) return html("span", css);
    if (tag === "a") return link(inside(), node.getAttribute("href") || "");
    return inside();
  }

  function inline(nodes) {
    let out = "";
    for (const node of nodes) {
      const piece = write(node);
      // Two pieces of code side by side would become one, and $x$2 is no formula.
      if ((piece.startsWith("`") && out.endsWith("`")) || (/^\d/.test(piece) && node.previousSibling?.dataset?.tex !== undefined)) out += "<!-- -->";
      // "!" in front of a link would make an image of it.
      if (piece.startsWith("[") && out.endsWith("!")) out = out.slice(0, -1) + "\\!";
      out += piece;
    }
    return out;
  }
  // An empty line would end the paragraph.
  const breaks = (run) => "<br>".repeat(run.split("\n").length - 1);
  const paragraph = (nodes) => escapeLines(inline(nodes).trim().replace(/(?:[ \t]*\n[ \t]*){2,}/g, breaks));

  function list(node) {
    const isTodo = node.classList.contains("note-todo");
    let number = node.localName === "ol" ? node.start || 1 : 0;
    let indent = "  ";
    const out = [];
    for (const li of node.children) {
      const sign = isTodo ? `- [${li.dataset.checked === "true" ? "x" : " "}] ` : number ? `${number}. ` : "- ";
      // The browser puts a deeper list beside the entries, not into one.
      const isEntry = li.localName === "li";
      if (isEntry) {
        indent = " ".repeat(isTodo ? 2 : sign.length);
        if (number) number++;
      }
      const parts = isEntry ? blocks(li) : block(li);
      const text = parts.reduce((all, part) => all + (!all ? "" : isList(part) ? "\n" : "\n\n") + part, "").replace(/\n(?=[^\n])/g, "\n" + indent);
      // A lone "-" below a line would make a heading of it.
      out.push(isEntry ? sign + (text || "<br>") : indent + text);
    }
    return out.join("\n");
  }

  function table(node) {
    const grid = [];
    const below = []; // how many rows a cell above still covers
    for (const tr of node.querySelectorAll("tr")) {
      if (tr.closest("table") !== node) continue;
      const row = [];
      const skip = () => {
        while (below[row.length] > 0) below[row.length]--, row.push("");
      };
      for (const cell of tr.children) {
        skip();
        const text = blocks(cell).join("<br>").replace(/ *\n\s*/g, "<br>").replace(/\|/g, "\\|");
        for (let i = 0; i < (cell.colSpan || 1); i++) {
          below[row.length] = (cell.rowSpan || 1) - 1;
          row.push(i ? "" : text);
        }
      }
      skip();
      grid.push(row);
    }
    const width = Math.max(0, ...grid.map((row) => row.length));
    if (!width) return "";
    const line = (cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] || " ").join(" | ")} |`;
    return [line(grid[0]), line(Array(width).fill("---")), ...grid.slice(1).map(line)].join("\n");
  }

  function block(node) {
    const tag = node.localName;
    if (node.dataset.tex !== undefined) return [`$$\n${node.dataset.tex.trim()}\n$$`];
    if (/^h[1-6]$/.test(tag)) {
      const words = inline(node.childNodes).replace(/\s+/g, " ").trim().replace(/(\s)(#+)$/, "$1\\$2");
      return words ? ["#".repeat(Number(tag[1])) + " " + words] : [];
    }
    if (tag === "hr") return ["---"];
    if (tag === "pre") {
      const text = codeOf(node).replace(/\n+$/, "");
      const sign = "`".repeat(Math.max(3, ...(text.match(/`{3,}/g) || []).map((run) => run.length + 1)));
      return [`${sign}\n${text}\n${sign}`];
    }
    if (tag === "blockquote") {
      const text = join(blocks(node));
      return text ? [text.replace(/^/gm, "> ").replace(/^> $/gm, ">")] : [];
    }
    if (tag === "ul" || tag === "ol") return [list(node)].filter(Boolean);
    if (tag === "table") return [table(node)].filter(Boolean);
    return blocks(node);
  }

  // Text beside blocks is a paragraph of its own.
  function blocks(el) {
    const out = [];
    let run = [];
    const flush = () => {
      const text = paragraph(run);
      if (text) out.push(text);
      run = [];
    };
    for (const child of el.childNodes) {
      if (isBlock(child) || (child.nodeType === 1 && child.classList.contains("note-math"))) {
        flush();
        out.push(...block(child));
      } else run.push(child);
    }
    flush();
    return out;
  }

  // A paragraph never begins with these, its signs are escaped.
  const isList = (part) => /^(?:-|\d+\.) /.test(part);
  // Two lists of the same kind would become one.
  const join = (parts) =>
    parts.reduce((all, part, i) => {
      if (!i) return part;
      const [a, b] = [parts[i - 1], part].map((p) => isList(p) && (p.startsWith("-") ? "ul" : "ol"));
      return all + (a && a === b ? "\n\n<!-- -->\n\n" : "\n\n") + part;
    }, "");

  const text = join(blocks(root));
  return { text: text && text + "\n", images: [...images] };
}

// ---- from Markdown ----
// Between \( and \) there may also be a plain bracket with a needless backslash.
const looksLikeTex = (tex) => /[\\^_={}]/.test(tex) || /^\s*[a-z]\s*$/i.test(tex);
const oneLine = (tex) => tex.replace(/\s*\n\s*/g, " ").trim();

const readMarkdown = (() => {
  const inlineMath = (raw, tex) => ({ type: "inlineMath", raw, tex: oneLine(tex) });
  const within = (tag) =>
    function (token) {
      return `<${tag}>${this.parser.parseInline(token.tokens)}</${tag}>`;
    };
  // **这样。**后面 is meant to be bold, even if the rules say otherwise.
  // Code and escaped signs are passed over, and in bold also what is slanted.
  const PLAIN = "\\\\.|(?<ticks>`+)(?!`)[^\\n]*?(?<!`)\\k<ticks>(?!`)|[^*\\\\`\\n]";
  const loose = (name, sign, tag, inner = PLAIN) => {
    const re = new RegExp(`^${sign}(?=[^\\s*])((?:${inner})+)(?<!\\s)${sign}(?!\\*)`);
    return {
      name,
      level: "inline",
      start: (src) => src.match(/\*/)?.index,
      tokenizer(src) {
        const m = re.exec(src);
        return m ? { type: name, raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
      },
      renderer: within(tag),
    };
  };
  const reader = new marked.Marked({ gfm: true, breaks: true });
  reader.use({
    tokenizer: {
      // One ~ means "about", not that something is crossed out.
      del(src) {
        const m = /^~~(?=[^\s~])((?:\\[^]|[^\\])*?(?:\\[^]|[^\s~\\]))~~(?!~)/.exec(src);
        return m ? { type: "del", raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
      },
    },
    extensions: [
      {
        name: "blockMath",
        level: "block",
        start(src) {
          const m = src.match(/\n {0,3}(?:\$\$|\\\[)/);
          return m ? m.index + 1 : undefined;
        },
        tokenizer(src) {
          const m = /^ {0,3}(?:\$\$((?:(?!\n\s*\n|\$\$)[^])+)\$\$|\\\[((?:(?!\n\s*\n)(?:\\[^[\]]|[^\\]))+)\\\])[ \t]*(?:\n+|$)/.exec(src);
          if (!m || (m[2] && !looksLikeTex(m[2]))) return undefined;
          return { type: "blockMath", raw: m[0], tex: oneLine(m[1] ?? m[2]) };
        },
        renderer: ({ tex }) => `<pre class="math">$$${escapeHTML(tex)}$$</pre>\n`,
      },
      {
        name: "inlineMath",
        level: "inline",
        start: (src) => src.match(/\$|\\\(/)?.index,
        tokenizer(src) {
          const m = /^\$\$((?:(?!\n\s*\n)[^$])+)\$\$/.exec(src) || /^\$(?=\S)((?:\\.|[^\\$\n])*(?:\\.|[^\s\\$]))\$(?!\d)/.exec(src);
          if (m) return inlineMath(m[0], m[1]);
          const round = /^\\\(((?:\\[^()\n]|[^\\\n])+?)\\\)/.exec(src);
          return round && looksLikeTex(round[1]) ? inlineMath(round[0], round[1]) : undefined;
        },
        renderer: ({ tex }) => `<span class="math">$${escapeHTML(tex)}$</span>`,
      },
      {
        name: "highlight",
        level: "inline",
        start: (src) => src.match(/==/)?.index,
        tokenizer(src) {
          const m = /^==(?=[^\s=])((?:\\.|[^\\\n])*?(?:\\.|[^\s=\\]))==(?!=)/.exec(src);
          return m ? { type: "highlight", raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
        },
        renderer: within("mark"),
      },
      {
        // As Obsidian writes images, and names with spaces.
        name: "picture",
        level: "inline",
        start: (src) => src.match(/!\[/)?.index,
        tokenizer(src) {
          const m = /^!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/.exec(src);
          const named = m || /^!\[[^\]\n]*\]\(([^()<>"\n]*? [^()<>"\n]*\.(?:png|jpe?g|gif|webp|svg|bmp|avif))\)/i.exec(src);
          return named ? { type: "picture", raw: named[0], src: named[1].trim() } : undefined;
        },
        renderer: ({ src }) => `<img src="${escapeHTML(src)}">`,
      },
      loose("looseStrong", "\\*\\*", "strong", PLAIN + "|\\*(?=[^\\s*])[^*\\n]+\\*(?!\\*)"),
      loose("looseEm", "\\*", "em"),
    ],
  });
  return (text) => reader.parse(text);
})();

// The lines between --- at the beginning of a file tell about it, they are not
// part of the text. Of them only the title is used.
function splitFrontMatter(text) {
  const [whole, head] = /^---[ \t]*\n((?:[^\n]*\n)*?)(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text) || [];
  if (!whole || !/^(?:#.*\n)*[\w\p{L}-]+[ \t]*:/u.test(head)) return { title: "", body: text };
  const title = /^title[ \t]*:[ \t]*(.+)$/im.exec(head)?.[1].trim() || "";
  return { title: title.replace(/^(["'])(.*)\1$/, "$2"), body: text.slice(whole.length) };
}

// `picture(src)` answers with the key of the image in Zotero, or null. The
// result is what Zotero keeps, `lost` names the images that were not found.
async function markdownToNote(source, name, picture) {
  const { title, body: text } = splitFrontMatter(source.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n"));
  const doc = new DOMParser().parseFromString("<body>" + readMarkdown(text), "text/html");
  const { body } = doc;
  const all = (selector) => Array.from(body.querySelectorAll(selector));
  for (const el of all("script,style,title,template,noscript,iframe,object,embed,svg,math,video,audio,canvas,select,textarea,button")) el.remove();

  // To-do lists begin with a box in Zotero.
  for (const input of all("input")) {
    const next = input.nextSibling;
    if (input.type !== "checkbox" || !input.closest("li")) {
      input.remove();
      continue;
    }
    if (next?.nodeType === 3) next.data = next.data.trimStart();
    input.replaceWith((input.checked ? "\u2611" : "\u2610") + " ");
  }

  const swap = (el, tag, style = "") => {
    const span = doc.createElement(tag);
    if (style) span.setAttribute("style", style);
    span.append(...el.childNodes);
    el.replaceWith(span);
  };
  for (const el of all("mark,span,font,ins")) {
    if (el.className === "math") continue;
    const token = colorToken(el.dataset.color);
    const { color, backgroundColor } = el.style;
    if (el.localName === "ins") swap(el, "u");
    else if (el.localName === "mark") swap(el, "span", `background-color: ${token ? NOTE_COLOR_CODES[token] + "80" : backgroundColor || NOTE_COLOR_CODES.yellow + "80"}`);
    else {
      const ink = token ? NOTE_COLOR_CODES[token] : color || el.getAttribute("color");
      swap(el, "span", [ink && `color: ${ink}`, backgroundColor && `background-color: ${backgroundColor}`].filter(Boolean).join("; "));
    }
  }
  // A box around text only is a paragraph.
  for (const el of all("div,section,article,header,footer,main,aside,nav,figure,figcaption,details,summary,center,address,dl,dt,dd").reverse())
    if (!el.querySelector("p,div,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre,hr,table")) swap(el, "p");

  // A file may contain anything. Citations and keys come from Zotero alone.
  for (const el of all("*"))
    for (const attribute of el.getAttributeNames())
      if (!/^(href|src|alt|start|colspan|rowspan|style)$/.test(attribute) && !(attribute === "class" && el.className === "math")) el.removeAttribute(attribute);

  const lost = [];
  const found = new Map();
  for (const img of all("img")) {
    const src = img.getAttribute("src") || "";
    const words = img.getAttribute("alt") || "";
    const file = src.startsWith("data:") ? say("图片", "image") : decodeURI_(src.split(/[?#]/)[0]).split(/[\\/]/).pop();
    if (/^https?:/i.test(src)) {
      // Nothing is loaded from the web without being asked. The address stays.
      const a = Object.assign(doc.createElement("a"), { textContent: words || file || src });
      a.setAttribute("href", src);
      img.replaceWith(img.closest("a") ? words || file : a);
      continue;
    }
    if (src && !found.has(src)) found.set(src, await picture(src).catch(() => null));
    const key = found.get(src);
    if (key) {
      const own = doc.createElement("img");
      own.setAttribute("data-attachment-key", key);
      img.replaceWith(own);
    } else {
      if (file && !lost.includes(file)) lost.push(file);
      img.replaceWith(words || file ? say(`［图片：${words || file}］`, `[Image: ${words || file}]`) : "");
    }
  }

  // The first line is the name of a note in Zotero.
  const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const first = body.firstElementChild;
  const heading = title || name;
  if (heading && first?.localName !== "h1" && !(plain(heading) && plain(first?.textContent || "").startsWith(plain(heading)))) body.prepend(Object.assign(doc.createElement("h1"), { textContent: heading }));

  const holder = doc.createElement("div");
  holder.innerHTML = fromZoteroNote(body.innerHTML);
  return { html: toZoteroNote(holder), lost };
}

function decodeURI_(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
