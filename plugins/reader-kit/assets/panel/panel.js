// The sidebar. An ordinary web page without any rights in Zotero: it asks the
// plugin through hostCall() and hears from it through receive().
const $ = (id) => document.getElementById(id);
const make = (name, props = {}, ...children) => {
  const el = Object.assign(document.createElement(name), props);
  el.append(...children);
  return el;
};
const zh = new URLSearchParams(location.search).get("lang") === "zh";
const say = (chinese, english) => (zh ? chinese : english);

const call = (type, data = {}) =>
  new Promise((resolve, reject) =>
    window.hostCall(type, JSON.stringify(data), (error, answer) => (error ? reject(new Error(error)) : resolve(answer ? JSON.parse(answer) : null))),
  );
// Shows what went wrong where the user is looking.
const run = (action) => Promise.resolve().then(action).catch((e) => showNotice(String(e.message || e)));

let paper = null; // { id, title }
let tab = "chat";

// ---- frame ----
document.documentElement.lang = say("zh-CN", "en");
document.querySelector('[data-tab="chat"]').textContent = say("对话", "Chat");
document.querySelector('[data-tab="notes"]').textContent = say("笔记", "Notes");
$("close").title = say("关闭侧边栏", "Close the sidebar");
$("close").addEventListener("click", () => call("close"));
for (const button of document.querySelectorAll("nav button"))
  button.addEventListener("click", () => {
    showTab(button.dataset.tab);
    call("tab", { tab });
  });

function showTab(name) {
  tab = name;
  for (const button of document.querySelectorAll("nav button")) button.classList.toggle("on", button.dataset.tab === tab);
  $("chat").hidden = tab !== "chat";
  $("notes").hidden = tab !== "notes";
}

function showNotice(text, buttons = []) {
  $("notice").hidden = !text;
  $("notice").replaceChildren(
    text || "",
    ...(buttons.length ? [make("br")] : []),
    ...buttons.map(([label, action]) => {
      const button = make("button", { textContent: label, type: "button" });
      button.addEventListener("click", () => {
        showNotice("");
        run(action);
      });
      return button;
    }),
  );
}

// ---- chat ----
let chat = null; // { id, messages: [{ role, text, quotes, images }] }
let answering = null; // { element, text }
let attached = [];
$("new-chat").title = say("新对话", "New chat");
$("delete-chat").title = say("删除这个对话", "Delete this chat");
$("question").placeholder = say("问这篇论文…（回车发送，Shift+回车换行）", "Ask about this paper… (Enter sends, Shift+Enter breaks the line)");
$("model").title = say("使用的服务和模型", "Service and model");

async function loadChats(id) {
  const chats = await call("chat.list");
  $("chats").replaceChildren(
    make("option", { value: "", textContent: say("新对话", "New chat") }),
    ...chats.map((c) => make("option", { value: c.id, textContent: c.title })),
  );
  const wanted = id ?? chats[0]?.id ?? "";
  $("chats").value = wanted;
  await openChat(wanted || null);
}

async function openChat(id) {
  const { messages, running } = id ? await call("chat.open", { id }) : { messages: [], running: null };
  chat = { id, messages };
  answering = null;
  $("delete-chat").hidden = !id;
  showNotice("");
  drawLog();
  setBusy(false);
  // An answer goes on while another paper is on screen.
  if (running !== null) waitForAnswer(running);
}

function waitForAnswer(text = "") {
  answering = { element: make("div", { className: "message" }, make("div", { className: "body answer waiting" })), text, chat: chat.id };
  if (text) answering.element.firstChild.innerHTML = renderAnswer(text);
  $("log").append(answering.element);
  $("log").scrollTop = $("log").scrollHeight;
  setBusy(true);
}

function drawLog() {
  const log = $("log");
  log.replaceChildren(...chat.messages.map(drawMessage));
  if (!chat.messages.length) {
    const start = make("div", { className: "start" }, make("p", { textContent: say("可以直接问，也可以先在论文里选中一段文字再问。", "Ask anything, or select some text in the paper first.") }));
    for (const question of [
      say("这篇论文解决了什么问题？怎么解决的？", "Which problem does this paper solve, and how?"),
      say("主要实验和结论是什么？给出对应页码。", "What are the main experiments and findings? Name the pages."),
      say("有哪些局限和可疑的地方？", "What are its limits and weak points?"),
      say("列出理解这篇论文需要的背景知识。", "What background do I need to understand it?"),
    ]) {
      const button = make("button", { textContent: question });
      button.addEventListener("click", () => send(question));
      start.append(button);
    }
    log.append(start);
  }
  log.scrollTop = log.scrollHeight;
}

const drawQuote = ({ text, page }) =>
  make("span", { className: "quote", textContent: (page ? say(`第 ${page} 页：`, `p. ${page}: `) : "") + (text.length > 220 ? text.slice(0, 220) + "…" : text) });

function drawMessage(message, index) {
  const isUser = message.role === "user";
  const el = make("div", { className: "message " + (isUser ? "user" : message.failed ? "failed" : "") });
  for (const quote of message.quotes || []) el.append(drawQuote(quote));
  for (const src of message.images || []) el.append(make("img", { src, alt: "" }));
  if (isUser) {
    el.append(message.text);
    return el;
  }
  const body = make("div", { className: "body answer" });
  if (message.failed) body.textContent = message.text;
  else body.innerHTML = renderAnswer(message.text);
  el.append(body);
  const tools = make("div", { className: "tools" });
  const add = (label, action) => {
    const button = make("button", { textContent: label });
    button.addEventListener("click", () => run(() => action(button)));
    tools.append(button);
  };
  const done = (button) => {
    const label = button.textContent;
    button.textContent = say("好了 ✓", "Done ✓");
    setTimeout(() => (button.textContent = label), 1200);
  };
  if (!message.failed) {
    add(say("复制", "Copy"), async (b) => {
      await call("copy", { text: message.text });
      done(b);
    });
    add(say("存到笔记", "Add to note"), async (b) => {
      await addToNote(fromAnswer(message.text));
      done(b);
    });
  }
  if (index === chat.messages.length - 1) add(message.failed ? say("重试", "Retry") : say("重新回答", "Answer again"), () => answerAgain());
  el.append(tools);
  return el;
}

// The HTML of an answer as blocks of a note.
function fromAnswer(text) {
  const holder = make("div");
  holder.innerHTML = renderAnswer(text);
  for (const a of holder.querySelectorAll('a[href^="#page="]')) a.href = paper.link + "?page=" + a.getAttribute("href").slice(6);
  return holder.innerHTML;
}

function drawAttached() {
  $("attached").replaceChildren(
    ...attached.map((item) => {
      const remove = make("button", { className: "icon", type: "button", textContent: "✕", title: say("移除", "Remove") });
      remove.addEventListener("click", () => {
        attached = attached.filter((a) => a !== item);
        drawAttached();
      });
      return make("div", { className: "item" }, item.image ? make("img", { src: item.image, alt: "" }) : drawQuote(item), remove);
    }),
  );
}

function setBusy(on) {
  $("send").textContent = on ? say("停止", "Stop") : say("发送", "Send");
  $("send").classList.toggle("stop", on);
}

async function send(text = $("question").value.trim(), more = {}) {
  if (answering) return;
  const quotes = attached.filter((a) => a.text).map(({ text, page }) => ({ text, page }));
  const images = attached.filter((a) => a.image).map((a) => a.image);
  if (!text && !quotes.length && !images.length) return;
  text ||= images.length ? say("解释这张图。", "Explain this image.") : say("解释选中的内容。", "Explain the selected text.");
  await ask({ text, quotes, images }, more);
}

// Sends a question. The plugin answers with events until "chat.done".
async function ask(question, more = {}) {
  showNotice("");
  const reply = await call("chat.send", { chat: chat.id, model: $("model").value, ...question, ...more });
  if (reply.problem === "service")
    return showNotice(say("还没有可用的模型服务。", "No model service is set up yet."), [[say("打开设置", "Open Settings"), () => call("settings")]]);
  if (reply.problem === "consent")
    return showNotice(
      say(`这篇像是审稿论文，通常有保密要求。提问会把正文发送到 ${reply.host}。`, `This looks like a paper under review, which is usually confidential. Asking sends its text to ${reply.host}.`),
      [[say("继续", "Continue"), () => ask(question, { ...more, consent: true })]],
    );
  if (reply.problem) return showNotice(reply.text);
  $("question").value = "";
  resize();
  attached = [];
  drawAttached();
  if (!more.again) chat.messages.push({ role: "user", ...question });
  const isNew = !chat.id;
  chat.id = reply.chat;
  drawLog();
  if (isNew) {
    $("chats").append(make("option", { value: reply.chat, textContent: reply.title }));
    $("chats").value = reply.chat;
    $("delete-chat").hidden = false;
  }
  if (reply.partial) showNotice(reply.partial);
  waitForAnswer();
}

async function answerAgain() {
  while (chat.messages.length && chat.messages.at(-1).role !== "user") chat.messages.pop();
  const last = chat.messages.at(-1);
  if (last) await ask({ text: last.text, quotes: last.quotes, images: last.images }, { again: true });
}

let drawing = false;
function onDelta({ chat: id, text }) {
  if (!answering || answering.chat !== id) return;
  answering.text += text;
  if (drawing) return;
  drawing = true;
  setTimeout(() => {
    drawing = false;
    if (!answering) return;
    const log = $("log");
    const atEnd = log.scrollTop + log.clientHeight > log.scrollHeight - 60;
    const body = answering.element.firstChild;
    body.innerHTML = renderAnswer(answering.text);
    if (atEnd) log.scrollTop = log.scrollHeight;
  }, 80);
}

function onDone({ chat: id, text, failed, problem }) {
  if (!answering || answering.chat !== id) return;
  answering = null;
  setBusy(false);
  if (text) chat.messages.push({ role: "assistant", text });
  if (failed) chat.messages.push({ role: "assistant", text: failed, failed: true });
  drawLog();
  if (problem === "settings") showNotice(failed, [[say("打开设置", "Open Settings"), () => call("settings")]]);
}

async function loadModels() {
  const { list, chosen } = await call("models");
  $("model").replaceChildren(...list.map((m) => make("option", { value: m.value, textContent: m.label })), make("option", { value: "settings", textContent: say("设置服务…", "Set up services…") }));
  if (chosen) $("model").value = chosen;
}

const resize = () => {
  $("question").style.height = "";
  $("question").style.height = Math.min(180, $("question").scrollHeight + 2) + "px";
};
$("question").addEventListener("input", resize);
$("question").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  run(() => send());
});
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  run(() => (answering ? call("chat.stop", { chat: answering.chat }) : send()));
});
$("chats").addEventListener("change", (e) => run(() => openChat(Number(e.target.value) || null)));
$("new-chat").addEventListener("click", () => {
  $("chats").value = "";
  run(() => openChat(null));
  $("question").focus();
});
$("delete-chat").addEventListener("click", () =>
  showNotice(say("删除这个对话？删除后无法恢复。", "Delete this chat? This cannot be undone."), [
    [say("删除", "Delete"), async () => { await call("chat.delete", { id: chat.id }); await loadChats(); }],
    [say("取消", "Cancel"), () => {}],
  ]),
);
$("model").addEventListener("change", (e) => {
  if (e.target.value === "settings") {
    run(loadModels);
    return void call("settings");
  }
  call("model", { value: e.target.value });
});
$("log").addEventListener("click", (e) => {
  const link = e.target.closest("a[href]");
  if (!link) return;
  e.preventDefault();
  call("link", { href: link.getAttribute("href") });
});

// ---- notes ----
let note = null; // { id }
let saving = 0;
let dirty = false;
const editor = createEditor($("editor"), {
  say,
  onChange: () => {
    dirty = true;
    clearTimeout(saving);
    saving = setTimeout(() => run(saveNote), 700);
    $("note-state").textContent = say("正在编辑…", "Editing…");
  },
  saveImage: async (url) => {
    await ensureNote();
    return (await call("note.image.save", { id: note.id, url })).key;
  },
  loadImage: (key) => call("note.image", { id: note.id, key }),
  onLink: (href, text) => call("link", { href, text }),
});
$("editor").dataset.hint = say("写点什么，或打 / 选择格式", "Write, or type / for formats");
$("new-note").title = say("新建笔记", "New note");
$("open-note").title = say("用 Zotero 打开", "Open in Zotero");

async function loadNotes(id) {
  const notes = await call("note.list");
  $("note-list").replaceChildren(...(notes.length ? [] : [make("option", { value: "", textContent: say("新笔记", "New note") })]), ...notes.map((n) => make("option", { value: n.id, textContent: n.title })));
  await openNote(id ?? notes[0]?.id ?? null);
}

async function openNote(id) {
  await saveNote();
  note = id ? await call("note.open", { id }) : { id: null, html: "" };
  $("note-list").value = note.id ?? "";
  $("open-note").hidden = !note.id;
  dirty = false;
  editor.load(fromZoteroNote(note.html));
  $("note-state").textContent = note.id ? say("已保存在 Zotero 里", "Saved in Zotero") : "";
}

async function ensureNote() {
  if (note?.id) return;
  const { id, title } = await call("note.new", { paper: paper.id });
  note = { ...note, id };
  $("open-note").hidden = false;
  if (!$("note-list").value) $("note-list").replaceChildren();
  $("note-list").prepend(make("option", { value: id, textContent: title }));
  $("note-list").value = id;
}

async function saveNote() {
  clearTimeout(saving);
  if (!dirty || !note) return;
  dirty = false;
  const html = editor.read();
  await ensureNote();
  const { title } = await call("note.save", { id: note.id, html });
  const option = Array.from($("note-list").options).find((o) => o.value === String(note.id));
  if (option) option.textContent = title;
  $("note-state").textContent = say("已保存在 Zotero 里", "Saved in Zotero");
}

async function addToNote(html) {
  if (!note) await loadNotes();
  editor.insert(html);
  await saveNote();
}

$("note-list").addEventListener("change", (e) => run(() => openNote(Number(e.target.value) || null)));
$("new-note").addEventListener("click", () =>
  run(async () => {
    await openNote(null);
    await ensureNote();
    $("editor").focus();
  }),
);
$("open-note").addEventListener("click", () => run(() => saveNote().then(() => call("note.show", { id: note.id }))));
window.addEventListener("blur", () => run(saveNote));

// ---- from the plugin ----
const events = {
  features: ({ chat, notes }) => {
    document.querySelector('[data-tab="chat"]').hidden = !chat;
    document.querySelector('[data-tab="notes"]').hidden = !notes;
    if (!(tab === "chat" ? chat : notes)) showTab(chat ? "chat" : "notes");
  },
  async paper(data) {
    await saveNote();
    paper = data.paper;
    document.querySelector(".paper").textContent = paper?.title || "";
    document.querySelector(".paper").title = paper?.title || "";
    attached = [];
    drawAttached();
    setBusy(false);
    note = null;
    if (!paper) return;
    await Promise.all([loadChats(), loadNotes(), loadModels()]);
  },
  show: ({ tab: name }) => {
    showTab(name);
    (name === "chat" ? $("question") : $("editor")).focus();
  },
  models: loadModels,
  quote: ({ text, page }) => {
    attached.push({ text, page });
    drawAttached();
    events.show({ tab: "chat" });
  },
  image: ({ url }) => {
    attached.push({ image: url });
    drawAttached();
    events.show({ tab: "chat" });
  },
  excerpt: ({ text, page }) => {
    const source = page ? ` <a href="${escapeHTML(paper.link)}?page=${Number(page)}">(${say(`第 ${Number(page)} 页`, `p. ${Number(page)}`)})</a>` : "";
    showTab("notes");
    return addToNote(`<blockquote><p>${escapeHTML(text)}${source}</p></blockquote><p><br></p>`);
  },
  // The note was changed elsewhere, for example in Zotero's own editor.
  noteChanged: ({ id, html }) => {
    if (note?.id !== id || dirty) return;
    note.html = html;
    editor.load(fromZoteroNote(html));
  },
  notesChanged: async () => {
    if (!dirty) await loadNotes(note?.id);
  },
  "chat.delta": onDelta,
  "chat.done": onDone,
};
window.receive = (type, data) => run(() => events[type](data ? JSON.parse(data) : {}));
setBusy(false);
showTab("chat");
window.ready = true;
