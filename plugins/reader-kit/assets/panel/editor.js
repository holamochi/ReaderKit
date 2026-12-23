// The note editor. It works like the notebook of Guzi Assistant (NoteEditor.tsx,
// Apache License 2.0), rewritten without React: Markdown shortcuts at the start
// of a line, a "/" menu, a bar above a selection, formulas between $ signs.
const SLASH_ITEMS = [
  { id: "h1", icon: "H1", label: ["一级标题", "Heading 1"], keys: "h1 标题 title heading" },
  { id: "h2", icon: "H2", label: ["二级标题", "Heading 2"], keys: "h2 标题 heading" },
  { id: "h3", icon: "H3", label: ["三级标题", "Heading 3"], keys: "h3 标题 heading" },
  { id: "todo", icon: "☑", label: ["待办事项", "To-do"], keys: "todo 待办 清单 task" },
  { id: "ul", icon: "•", label: ["项目列表", "Bulleted list"], keys: "ul 列表 bullet list" },
  { id: "ol", icon: "1.", label: ["编号列表", "Numbered list"], keys: "ol 编号 列表 number list" },
  { id: "quote", icon: "❝", label: ["引用", "Quote"], keys: "quote 引用" },
  { id: "code", icon: "{ }", label: ["代码块", "Code"], keys: "code 代码" },
  { id: "divider", icon: "—", label: ["分隔线", "Divider"], keys: "divider 分隔 hr line" },
  { id: "math", icon: "∑", label: ["数学公式", "Formula"], keys: "math 公式 latex tex formula" },
];
const FORMAT_ITEMS = [
  { kind: "bold", sign: "B", label: ["加粗", "Bold"] },
  { kind: "italic", sign: "I", label: ["斜体", "Italic"] },
  { kind: "strike", sign: "S", label: ["删除线", "Strikethrough"] },
  { kind: "code", sign: "</>", label: ["行内代码", "Code"] },
];

// `onChange` runs after every edit. `saveImage(dataURL)` resolves with the key of
// an attachment of the note. `say(zh, en)` chooses the language.
function createEditor(editor, { say, onChange, saveImage, loadImage, onLink }) {
  const history = createHistory();
  const label = ([zh, en]) => say(zh, en);
  let lastBlock = null;
  let busy = false; // formulas are being rendered, which moves the selection
  let slash = null; // { query, at, index, items }
  let palette = null;
  document.execCommand("defaultParagraphSeparator", false, "p");

  const floating = (id) => {
    const el = Object.assign(document.createElement("div"), { id, className: "floating", hidden: true });
    // A click in a floating bar must not take the selection away.
    el.addEventListener("mousedown", (e) => e.preventDefault());
    document.body.append(el);
    return el;
  };
  const bar = floating("format");
  const menu = floating("slash");

  const setEmpty = () => editor.classList.toggle("empty", !editor.textContent.trim() && !editor.querySelector("img,hr,table,[data-tex],li"));
  function changed(now = false) {
    setEmpty();
    commitHistory(history, editor, now);
    onChange();
  }

  function load(html) {
    editor.innerHTML = html;
    for (const img of editor.querySelectorAll("img[data-key]")) showImage(img);
    resetHistory(history, editor);
    lastBlock = null;
    closeAll();
    setEmpty();
  }
  const showImage = (img) => loadImage(img.dataset.key).then((url) => url && (img.src = url));

  function closeAll() {
    bar.hidden = menu.hidden = true;
    slash = palette = null;
  }

  // ---- formulas ----
  function renderMathIn(block) {
    if (!block || !editor.contains(block)) return;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (!text.parentElement.closest("[data-tex],pre,.atom") && mathSourceRe().test(text.nodeValue)) found.push(text);
    }
    for (const text of found) {
      const parts = document.createDocumentFragment();
      const source = text.nodeValue;
      const re = mathSourceRe();
      let last = 0;
      for (let m = re.exec(source); m; m = re.exec(source)) {
        if (m.index > last) parts.append(source.slice(last, m.index));
        const holder = document.createElement("div");
        holder.innerHTML = renderMath(m[1] ?? m[2], m[1] !== undefined);
        parts.append(holder.firstElementChild);
        last = m.index + m[0].length;
      }
      if (last < source.length) parts.append(source.slice(last));
      text.replaceWith(parts);
    }
    if (found.length) changed(true);
  }

  // A click on a formula shows its source again.
  function openMath(math) {
    const display = math.classList.contains("note-math");
    const source = display ? `$$${math.dataset.tex}$$` : `$${math.dataset.tex}$`;
    const text = document.createTextNode(source);
    if (display) {
      const p = document.createElement("p");
      p.append(text);
      math.replaceWith(p);
    } else math.replaceWith(text);
    getSelection().collapse(text, source.length - (display ? 2 : 1));
    lastBlock = currentBlock(editor);
    editor.focus();
  }

  // ---- blocks ----
  const make = (html) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return holder.firstElementChild;
  };

  function convertBlock(id, block, body) {
    // An empty block needs a <br>, or the caret jumps to the line before it.
    const fill = (el) => (body ? el.append(body) : el.append(document.createElement("br")));
    let node;
    let caret;
    if (/^h[1-3]$/.test(id)) fill((caret = node = make(`<${id}></${id}>`)));
    else if (id === "quote") {
      node = make("<blockquote><p></p></blockquote>");
      fill((caret = node.firstChild));
    } else if (id === "code") {
      node = make("<pre><code></code></pre>");
      fill((caret = node.firstChild));
    } else if (id === "divider") node = make("<hr>");
    else if (id === "math") {
      node = make("<p></p>");
      const text = document.createTextNode(`$$${body}$$`);
      node.append(text);
      block.replaceWith(node);
      getSelection().collapse(text, 2);
      lastBlock = node;
      editor.focus();
      return changed(true);
    } else if (id === "todo") {
      node = make('<ul class="note-todo"><li data-checked="false"><input type="checkbox" contenteditable="false"><span></span></li></ul>');
      fill((caret = node.querySelector("span")));
    } else {
      node = make(`<${id}><li></li></${id}>`);
      fill((caret = node.firstChild));
    }
    // In a list, only the item changes: the list is split around it.
    const list = block.localName === "li" && block.closest("ul,ol");
    if (list && editor.contains(list)) {
      const rest = list.cloneNode(false);
      while (block.nextSibling) rest.append(block.nextSibling);
      block.remove();
      list.after(node);
      if (rest.children.length) node.after(rest);
      if (!list.children.length) list.remove();
    } else if (block === editor) editor.replaceChildren(node);
    else block.replaceWith(node);
    // Behind these two the caret needs a place to go.
    if (id === "code" || id === "divider") {
      const tail = make("<p><br></p>");
      node.after(tail);
      caret ||= tail;
    }
    placeCaret(caret, !!body);
    lastBlock = currentBlock(editor);
    editor.focus();
    changed(true);
  }

  // "# ", "- ", "1. " and so on at the start of a block.
  function applyRule() {
    const block = currentBlock(editor);
    const selection = getSelection();
    if (!block || !selection.isCollapsed || block.closest("pre")) return false;
    const range = selection.getRangeAt(0);
    const before = range.cloneRange();
    before.selectNodeContents(block);
    before.setEnd(range.endContainer, range.endOffset);
    // Chinese input methods type these signs in full width.
    const typed = before.toString().replace(/[＃》【】－＊]/g, (c) => ({ "＃": "#", "》": ">", "【": "[", "】": "]", "－": "-", "＊": "*" })[c]);
    const kind = markdownBlockRule(typed);
    if (!kind) return false;
    convertBlock(kind, block, block.textContent.slice(before.toString().length).trim());
    return true;
  }

  // Enter in an empty item ends the list, Enter in a to-do makes the next one.
  function onEnter(e) {
    const block = currentBlock(editor);
    const li = block?.closest("li");
    if (block?.closest("pre")) {
      e.preventDefault();
      const code = block.closest("pre");
      const atEnd = getSelection().isCollapsed && /\n$/.test(codeOf(code)) && caretAtEnd(code);
      if (!atEnd) return void document.execCommand("insertText", false, "\n");
      code.querySelector("code").textContent = codeOf(code).replace(/\n+$/, "");
      const next = code.nextElementSibling?.localName === "p" ? code.nextElementSibling : make("<p><br></p>");
      if (!next.isConnected) code.after(next);
      placeCaret(next, false);
      return changed(true);
    }
    const quote = !li && block?.closest("blockquote");
    if (quote && !block.textContent.trim() && block.parentNode === quote && !block.nextElementSibling) {
      // A second Enter at the end leaves the quote.
      e.preventDefault();
      block.remove();
      const p = make("<p><br></p>");
      quote.after(p);
      if (!quote.textContent.trim()) quote.remove();
      placeCaret(p, false);
      return changed(true);
    }
    if (!li || !li.closest(".note-todo")) return;
    e.preventDefault();
    const list = li.closest("ul");
    if (!li.textContent.trim()) {
      const rest = list.cloneNode(false);
      while (li.nextSibling) rest.append(li.nextSibling);
      li.remove();
      const p = make("<p><br></p>");
      list.after(p);
      if (rest.children.length) p.after(rest);
      if (!list.children.length) list.remove();
      placeCaret(p, false);
    } else {
      const next = make('<ul><li data-checked="false"><input type="checkbox" contenteditable="false"><span></span></li></ul>').firstChild;
      const range = getSelection().getRangeAt(0);
      range.deleteContents();
      range.setEnd(li, li.childNodes.length);
      const tail = range.extractContents();
      const span = next.querySelector("span");
      if (tail.textContent) span.append(...Array.from(tail.childNodes));
      else span.append(document.createElement("br"));
      li.after(next);
      placeCaret(span, false);
    }
    changed(true);
  }
  function caretAtEnd(el) {
    const range = getSelection().getRangeAt(0).cloneRange();
    range.setEnd(el, el.childNodes.length);
    return !range.toString().trim();
  }

  // ---- "/" menu ----
  function updateSlash() {
    const selection = getSelection();
    const node = selection.isCollapsed && selection.anchorNode;
    const match = node?.nodeType === 3 && editor.contains(node) && !node.parentElement.closest("pre") && node.data.slice(0, selection.anchorOffset).match(/(?:^|\s)\/([^\s/]*)$/);
    const items = match ? SLASH_ITEMS.filter((i) => (label(i.label) + " " + i.keys).toLowerCase().includes(match[1].toLowerCase())) : [];
    if (!items.length) {
      menu.hidden = true;
      return void (slash = null);
    }
    slash = { items, index: Math.min(slash?.index || 0, items.length - 1), at: selection.anchorOffset - match[1].length - 1, length: match[1].length + 1, node };
    menu.replaceChildren(
      ...items.map((item, i) => {
        const button = Object.assign(document.createElement("button"), { className: i === slash.index ? "on" : "" });
        for (const text of [item.icon, label(item.label)]) button.append(Object.assign(document.createElement("span"), { textContent: text }));
        button.addEventListener("click", () => applySlash(item.id));
        return button;
      }),
    );
    menu.hidden = false;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const below = rect.bottom + 6 + menu.offsetHeight < innerHeight;
    menu.style.left = Math.max(6, Math.min(rect.left, innerWidth - menu.offsetWidth - 6)) + "px";
    menu.style.top = (below ? rect.bottom + 6 : Math.max(6, rect.top - menu.offsetHeight - 6)) + "px";
    menu.children[slash.index]?.scrollIntoView({ block: "nearest" });
  }

  function applySlash(id) {
    const { node, at, length } = slash;
    node.data = node.data.slice(0, at) + node.data.slice(at + length);
    getSelection().collapse(node, at);
    const block = currentBlock(editor) || editor;
    menu.hidden = true;
    slash = null;
    convertBlock(id, block, block.textContent.trim());
  }

  // ---- bar above a selection ----
  function updateBar() {
    const range = editorSelectionRange(editor);
    if (!range || range.toString().trim() === "" || currentBlock(editor)?.closest("pre")) {
      bar.hidden = true;
      return void (palette = null);
    }
    const button = (sign, title, action, on) => {
      const b = Object.assign(document.createElement("button"), { title, className: on ? "on" : "" });
      if (typeof sign === "string") b.textContent = sign;
      else b.append(sign);
      b.addEventListener("click", action);
      return b;
    };
    const format = (kind, value) => {
      applyInlineFormat(editor, kind, value);
      changed(true);
      updateBar();
    };
    const toggle = (kind) => () => {
      palette = palette === kind ? null : kind;
      updateBar();
    };
    const swatch = Object.assign(document.createElement("span"), { textContent: "A", className: "note-mark note-mark-yellow" });
    const items = [
      ...FORMAT_ITEMS.map((f) => button(f.sign, label(f.label), () => format(f.kind))),
      button("A", say("文字颜色", "Text color"), toggle("color"), palette === "color"),
      button(swatch, say("高亮", "Highlight"), toggle("mark"), palette === "mark"),
      button("⌫", say("清除格式", "Clear formatting"), () => format("clear")),
    ];
    items[1].style.fontStyle = "italic";
    items[2].style.textDecoration = "line-through";
    items[0].style.fontWeight = "700";
    if (palette) {
      const colors = Object.assign(document.createElement("div"), { className: "colors" });
      for (const name of NOTE_COLORS) {
        const b = button("", say(COLOR_LABELS[name], name), () => format(palette, name));
        b.style.background = palette === "mark" ? `var(--mark-${name})` : `var(--${name})`;
        colors.append(b);
      }
      items.push(colors);
    }
    bar.replaceChildren(...items);
    bar.hidden = false;
    const place = floatingBarPosition(range, { width: bar.offsetWidth, height: bar.offsetHeight }, editor.parentElement.getBoundingClientRect().top);
    if (!place) return void (bar.hidden = true);
    bar.style.left = Math.max(6, place.left) + "px";
    bar.style.top = place.top + "px";
  }

  // ---- events ----
  document.addEventListener("selectionchange", () => {
    if (busy || !editor.isConnected) return;
    const selection = getSelection();
    if (!selection.rangeCount || !editor.contains(selection.anchorNode)) return;
    const block = currentBlock(editor);
    if (lastBlock && lastBlock !== block) {
      busy = true;
      renderMathIn(lastBlock);
      busy = false;
    }
    lastBlock = block;
    updateBar();
    updateSlash();
  });
  editor.addEventListener("blur", () => {
    busy = true;
    renderMathIn(lastBlock);
    busy = false;
    lastBlock = null;
    setTimeout(() => document.activeElement !== editor && closeAll(), 0);
  });
  editor.addEventListener("beforeinput", (e) => {
    // Not in keydown: with an input method, the key of a space is not a space there.
    if (e.inputType === "insertText" && /^[ \u3000]$/.test(e.data) && applyRule()) return e.preventDefault();
    if (e.inputType !== "historyUndo" && e.inputType !== "historyRedo") return;
    e.preventDefault();
    if (stepHistory(history, editor, e.inputType === "historyUndo" ? -1 : 1)) onChange();
  });
  editor.addEventListener("input", () => {
    // Without a block, text typed into an empty editor would stay bare.
    if (editor.firstChild?.nodeType === 3) document.execCommand("formatBlock", false, "p");
    changed();
    updateSlash();
  });
  editor.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (slash) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) {
        e.preventDefault();
        slash.index = (slash.index + step + slash.items.length) % slash.items.length;
        return updateSlash();
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        return applySlash(slash.items[slash.index].id);
      }
    }
    if (e.key === "Escape") return closeAll();
    if (e.key === "Enter" && !e.shiftKey) return onEnter(e);
    if (e.key === "Tab" && currentBlock(editor)?.closest("li")) {
      e.preventDefault();
      document.execCommand(e.shiftKey ? "outdent" : "indent");
      return changed(true);
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "z" || key === "y") {
      e.preventDefault();
      if (stepHistory(history, editor, key === "y" || e.shiftKey ? 1 : -1)) onChange();
    } else if (key === "b" || key === "i") {
      e.preventDefault();
      applyInlineFormat(editor, key === "b" ? "bold" : "italic");
      changed(true);
    }
  });
  editor.addEventListener("click", (e) => {
    const math = e.target.closest("[data-tex]");
    if (math) return openMath(math);
    if (e.target.localName === "input") {
      const li = e.target.closest("li");
      li.dataset.checked = String(e.target.checked);
      e.target.toggleAttribute("checked", e.target.checked);
      return changed(true);
    }
    const link = e.target.closest("a[href]");
    if (link) {
      e.preventDefault();
      // The words of an excerpt lead back to their paragraph.
      const quote = link.closest("blockquote")?.cloneNode(true);
      for (const a of quote?.querySelectorAll("a") || []) a.remove();
      onLink(link.getAttribute("href"), quote?.textContent.trim() || "");
    }
  });

  const readImage = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  async function insertImages(files) {
    for (const file of files) {
      const url = await readImage(file);
      const key = await saveImage(url);
      if (!key) continue;
      const img = Object.assign(document.createElement("img"), { src: url, alt: "" });
      img.dataset.key = key;
      img.dataset.raw = `<img data-attachment-key="${key}">`;
      const range = getSelection().rangeCount && editor.contains(getSelection().anchorNode) ? getSelection().getRangeAt(0) : null;
      if (range) {
        range.deleteContents();
        range.insertNode(img);
        range.setStartAfter(img);
        range.collapse(true);
      } else editor.append(img);
    }
    changed(true);
  }
  const imagesIn = (data) => Array.from(data?.files || []).filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
  editor.addEventListener("paste", (e) => {
    e.preventDefault();
    const files = imagesIn(e.clipboardData);
    if (files.length) return void insertImages(files);
    // Only text comes in from outside, never foreign HTML.
    const lines = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
    if (currentBlock(editor)?.closest("pre")) document.execCommand("insertText", false, lines);
    else {
      const blocks = lines.split(/\n{2,}/).map((b) => b.split("\n").map(escapeHTML).join("<br>"));
      document.execCommand("insertHTML", false, blocks.length > 1 ? blocks.map((b) => `<p>${b}</p>`).join("") : blocks[0]);
    }
  });
  editor.addEventListener("dragover", (e) => imagesIn(e.dataTransfer).length && e.preventDefault());
  editor.addEventListener("drop", (e) => {
    const files = imagesIn(e.dataTransfer);
    if (!files.length) return;
    e.preventDefault();
    insertImages(files);
  });

  return {
    load,
    // The same note, changed elsewhere. The caret stays where it was.
    reload(html) {
      const selection = getSelection();
      const inside = document.activeElement === editor && selection.rangeCount && editor.contains(selection.anchorNode);
      // Which block and how far into it. Letters alone do not tell empty lines apart.
      const index = inside ? Array.from(editor.children).findIndex((block) => block.contains(selection.anchorNode)) : -1;
      const caret = index >= 0 && caretOffsets(editor.children[index]);
      load(html);
      const block = caret && editor.children[Math.min(index, editor.children.length - 1)];
      if (!block) return;
      if (block.textContent) restoreCaret(block, caret);
      else placeCaret(block, false);
      lastBlock = currentBlock(editor);
    },
    // The caret in the first line, not beside it.
    focus(options) {
      editor.focus(options);
      const { anchorNode } = getSelection();
      if (editor.firstElementChild && (!anchorNode || anchorNode === editor || !editor.contains(anchorNode))) placeCaret(editor.firstElementChild, false);
    },
    read: () => {
      // Formulas that are still being typed are saved as formulas.
      const copy = editor.cloneNode(true);
      return toZoteroNote(copy);
    },
    // Puts blocks behind the one with the caret, or at the end.
    insert(html) {
      const holder = document.createElement("div");
      holder.innerHTML = html;
      const nodes = Array.from(holder.childNodes);
      const block = currentBlock(editor);
      let at = block;
      while (at && at.parentNode !== editor) at = at.parentNode;
      const isBlank = (el) => el && el.localName === "p" && !el.textContent.trim() && !el.querySelector("img,[data-tex]");
      if (isBlank(at)) at.replaceWith(...nodes);
      else if (at) at.after(...nodes);
      else {
        if (isBlank(editor.lastElementChild)) editor.lastElementChild.remove();
        editor.append(...nodes);
      }
      const last = nodes.at(-1);
      placeCaret(last);
      last.scrollIntoView?.({ block: "nearest" });
      changed(true);
    },
  };
}
