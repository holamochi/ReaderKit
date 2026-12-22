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
  if (message.meta) el.append(drawMeta(message.meta));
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

// What an answer was made with: model, thinking, pages, time and tokens.
function drawMeta({ service, model, effort, pages, all, seconds, input, output, exact }) {
  const k = (n) => (n < 1000 ? String(n) : zh && n >= 10000 ? (n / 10000).toFixed(1) + " 万" : (n / 1000).toFixed(1) + "k");
  const parts = [
    `${service} · ${model}`,
    effort && say("思考", "thinking ") + effortName(effort),
    all ? say("带了全文", "whole paper") : pages ? say(`带了第 ${pages} 页`, `pages ${pages}`) : say("只带了选中内容", "selection only"),
    seconds && say(`${seconds} 秒`, `${seconds} s`),
    input && say(`输入 ${k(input)}、输出 ${k(output)} tokens`, `${k(input)} in, ${k(output)} out`),
  ];
  return make("div", { className: "meta", textContent: parts.filter(Boolean).join(" · "), title: exact || "" });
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
  const reply = await call("chat.send", { chat: chat.id, model: $("model").value, effort: $("effort").value, scope: $("scope").value, ...question, ...more });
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

function onDone({ chat: id, text, meta, failed, problem }) {
  if (!answering || answering.chat !== id) return;
  answering = null;
  setBusy(false);
  if (text) chat.messages.push({ role: "assistant", text, meta });
  if (failed) chat.messages.push({ role: "assistant", text: failed, failed: true });
  drawLog();
  if (problem === "settings") showNotice(failed, [[say("打开设置", "Open Settings"), () => call("settings")]]);
}

// ---- model, thinking, scope ----
let models = { groups: [], chosen: "" };
const EFFORTS = { low: ["低", "low"], medium: ["中", "medium"], high: ["高", "high"], xhigh: ["很高", "very high"], max: ["最高", "highest"] };
const effortName = (e) => (EFFORTS[e] ? say(...EFFORTS[e]) : e);
const modelOf = (value) => models.groups.flatMap((g) => g.models).find((m) => m.value === value);
const option = (value, textContent, more = {}) => make("option", { value, textContent, ...more });

async function loadModels() {
  if (!models.groups.length) $("model").replaceChildren(option("", say("正在读取模型…", "Reading models…")));
  models = await call("models");
  const missing = { signin: say("未登录", "not signed in"), key: say("没填密钥", "no key") };
  $("model").replaceChildren(
    ...models.groups.map((group) =>
      make(
        "optgroup",
        { label: group.name + (missing[group.state] ? `（${missing[group.state]}）` : "") },
        ...group.models.map((m) => option(m.value, m.name + (m.own ? say("（你的默认）", " (your usual one)") : ""), { disabled: group.state !== "ready", title: m.note })),
      ),
    ),
    make("optgroup", { label: "—" }, option("settings", say("添加服务或密钥…", "Add a service or key…"))),
  );
  $("model").value = models.chosen;
  showEfforts();
  await showContext();
  if (!$("settings").hidden) await showOptions();
}

function showEfforts() {
  const model = modelOf($("model").value);
  const usual = model?.usualEffort ? say(`默认（${effortName(model.usualEffort)}）`, `usual (${effortName(model.usualEffort)})`) : say("默认", "usual");
  $("effort").replaceChildren(option("", say("思考：", "Thinking: ") + usual), ...(model?.efforts || []).map((e) => option(e, say("思考：", "Thinking: ") + effortName(e))));
  $("effort").value = model?.efforts.includes(models.effort) ? models.effort : "";
  $("model").title = [models.groups.find((g) => g.models.includes(model))?.name, model?.note].filter(Boolean).join(" · ");
}

let context = null;
const size = (n) => (zh ? (n < 10000 ? `${n} 字符` : `${(n / 10000).toFixed(1)} 万字符`) : `${Math.round(n / 1000)}k characters`);
async function showContext() {
  const mine = paper;
  const next = await call("context", { model: $("model").value });
  if (mine !== paper) return;
  context = next;
  const { all, near, hasText } = context;
  const list = hasText
    ? [
        option("all", all.partial ? say(`第 ${all.pages} 页，全文放不下（${size(all.characters)}）`, `Pages ${all.pages}, all that fits (${size(all.characters)})`) : say(`带上全文（${size(all.characters)}）`, `Whole paper (${size(all.characters)})`)),
        option("near", say(`只带附近第 ${near.pages} 页（${size(near.characters)}）`, `Pages ${near.pages} nearby (${size(near.characters)})`)),
      ]
    : [];
  $("scope").replaceChildren(...list, option("selection", say("只带选中的内容", "Only what I select")));
  $("scope").value = hasText ? models.scope : "selection";
  if (!$("scope").value) $("scope").value = "all";
}

// ---- wishes for the answers ----
async function showOptions() {
  const { chatLanguage, chatDetail, chatInstructions } = await call("options");
  const choice = (label, name, value, list) => {
    const select = make("select", {}, ...list.map(([v, text]) => option(v, text)));
    select.value = value;
    select.addEventListener("change", () => call("option", { name, value: select.value }));
    return make("label", {}, label, select);
  };
  const wishes = make("textarea", { rows: 3, value: chatInstructions, placeholder: say("例如：我做生物方向，少用计算机术语；关键结论加粗。", "For example: I am a biologist, avoid computing jargon. Set key findings in bold.") });
  wishes.addEventListener("change", () => call("option", { name: "chatInstructions", value: wishes.value.trim() }));
  const state = { ready: say("可以使用", "ready"), key: say("还没填 API 密钥", "no API key yet") };
  const services = models.groups.map((g) => {
    const text = make("span", {}, make("strong", { textContent: g.name }), " " + (g.version || "") + " · ");
    if (g.state === "signin") text.append(say("没有登录，请在终端运行 ", "not signed in. Run in a terminal: "), make("code", { textContent: g.hint }));
    else text.append(state[g.state]);
    return make("li", { className: g.state === "ready" ? "" : "off" }, text);
  });
  const manage = make("button", { type: "button", textContent: say("管理服务和密钥…", "Manage services and keys…") });
  manage.addEventListener("click", () => call("settings"));
  const target = context?.host ? (context.isLocal ? say("当前模型在这台电脑上运行，内容不会离开电脑。", "This model runs on your computer. Nothing leaves it.") : say(`提问时，你的问题和所选范围的论文内容会发送到 ${context.host}。`, `Your question and the chosen part of the paper go to ${context.host}.`)) : "";
  $("settings").replaceChildren(
    make("h2", { textContent: say("回答方式", "Answers") }),
    choice(say("语言", "Language"), "chatLanguage", chatLanguage, [["", say("跟随提问", "As the question")], ["zh-CN", "简体中文"], ["en", "English"]]),
    choice(say("详细程度", "Length"), "chatDetail", chatDetail, [["", say("按问题决定", "As needed")], ["short", say("简短", "Short")], ["long", say("详细", "Detailed")]]),
    make("p", { textContent: say("额外要求（每次提问都会带上）", "Other wishes, sent with every question") }),
    wishes,
    make("h2", { textContent: say("服务", "Services") }),
    make("ul", {}, ...services),
    manage,
    make("p", { textContent: target }),
  );
}

$("options").title = say("回答方式和服务", "Answers and services");
$("options").addEventListener("click", () =>
  run(async () => {
    $("settings").hidden = !$("settings").hidden;
    $("options").classList.toggle("on", !$("settings").hidden);
    if (!$("settings").hidden) await showOptions();
  }),
);
$("effort").title = say("思考强度：越高越仔细，也越慢", "How long the model thinks. More is slower");
$("scope").title = say("提问时带上论文的哪些内容", "Which part of the paper goes along");
$("effort").addEventListener("change", (e) => {
  models.effort = e.target.value;
  call("effort", { value: e.target.value });
});
$("scope").addEventListener("change", (e) => {
  models.scope = e.target.value;
  call("scope", { value: e.target.value });
});
// The pages near the current one change while reading.
$("scope").addEventListener("mousedown", () => run(showContext));
$("question").addEventListener("focus", () => paper && run(showContext));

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
    e.target.value = models.chosen;
    return void call("settings");
  }
  models.chosen = e.target.value;
  call("model", { value: e.target.value });
  showEfforts();
  run(async () => {
    await showContext();
    if (!$("settings").hidden) await showOptions();
  });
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
    context = null;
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
