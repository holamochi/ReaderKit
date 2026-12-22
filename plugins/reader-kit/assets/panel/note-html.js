// Zotero's notes to the HTML of the editor and back. What the editor does not
// know, such as a citation or an annotation, stays in the note as it was.
const NOTE_COLOR_CODES = {
  red: "#ff6666",
  orange: "#f19837",
  yellow: "#ffd400",
  green: "#5fb236",
  blue: "#2ea8e5",
  purple: "#a28ae5",
  gray: "#aaaaaa",
};

// The name of a color as Zotero writes it, "" for any other color.
function colorName(css) {
  const probe = (colorName.probe ||= document.createElement("canvas").getContext("2d"));
  probe.fillStyle = "#000";
  probe.fillStyle = css;
  const value = String(probe.fillStyle);
  const parts = value.startsWith("rgba") ? value.match(/\d+/g).slice(0, 3) : null;
  const hex = parts ? "#" + parts.map((n) => Number(n).toString(16).padStart(2, "0")).join("") : value;
  return Object.keys(NOTE_COLOR_CODES).find((name) => NOTE_COLOR_CODES[name] === hex) || "";
}

const CHECKED = /^\s*([\u2610\u2611])\s?/;
const inAttribute = (s) => escapeHTML(String(s));

function fromZoteroNote(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const root = doc.body.querySelector(":scope > div[data-schema-version]") || doc.body;
  const children = (el) => Array.from(el.childNodes, read).join("");

  function readSpan(node) {
    if (node.classList.contains("math")) return renderMath(node.textContent.trim().replace(/^\$|\$$/g, ""), false);
    if (node.dataset.annotation || node.dataset.citation)
      return `<span class="atom" contenteditable="false" data-raw="${inAttribute(node.outerHTML)}">${escapeHTML(node.textContent)}</span>`;
    const { textDecoration, textDecorationLine, color, backgroundColor } = node.style;
    let out = children(node);
    if (/line-through/.test(textDecoration + textDecorationLine)) out = `<del>${out}</del>`;
    const keep = (property, value) => `<span data-css="${property}: ${inAttribute(value)}" style="${property}:${inAttribute(value)}">${out}</span>`;
    if (color) {
      const name = colorName(color);
      out = name ? `<span class="note-color note-color-${name}" data-color="${name}">${out}</span>` : keep("color", color);
    }
    if (backgroundColor) {
      const name = colorName(backgroundColor);
      out = name ? `<mark class="note-mark note-mark-${name}" data-color="${name}">${out}</mark>` : keep("background-color", backgroundColor);
    }
    return out;
  }

  // Zotero has no to-do lists, so they are lists that begin with a box.
  function readTodo(items) {
    const list = items.map((li) => {
      const done = li.textContent.trim().startsWith("\u2611");
      const first = doc.createTreeWalker(li, 4).nextNode();
      if (first) first.data = first.data.replace(CHECKED, "");
      return `<li data-checked="${done}"><input type="checkbox" contenteditable="false"${done ? " checked" : ""}><span>${children(li)}</span></li>`;
    });
    return `<ul class="note-todo">${list.join("")}</ul>`;
  }

  function read(node) {
    if (node.nodeType === 3) return escapeHTML(node.data);
    if (node.nodeType !== 1) return "";
    const tag = node.localName;
    if (tag === "span") return readSpan(node);
    if (tag === "pre") {
      if (node.classList.contains("math")) return renderMath(node.textContent.trim().replace(/^\$\$|\$\$$/g, "").trim(), true);
      return `<pre><code>${escapeHTML(node.textContent)}</code></pre>`;
    }
    if (tag === "img") {
      const key = node.dataset.attachmentKey || "";
      return /^[A-Z0-9]{8}$/.test(key) ? `<img data-key="${key}" data-raw="${inAttribute(node.outerHTML)}" alt="">` : "";
    }
    if (tag === "a") {
      const href = node.getAttribute("href") || "";
      return /^(https?|zotero):/i.test(href) ? `<a href="${inAttribute(href)}">${children(node)}</a>` : children(node);
    }
    if (tag === "ul") {
      const items = Array.from(node.children);
      if (items.length && items.every((li) => CHECKED.test(li.textContent))) return readTodo(items);
    }
    if (tag === "br" || tag === "hr") return `<${tag}>`;
    const same = { b: "strong", i: "em", s: "del", strike: "del" }[tag] || tag;
    if (!/^(p|h[1-6]|ul|ol|li|blockquote|strong|em|u|del|sub|sup|code|table|tbody|thead|tr|td|th)$/.test(same)) return children(node);
    let extra = "";
    if (tag === "ol" && node.start > 1) extra = ` start="${node.start}"`;
    if (tag === "td" || tag === "th")
      for (const name of ["colspan", "rowspan"]) if (Number(node.getAttribute(name)) > 1) extra += ` ${name}="${Number(node.getAttribute(name))}"`;
    const inner = children(node) || (/^(p|h\d|li|td|th)$/.test(same) ? "<br>" : "");
    return `<${same}${extra}>${inner}</${same}>`;
  }
  return children(root).trim() || "<p><br></p>";
}

// The browser breaks the lines of code with <br>.
function codeOf(pre) {
  const copy = pre.cloneNode(true);
  for (const br of copy.querySelectorAll("br")) br.replaceWith("\n");
  return copy.textContent;
}

function toZoteroNote(editor) {
  const BLOCK = /^(p|div|h[1-6]|ul|ol|li|blockquote|pre|hr|table)$/;
  const isBlock = (n) => n.nodeType === 1 && (BLOCK.test(n.localName) || n.classList.contains("note-math"));
  const inline = (el) => Array.from(el.childNodes, write).join("");

  // Text beside blocks gets a paragraph of its own.
  function blocks(el) {
    const out = [];
    let run = "";
    const flush = () => {
      if (run.trim()) out.push(`<p>${run}</p>`);
      run = "";
    };
    for (const child of el.childNodes) {
      if (!isBlock(child)) run += write(child);
      else {
        flush();
        out.push(write(child));
      }
    }
    flush();
    return out.join("\n");
  }
  const hasBlocks = (el) => Array.from(el.childNodes).some(isBlock);

  function writeList(node) {
    const tag = node.localName;
    const todo = node.classList.contains("note-todo");
    const items = Array.from(node.children, (li) => {
      if (li.localName !== "li") return write(li);
      const box = todo ? (li.dataset.checked === "true" ? "\u2611 " : "\u2610 ") : "";
      return `<li>${box}${hasBlocks(li) ? blocks(li) : inline(li).replace(/<br>$/, "")}</li>`;
    });
    const start = tag === "ol" && node.start > 1 ? ` start="${node.start}"` : "";
    return `<${tag}${start}>\n${items.join("\n")}\n</${tag}>`;
  }

  function write(node) {
    if (node.nodeType === 3) return escapeHTML(node.data.replace(/\u200b/g, ""));
    if (node.nodeType !== 1) return "";
    const { tex, raw, css, color } = node.dataset;
    if (raw !== undefined) return raw;
    if (tex !== undefined) {
      const source = escapeHTML(tex);
      return node.classList.contains("note-math") ? '<pre class="math">$$' + source + "$$</pre>" : '<span class="math">$' + source + "$</span>";
    }
    const tag = node.localName;
    const wrap = (name, extra = "") => {
      const text = inline(node);
      return text ? `<${name}${extra}>${text}</${name}>` : "";
    };
    const style = (value) => wrap("span", ` style="${inAttribute(value)}"`);
    if (tag === "br" || tag === "hr") return `<${tag}>`;
    if (tag === "input") return "";
    if (tag === "strong" || tag === "b") return wrap("strong");
    if (tag === "em" || tag === "i") return wrap("em");
    if (/^(u|sub|sup|code)$/.test(tag)) return wrap(tag);
    if (/^(del|s|strike)$/.test(tag)) return style("text-decoration: line-through");
    if (tag === "mark") return style(`background-color: ${NOTE_COLOR_CODES[colorToken(color, "yellow")]}80`);
    if (tag === "span" && color) return style(`color: ${NOTE_COLOR_CODES[colorToken(color, "red")]}`);
    if (tag === "span" && css) return style(css);
    if (tag === "a") return wrap("a", ` href="${inAttribute(node.getAttribute("href"))}" rel="noopener noreferrer nofollow"`);
    if (tag === "pre") return `<pre>${escapeHTML(codeOf(node).replace(/\n+$/, ""))}</pre>`;
    if (tag === "blockquote") return `<blockquote>\n${blocks(node) || "<p></p>"}\n</blockquote>`;
    if (tag === "ul" || tag === "ol") return writeList(node);
    if (/^h[1-6]$/.test(tag)) return `<${tag}>${inline(node).replace(/<br>$/, "")}</${tag}>`;
    if (/^(table|tbody|thead|tr|td|th)$/.test(tag)) {
      const span = ["colspan", "rowspan"].map((name) => (node.hasAttribute(name) ? ` ${name}="${inAttribute(node.getAttribute(name))}"` : "")).join("");
      const text = /^t[dh]$/.test(tag) ? blocks(node) || "<p></p>" : Array.from(node.children, write).join("\n");
      return `<${tag}${span}>\n${text}\n</${tag}>`;
    }
    if (tag === "p" || tag === "div") return hasBlocks(node) ? blocks(node) : `<p>${inline(node).replace(/<br>$/, "")}</p>`;
    return inline(node);
  }
  return `<div data-schema-version="9">${blocks(editor)}</div>`;
}
