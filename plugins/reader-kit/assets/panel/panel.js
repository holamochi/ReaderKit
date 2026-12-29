// The sidebar. An ordinary web page without any rights in Zotero: it asks the
// plugin through hostCall() and hears from it through receive().
const zh = new URLSearchParams(location.search).get("lang") === "zh";
const say = (chinese, english) => (zh ? chinese : english);

const call = (type, data = {}) =>
  new Promise((resolve, reject) =>
    window.hostCall(type, JSON.stringify(data), (error, answer) => (error ? reject(new Error(error)) : resolve(answer ? JSON.parse(answer) : null))),
  );
// Shows what went wrong where the user is looking.
const report = (e) => (tab === "notes" ? tellNote : tab === "chat" ? showNotice : libraryPage.say)(String(e.message || e));
const run = (action) => Promise.resolve().then(action).catch(report);

let paper = null; // { id, title }
let tab = "chat";
let shownLibrary; // which of the tabs with a library, if Zotero has several
let place = "reader"; // or "library"
let kept = "paper"; // the tab to go back to when something is chosen in the library
let unread = false; // the chats and notes of this paper are read when they are looked at

// ---- frame ----
document.documentElement.lang = say("zh-CN", "en");
const TABS = ["overview", "paper", "chat", "notes"];
const tabButton = (name) => document.querySelector(`[data-tab="${name}"]`);
tabButton("overview").append(icon("shelf"), make("i", { className: "mark" }));
tabButton("overview").title = say("总览", "Overview");
tabButton("overview").setAttribute("aria-label", say("总览", "Overview"));
tabButton("paper").textContent = say("文献", "Paper");
tabButton("chat").textContent = say("对话", "Chat");
tabButton("notes").textContent = say("笔记", "Notes");
dress($("close"), "close", "", { title: say("关闭侧边栏", "Close the sidebar") });
$("close").addEventListener("click", () => call("close"));
for (const name of TABS)
  tabButton(name).addEventListener("click", () => {
    if (name !== "overview") kept = name;
    showTab(name);
    call("tab", { tab });
  });
dress($("arrange"), "sliders", "", { title: say("自定义面板", "Arrange the panel") });
$("arrange").addEventListener("click", () => run(() => libraryPage.show(libraryPage.isArranging() ? tab : "arrange")));
const libraryPage = createLibraryPage({
  sheet: $("sheet"),
  bar: $("pill"),
  scopes: $("scopes"),
  arrange: $("arrange"),
  badge: (isOn) => tabButton("overview").classList.toggle("filtered", isOn),
  tell: {
    floor: () => tellFloor(),
    inReader: () => place === "reader",
    canAsk: () => !tabButton("chat").hidden,
    // The chosen papers in one chat, the first as the one that is asked about.
    async together() {
      const { paper: first, others } = await call("papers.together");
      tabButton("chat").classList.remove("away");
      showTab("chat");
      run(() => events.paper({ paper: first, selection: null, others }));
      $("question").focus({ preventScroll: true });
    },
  },
});

// The cat of the window sits in its lower right corner, which is that of this
// page. It has to know how high the things reach that can be clicked there.
let floor = 0;
function tellFloor() {
  const line = $(tab === "notes" ? "note-pill" : "pill");
  const height = tab === "chat" ? $("chat").clientHeight - $("prompts").offsetTop : isShown(line) ? line.offsetHeight + 14 : 0;
  // The page can be measured before the plugin listens.
  if (height === floor || !window.hostCall) return;
  floor = height;
  call("floor", { height });
}
const footWatch = new ResizeObserver(() => tellFloor());
for (const id of ["prompts", "composer", "chat"]) footWatch.observe($(id));

// Cmd or Ctrl with +, - and 0 change the size of the page, as they do for a
// paper. The reader sees by how much.
let zoomShown = 0;
document.addEventListener(
  "keydown",
  (e) => {
    const step = zoomStep(e, /^Mac/.test(navigator.platform));
    if (step === null) return;
    e.preventDefault();
    e.stopPropagation();
    const wasAtEnd = isAtEnd();
    run(async () => {
      $("zoom").textContent = `${await call("zoom", { step })}%`;
      resize();
      if (wasAtEnd) goToEnd();
      reveal($("zoom"), true, "scale(0.94)");
      clearTimeout(zoomShown);
      zoomShown = setTimeout(() => reveal($("zoom"), false, "scale(0.94)"), 1100);
    });
  },
  true,
);

// The tabs lie side by side, and come and go that way.
function showTab(name) {
  const part = name === "overview" || name === "paper" ? "library" : name;
  const isNew = $(part).hidden;
  const [old, chosen] = [tabButton(tab), tabButton(name)];
  const way = Math.sign(TABS.indexOf(name) - TABS.indexOf(tab));
  tab = name;
  for (const id of TABS) tabButton(id).setAttribute("aria-pressed", String(id === tab));
  for (const id of ["library", "chat", "notes"]) $(id).hidden = part !== id;
  for (const id of ["history", "new-chat", "options"]) $(id).hidden = tab !== "chat";
  $("arrange").hidden = part !== "library";
  if (part === "library") run(() => libraryPage.show(name));
  else {
    libraryPage.hide();
    if (unread) run(readPaper);
  }
  tellFloor();
  if (old === chosen) return;
  glide(old, chosen);
  if (!isNew) return;
  arrive($(part), `translateX(${way * 18}px)`);
  if (name === "chat") for (const id of ["history", "new-chat", "options"]) arrive($(id));
}

// The chats and notes of the paper, and what a question would send.
async function readPaper() {
  unread = false;
  run(showPlace);
  await Promise.all([loadChats(), loadNotes(), loadModels()]);
}

function showNotice(text, buttons = []) {
  // The words stay until the notice is gone.
  if (!text) return reveal($("notice"), false);
  reveal($("notice"), true, "translateY(10px)");
  $("notice").replaceChildren(
    text,
    ...(buttons.length ? [make("br")] : []),
    ...buttons.map(([label, action]) => {
      const button = make("button", { className: "capsule", textContent: label, type: "button" });
      button.addEventListener("click", () => {
        showNotice("");
        run(action);
      });
      return button;
    }),
  );
}

// ---- where the reader is ----
$("place").querySelector(".tile").append(icon("paper"));
$("place").title = say("跳到论文的某一节", "Go to a section of the paper");
async function showPlace() {
  const mine = paper;
  if (!mine || tab !== "chat" || document.hidden) return;
  const { section, page, pages } = await call("place");
  if (mine !== paper) return;
  $("place").querySelector("strong").textContent = mine.title;
  $("place").querySelector("small").textContent = [section, pages && say(`第 ${page} 页，共 ${pages} 页`, `p. ${page} of ${pages}`)].filter(Boolean).join(" · ");
  $("place").querySelector("b").style.width = pages ? (100 * page) / pages + "%" : 0;
}
setInterval(() => showPlace().catch(() => {}), 1000);
$("place").addEventListener("click", () =>
  run(async () => {
    const sections = await call("sections");
    openMenu(
      $("place"),
      [sections.length ? { title: say("跳到", "Go to"), items: sections.map((s) => ({ value: s.path, label: s.text, about: say(`第 ${s.page} 页`, `p. ${s.page}`) })) } : { note: say("这篇论文没有可以跳转的章节。", "This paper has no sections to go to.") }],
      (path) => call("go", { path }).then(showPlace),
    );
  }),
);

// ---- chat ----
let chat = null; // { id, messages: [{ role, text, quotes, images, meta }] }
let chats = []; // [{ id, title, changed }]
let answering = null; // { element, body, box, text, thoughts, chat, since }
let attached = []; // quotes { text, page }, images { image } and papers { id, title, characters }
let selected = null; // the text that is selected in the paper right now
dress($("history"), "history", say("历史", "History"));
dress($("new-chat"), "chat", say("新对话", "New chat"));

async function loadChats(id) {
  chats = await call("chat.list");
  await openChat(id ?? chats[0]?.id ?? null);
}

async function openChat(id) {
  const { messages, running, thoughts, since } = id ? await call("chat.open", { id }) : { messages: [], running: null };
  chat = { id, messages };
  answering = null;
  showNotice("");
  setBusy(false);
  drawLog();
  arrive($("log"));
  // An answer goes on while another paper is on screen.
  if (running !== null) waitForAnswer(running, since, thoughts);
}

$("history").addEventListener("click", () =>
  run(async () => {
    chats = await call("chat.list");
    const day = new Intl.DateTimeFormat(document.documentElement.lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    openMenu(
      $("history"),
      [
        chats.length
          ? { title: say("这篇论文的对话", "Chats about this paper"), items: chats.map((c) => ({ value: String(c.id), label: c.title, about: day.format(c.changed), on: c.id === chat.id })) }
          : { note: say("还没有对话。", "No chats yet.") },
      ],
      (id) => run(() => openChat(Number(id))),
      (id) =>
        showNotice(say("删除这个对话？删除后无法恢复。", "Delete this chat? This cannot be undone."), [
          [say("删除", "Delete"), async () => { await call("chat.delete", { id: Number(id) }); if (chat.id === Number(id)) await loadChats(); }],
          [say("取消", "Cancel"), () => {}],
        ]),
    );
  }),
);

// What the model tells about its thinking, to be opened and closed.
function drawThoughts({ text, seconds }) {
  const head = make("summary", {}, icon("down"), make("span", { textContent: thoughtWords(seconds) }));
  const el = make("details", { className: "thoughts" }, head, make("div", { className: "answer" }));
  el.lastChild.innerHTML = renderAnswer(text);
  return el;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const thoughtWords = (seconds) => (seconds === undefined ? say("思考过程", "Thinking") : say(`思考过程 · ${clock(seconds)}`, `Thinking · ${clock(seconds)}`));

function waitForAnswer(text = "", since = Date.now(), thoughts = { text: "" }) {
  const cat = drawCat(["read"]);
  cat.classList.add("quick");
  const wait = make("span", { className: "wait" });
  const body = make("div", { className: "body answer" });
  const mine = (answering = { element: make("div", { className: "message running" }, body, cat, wait), body, text, thoughts, chat: chat.id, since });
  drawAnswering();
  // Some services say nothing until all is written. The time shows that they are
  // still at it.
  const count = () => {
    if (answering !== mine) return clearInterval(counting);
    const wasAtEnd = isAtEnd();
    wait.textContent = mine.text ? "" : waitWords(Math.floor((Date.now() - since) / 1000));
    if (wasAtEnd) goToEnd();
  };
  const counting = setInterval(count, 1000);
  count();
  $("log").append(answering.element);
  arrive(answering.element, "translateY(10px)");
  goToEnd();
  setBusy(true);
}

function waitWords(seconds) {
  if (seconds < 5) return "";
  const time = clock(seconds);
  if (seconds < 60) return say(`正在思考 ${time}`, `Thinking for ${time}`);
  return say(`正在思考 ${time}。可以先看别的，回答好了会留在这里。`, `Thinking for ${time}. You can read on, the answer will be here.`);
}

function drawLog() {
  const log = $("log");
  log.replaceChildren(...chat.messages.map(drawMessage));
  if (!chat.messages.length) {
    const cat = drawCat(["read"]);
    cat.addEventListener("click", () => {
      cat.classList.remove("happy", "jump");
      cat.getBoundingClientRect(); // starts the jump again
      cat.classList.add("happy", "jump");
    });
    cat.addEventListener("animationend", (e) => e.animationName === "cat-heart" && cat.classList.remove("happy", "jump"));
    log.append(
      make(
        "div",
        { className: "welcome" },
        cat,
        make("h1", { textContent: say("问问这篇论文", "Ask about this paper") }),
        make("p", { textContent: say("回答会标出页码，点一下就能跳过去。在论文里选中一段，它会自动出现在下面的输入框里。", "Answers name the pages, and a click takes you there. Select a passage in the paper and it appears below, ready to ask about.") }),
      ),
    );
  } else goToEnd();
}

// Ready-made questions, about the passage if one is chosen.
function drawPrompts() {
  const passage = selected || attached.some((a) => a.text);
  const list = passage
    ? [
        [say("解释", "Explain"), say("解释这一段在说什么。", "Explain this passage.")],
        [say("翻译", "Translate"), say(`把这一段翻译成${models.language}，术语后面保留原文。`, `Translate this passage into ${models.language}.`)],
        [say("举个例子", "Example"), say("用一个具体的例子说明这一段。", "Illustrate this passage with a concrete example.")],
        [say("为什么重要", "Why it matters"), say("这一段在整篇论文里起什么作用？为什么重要？", "What does this passage do for the paper, and why does it matter?")],
      ]
    : [
        [say("总结", "Summarize"), say("总结这篇论文：解决什么问题、怎么做的、结果如何。", "Summarize this paper: the problem, the approach and the results.")],
        [say("要点", "Key points"), say("列出这篇论文最重要的结论，给出对应页码。", "List the key findings with their pages.")],
        [say("方法", "Method"), say("讲清楚这篇论文的方法，一步一步来。", "Explain the method of this paper step by step.")],
        [say("局限", "Limits"), say("这篇论文有哪些局限和可疑的地方？", "What are the limits and weak points of this paper?")],
      ];
  $("prompts").replaceChildren(
    ...list.map(([label, question]) => {
      const button = make("button", { type: "button", className: "capsule", textContent: label, title: question });
      button.addEventListener("click", () => run(() => send(question)));
      return button;
    }),
  );
}

const pageName = (page) => say(`第 ${page} 页`, `p. ${page}`);
const drawQuote = ({ text, page }) =>
  make("span", { className: "quote", textContent: (page ? pageName(page) + say("：", ": ") : "") + (text.length > 220 ? text.slice(0, 220) + "…" : text) });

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
  if (message.thoughts) el.append(drawThoughts(message.thoughts));
  el.append(body);
  if (message.meta) el.append(drawMeta(message.meta));
  const tools = make("div", { className: "tools" });
  const add = (name, label, action) => {
    const button = make("button", { className: "tool", type: "button" });
    dress(button, name, label);
    button.addEventListener("click", () =>
      run(async () => {
        await action();
        if (!button.isConnected) return;
        dress(button, "check", label);
        arrive(button.firstChild, "scale(0.5)");
        setTimeout(() => dress(button, name, label), 1200);
      }),
    );
    tools.append(button);
  };
  if (!message.failed) {
    add("copy", say("复制", "Copy"), () => call("copy", { text: message.text }));
    add("note", say("存到笔记", "Add to note"), async () => addToNote(await fromAnswer(message.text)));
  }
  if (index === chat.messages.length - 1) add("again", message.failed ? say("重试", "Retry") : say("重新回答", "Answer again"), answerAgain);
  el.append(tools);
  return el;
}

// What an answer was made with: model, thinking, pages, time and tokens.
function drawMeta({ service, model, effort, pages, all, others, seconds, input, output, exact }) {
  const k = (n) => (n < 1000 ? String(n) : zh && n >= 10000 ? (n / 10000).toFixed(1) + " 万" : (n / 1000).toFixed(1) + "k");
  const parts = [
    `${service} · ${model}`,
    effort && say("思考", "thinking ") + effortName(effort),
    all ? say("带了全文", "whole paper") : pages ? say(`带了第 ${pages} 页`, `pages ${pages}`) : say("没带论文", "without the paper"),
    others && say(`另外 ${others} 篇`, `${others} more`),
    seconds && say(`${seconds} 秒`, `${seconds} s`),
    input && say(`输入 ${k(input)}、输出 ${k(output)} tokens`, `${k(input)} in, ${k(output)} out`),
  ];
  return make("div", { className: "meta", textContent: parts.filter(Boolean).join(" · "), title: exact || "" });
}

// The HTML of an answer as blocks of a note.
async function fromAnswer(text) {
  const holder = make("div");
  holder.innerHTML = renderAnswer(text);
  for (const a of holder.querySelectorAll('a[href^="#page="]')) a.href = paper.link + "?page=" + a.getAttribute("href").slice(6);
  const drawings = holder.querySelectorAll(".drawing");
  if (drawings.length) {
    if (!note) await loadNotes();
    await ensureNote();
  }
  for (const figure of drawings) {
    const src = await toPicture(figure.firstChild.src, { type: "image/png", size: 1280, grow: true });
    const { key } = await call("note.image.save", { id: note.id, url: src });
    const img = make("img", { src, alt: "" });
    img.dataset.key = key;
    img.dataset.raw = `<img data-attachment-key="${key}">`;
    figure.replaceWith(make("p", {}, img));
  }
  return holder.innerHTML;
}

// An image as a PNG or JPEG data address, not larger than needed to read it.
async function toPicture(src, { type, size = 1600, grow = false }) {
  const img = make("img", { src });
  await img.decode();
  const [w, h] = [img.naturalWidth || 640, img.naturalHeight || 400];
  const scale = grow ? size / Math.max(w, h) : Math.min(1, size / Math.max(w, h));
  const canvas = make("canvas", { width: Math.round(w * scale), height: Math.round(h * scale) });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.9);
}

// ---- what goes along with a question ----
let shown = new Set(); // the names of the chips that are there
function drawAttached() {
  const before = shown;
  shown = new Set();
  const chip = (kind, content, remove) => {
    const close = make("button", { className: "remove", type: "button", title: say("移除", "Remove") }, icon("close"));
    close.addEventListener("click", () => {
      remove();
      drawAttached();
      checkSend();
      $("question").focus();
    });
    const el = make("div", { className: "chip " + kind }, content, close);
    const id = kind + (content.src || content.textContent);
    shown.add(id);
    if (!before.has(id)) arrive(el, "scale(0.94)");
    return el;
  };
  const quote = ({ text, page }, remove) =>
    chip("quote", make("div", {}, icon("quote"), make("div", { className: "words" }, make("b", { textContent: (page ? pageName(page) : say("选中", "Selected")) + "　" }), text.slice(0, 300))), remove);
  const drop = (item) => () => {
    attached = attached.filter((a) => a !== item);
  };
  const other = (item) => chip("paper", make("button", { type: "button", title: item.title }, icon("paper"), make("span", { className: "name", textContent: item.title }), make("span", { className: "part", textContent: size(item.characters) })), drop(item));
  const chips = [
    ...(paper && context && models.scope !== "selection" ? [drawPaper(chip)] : []),
    ...attached.filter((a) => a.id).map(other),
    ...attached.filter((a) => a.image).map((a) => chip("image", make("img", { src: a.image, alt: "" }), drop(a))),
    ...attached.filter((a) => a.text).map((a) => quote(a, drop(a))),
    ...(selected ? [quote(selected, () => { selected = null; })] : []),
  ];
  resizeWith($("attached"), () => $("attached").replaceChildren(...chips));
  drawPrompts();
}

// The open paper is attached by itself, with all of its text.
function drawPaper(chip) {
  const { all, near, hasText } = context;
  const button = make("button", { type: "button", id: "scope", title: paper.title });
  button.append(icon("paper"), make("span", { className: "name", textContent: paper.title }));
  const part = !hasText ? say("没有可读的文字", "no text") : models.scope === "near" ? pageName(near.pages) : all.partial ? pageName(all.pages) : say("全文", "whole paper");
  button.append(make("span", { className: "part", textContent: part }));
  if (hasText) {
    const caret = icon("down");
    caret.classList.add("caret");
    button.append(caret);
    button.addEventListener("click", () => run(openScopes));
  }
  return chip("paper", button, () => {
    models.scope = "selection";
  });
}

async function openScopes() {
  if (menu?.anchor === $("scope")) return closeMenu();
  // The pages nearby have changed while reading.
  await showContext();
  const { all, near } = context;
  openMenu(
    $("scope"),
    [
      {
        title: say("带上多少内容", "How much goes along"),
        items: [
          { value: "all", label: all.partial ? say("尽量带全文", "As much as fits") : say("全文", "Whole paper"), about: (all.partial ? pageName(all.pages) + say("，再多放不下 · ", ", no room for more · ") : "") + size(all.characters), on: models.scope === "all" },
          { value: "near", label: say("只带当前页附近", "Only the pages nearby"), about: pageName(near.pages) + " · " + size(near.characters), on: models.scope === "near" },
        ],
      },
    ],
    (value) => {
      models.scope = value;
      call("scope", { value });
      drawAttached();
    },
  );
}

dress($("attach"), "attach", "", { title: say("添加论文或图片", "Add a paper or an image") });
$("attach").addEventListener("click", () =>
  run(async () => {
    const open = (await call("papers")).filter((p) => !attached.some((a) => a.id === p.id));
    const items = [
      ...(models.scope === "selection" ? [{ value: "this", label: say("当前这篇论文", "This paper"), icon: "paper" }] : []),
      { value: "library", label: say("从文库里选论文…", "A paper from the library…"), icon: "paper" },
      { value: "image", label: say("图片…", "An image…"), about: say("也可以直接粘贴或拖进来", "Or paste it, or drop it here"), icon: "attach" },
    ];
    openMenu(
      $("attach"),
      [{ title: say("添加", "Add"), items }, ...(open.length ? [{ title: say("已经打开的论文", "Papers that are open"), items: open.map((p) => ({ value: String(p.id), label: p.title, icon: "paper" })) }] : [])],
      (value) =>
        run(async () => {
          if (value === "image") return $("file").click();
          if (value === "this") models.scope = "all";
          else {
            const ids = value === "library" ? await call("papers.pick") : [Number(value)];
            for (const id of ids) if (!attached.some((a) => a.id === id)) attached.push(await call("papers.read", { id }));
          }
          drawAttached();
        }),
    );
  }),
);

async function addImages(files) {
  for (const file of files) {
    const url = URL.createObjectURL(file);
    try {
      attached.push({ image: await toPicture(url, { type: file.type === "image/jpeg" ? "image/jpeg" : "image/png" }) });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  drawAttached();
  checkSend();
}
const imagesOf = (data) => Array.from(data?.files || []).filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
$("file").addEventListener("change", () => run(() => addImages(imagesOf($("file"))).finally(() => ($("file").value = ""))));
$("question").addEventListener("paste", (e) => {
  const files = imagesOf(e.clipboardData);
  if (!files.length) return;
  e.preventDefault();
  run(() => addImages(files));
});
for (const type of ["dragover", "dragleave", "drop"])
  $("composer").addEventListener(type, (e) => {
    $("composer").classList.toggle("drop", type === "dragover");
    e.preventDefault();
    if (type === "drop") run(() => addImages(imagesOf(e.dataTransfer)));
  });

// ---- asking ----
function setBusy(on) {
  const isNew = $("send").classList.contains("stop") !== on;
  $("send").classList.toggle("stop", on);
  $("send").replaceChildren(icon(on ? "stop" : "send"));
  if (isNew) arrive($("send").firstChild, "scale(0.4)");
  $("send").title = on ? say("停止", "Stop") : say("发送", "Send");
  checkSend();
}
const checkSend = () => ($("send").disabled = !answering && !$("question").value.trim() && !selected && !attached.some((a) => a.text || a.image));

async function send(text = $("question").value.trim(), more = {}) {
  if (answering) return;
  const quotes = [...attached.filter((a) => a.text), ...(selected ? [selected] : [])].map(({ text, page }) => ({ text, page }));
  const images = attached.filter((a) => a.image).map((a) => a.image);
  if (!text && !quotes.length && !images.length) return;
  text ||= images.length ? say("解释这张图。", "Explain this image.") : say("解释选中的内容。", "Explain the selected text.");
  await ask({ text, quotes, images }, more);
}

// Sends a question. The plugin answers with events until "chat.done".
async function ask(question, more = {}) {
  showNotice("");
  const reply = await call("chat.send", { chat: chat.id, model: models.chosen, effort: models.effort, scope: models.scope, papers: attached.filter((a) => a.id).map((a) => a.id), drawing: models.drawing, ...question, ...more });
  if (reply.problem === "service")
    return showNotice(say("还没有可用的模型服务。", "No model service is set up yet."), [[say("打开设置", "Open Settings"), () => call("settings", { section: "model" })]]);
  if (reply.problem === "consent")
    return showNotice(
      say(`《${reply.title}》像是审稿论文，通常有保密要求。提问会把正文发送到 ${reply.host}。`, `“${reply.title}” looks like a paper under review, which is usually confidential. Asking sends its text to ${reply.host}.`),
      [[say("继续", "Continue"), () => ask(question, { ...more, consent: true })]],
    );
  if (reply.problem) return showNotice(reply.text);
  $("question").value = "";
  resize();
  // Papers stay for the next question, a passage and an image belong to this one.
  attached = attached.filter((a) => a.id);
  selected = null;
  drawAttached();
  checkSend();
  if (!more.again) chat.messages.push({ role: "user", ...question });
  chat.id = reply.chat;
  drawLog();
  // The question comes up from where it was written.
  if (!more.again) arrive($("log").lastChild, "translateY(28px) scale(0.98)");
  waitForAnswer();
}

async function answerAgain() {
  while (chat.messages.length && chat.messages.at(-1).role !== "user") chat.messages.pop();
  const last = chat.messages.at(-1);
  if (last) await ask({ text: last.text, quotes: last.quotes, images: last.images }, { again: true });
}

// Whoever is reading the last lines goes on seeing them.
const isAtEnd = () => $("log").scrollTop + $("log").clientHeight > $("log").scrollHeight - 60;
const goToEnd = () => ($("log").scrollTop = $("log").scrollHeight);

// A long answer takes longer to draw, so it is drawn less often: Zotero has other
// things to do in the meantime.
let drawingLater = false;
let pause = 80;
function onDelta({ chat: id, text }) {
  if (!answering || answering.chat !== id) return;
  if (!answering.text) answering.thoughts.seconds = Math.round((Date.now() - answering.since) / 1000);
  answering.text += text;
  drawSoon();
}
function onThought({ chat: id, text }) {
  if (!answering || answering.chat !== id) return;
  answering.thoughts.text += text;
  drawSoon();
}
function drawSoon() {
  if (drawingLater) return;
  drawingLater = true;
  setTimeout(() => {
    drawingLater = false;
    if (!answering) return;
    const start = performance.now();
    const atEnd = isAtEnd();
    drawAnswering();
    if (atEnd) goToEnd();
    pause = Math.min(1000, Math.max(80, 6 * (performance.now() - start)));
  }, pause);
}

// The thoughts are open while there is nothing else to read, and close when the
// answer begins. Whoever has clicked them has decided otherwise.
function drawAnswering() {
  const { body, text, thoughts } = answering;
  if (thoughts.text.trim()) {
    if (!answering.box) {
      const box = (answering.box = drawThoughts(thoughts));
      box.open = true;
      box.firstChild.addEventListener("click", () => (box.dataset.chosen = "yes"));
      body.before(box);
    }
    const { box, drawn } = answering;
    const words = box.lastChild;
    const atEnd = words.scrollTop + words.clientHeight > words.scrollHeight - 30;
    if (drawn !== thoughts.text) words.innerHTML = renderAnswer(thoughts.text);
    answering.drawn = thoughts.text;
    if (atEnd) words.scrollTop = words.scrollHeight;
    if (text && !box.classList.contains("over")) {
      box.classList.add("over");
      box.querySelector("summary span").textContent = thoughtWords(thoughts.seconds);
      if (!box.dataset.chosen) box.open = false;
    }
  }
  if (text) body.innerHTML = renderAnswer(text);
}

function onDone({ chat: id, text, thoughts, meta, failed, problem }) {
  if (!answering || answering.chat !== id) return;
  const { box } = answering;
  answering = null;
  setBusy(false);
  if (text) chat.messages.push({ role: "assistant", text, thoughts, meta });
  if (failed) chat.messages.push({ role: "assistant", text: failed, failed: true });
  drawLog();
  const last = Array.from($("log").querySelectorAll(".thoughts")).at(-1);
  if (text && thoughts && last) last.open = !!box?.open;
  for (const el of $("log").lastChild.querySelectorAll(".meta, .tools")) arrive(el);
  if (problem === "settings") showNotice(failed, [[say("打开设置", "Open Settings"), () => call("settings", { section: "model" })]]);
}

// ---- model, thinking, drawing ----
let models = { groups: [], chosen: "", effort: "", scope: "all", drawing: false };
let context = null; // what the paper would add to a question
const EFFORTS = { low: ["低", "low"], medium: ["中", "medium"], high: ["高", "high"], xhigh: ["很高", "very high"], max: ["最高", "highest"] };
const effortName = (e) => (EFFORTS[e] ? say(...EFFORTS[e]) : e);
const groupOf = (value) => models.groups.find((g) => g.models.some((m) => m.value === value));
const modelOf = (value) => groupOf(value)?.models.find((m) => m.value === value);
const size = (n) => (zh ? (n < 10000 ? `${n} 字符` : `${(n / 10000).toFixed(1)} 万字符`) : `${Math.max(1, Math.round(n / 1000))}k characters`);

async function loadModels() {
  if (!models.groups.length) dress($("model"), "", say("读取模型…", "Reading models…"));
  const { scope } = models;
  models = await call("models");
  document.documentElement.dataset.coat = models.coat || "";
  // A paper that was taken away stays away until the next one is opened.
  if (scope === "selection" && context) models.scope = scope;
  showModel();
  await showContext();
  if (isShown($("settings"))) await showOptions();
}

function showModel() {
  const group = groupOf(models.chosen);
  const model = modelOf(models.chosen);
  dress($("model"), "", model?.name || say("选择模型", "Choose a model"), { arrow: true, title: [group?.name, model?.note].filter(Boolean).join(" · ") });
  $("model").dataset.value = models.chosen;
  const efforts = model?.efforts || [];
  if (!efforts.includes(models.effort)) models.effort = "";
  const usual = model?.usualEffort;
  $("effort").hidden = !efforts.length;
  $("effort").dataset.value = models.effort;
  dress($("effort"), "think", models.effort || usual ? effortName(models.effort || usual) : say("默认", "usual"), { arrow: true, title: say("思考强度：越高越仔细，也越慢", "How long the model thinks. More is slower") });
  dress($("drawing"), "draw", say("画图", "Drawing"), { title: say("需要时在回答里画示意图", "Draw a diagram in the answer when it helps") });
  $("drawing").classList.toggle("on", !!models.drawing);
  $("drawing").setAttribute("aria-pressed", String(!!models.drawing));
}

$("model").addEventListener("click", () => {
  const command = (hint) => make("span", {}, say("没有登录。在终端运行 ", "Not signed in. Run in a terminal: "), make("code", { textContent: hint }));
  const sections = models.groups.map((g) => ({
    title: g.name,
    side: g.version,
    note: g.state === "signin" ? command(g.hint) : g.state === "key" ? say("还没填 API 密钥。", "No API key yet.") : "",
    items: g.state === "ready" ? g.models.map((m) => ({ value: m.value, label: m.name + (m.own ? say("（你平时用的）", " (your usual one)") : ""), about: m.note, on: m.value === models.chosen })) : [],
  }));
  openMenu($("model"), [...sections, { title: say("其他", "More"), items: [{ value: "settings", label: say("添加服务或密钥…", "Add a service or key…"), icon: "settings" }] }], (value) => {
    if (value === "settings") return call("settings", { section: "model" });
    models.chosen = value;
    call("model", { value });
    showModel();
    run(async () => {
      await showContext();
      if (isShown($("settings"))) await showOptions();
    });
  });
});

$("effort").addEventListener("click", () => {
  const { efforts, usualEffort } = modelOf(models.chosen);
  const usual = usualEffort ? say(`默认（${effortName(usualEffort)}）`, `Usual (${effortName(usualEffort)})`) : say("默认", "Usual");
  openMenu($("effort"), [{ title: say("思考强度", "Thinking"), items: ["", ...efforts].map((e) => ({ value: e, label: e ? effortName(e) : usual, on: e === models.effort })) }], (value) => {
    models.effort = value;
    call("effort", { value });
    showModel();
  });
});

$("drawing").addEventListener("click", () => {
  models.drawing = !models.drawing;
  call("option", { name: "chatDrawing", value: models.drawing ? "on" : "" });
  showModel();
});

async function showContext() {
  const mine = paper;
  if (!mine) return;
  const next = await call("context", { model: models.chosen });
  if (mine !== paper) return;
  context = next;
  if (menu?.anchor.id !== "scope") drawAttached();
}

// ---- wishes for the answers ----
dress($("options"), "settings", "", { title: say("回答方式和服务", "Answers and services") });
async function showOptions() {
  const values = await call("options");
  const choice = (label, name, list) => {
    const buttons = list.map(([value, text]) => {
      const button = make("button", { type: "button", textContent: text });
      button.dataset.value = value;
      button.addEventListener("click", () => {
        call("option", { name, value });
        const old = buttons.find((b) => b.getAttribute("aria-pressed") === "true");
        mark(value);
        glide(old, button);
      });
      return button;
    });
    const mark = (value) => buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === value)));
    mark(values[name]);
    return make("div", { className: "choice" }, label, make("div", { className: "choices segments" }, ...buttons));
  };
  const wishes = make("textarea", { rows: 3, value: values.chatInstructions, placeholder: say("例如：我做生物方向，少用计算机术语；关键结论加粗。", "For example: I am a biologist, avoid computing jargon. Set key findings in bold.") });
  wishes.addEventListener("change", () => call("option", { name: "chatInstructions", value: wishes.value.trim() }));
  const state = { ready: say("可以使用", "ready"), key: say("还没填 API 密钥", "no API key yet") };
  const services = models.groups.map((g) => {
    const text = make("span", {}, make("strong", { textContent: g.name }), " " + (g.version || "") + " · ");
    if (g.state === "signin") text.append(say("没有登录，请在终端运行 ", "not signed in. Run in a terminal: "), make("code", { textContent: g.hint }));
    else text.append(state[g.state]);
    return make("li", { className: g.state === "ready" ? "" : "off" }, text);
  });
  const manage = make("button", { className: "capsule", type: "button", textContent: say("管理服务和密钥…", "Manage services and keys…") });
  manage.addEventListener("click", () => call("settings", { section: "model" }));
  const everything = make("button", { className: "capsule", type: "button", textContent: say("全部设置…", "All settings…") });
  everything.addEventListener("click", () => call("settings", { section: "chat" }));
  const target = context?.host
    ? context.isLocal
      ? say("当前模型在这台电脑上运行，内容不会离开电脑。", "This model runs on your computer. Nothing leaves it.")
      : say(`提问时，输入框里的论文、你在论文里的高亮、选中的内容和问题会发送到 ${context.host}。`, `The attached papers, your highlights in this one, what you selected and your question go to ${context.host}.`)
    : "";
  $("settings").replaceChildren(
    make("h2", { textContent: say("回答方式", "Answers") }),
    choice(say("语言", "Language"), "chatLanguage", [["", say("跟随提问", "As asked")], ["zh-CN", "中文"], ["en", "English"]]),
    choice(say("详细程度", "Length"), "chatDetail", [["short", say("简短", "Short")], ["", say("适中", "Normal")], ["long", say("详细", "Detailed")]]),
    choice(say("思考过程", "Thinking"), "chatThoughts", [["", say("显示", "Show")], ["off", say("不显示", "Hide")]]),
    choice(say("选中文字自动带入", "Take selected text"), "chatFollow", [["", say("开", "On")], ["off", say("关", "Off")]]),
    make("p", { textContent: say("额外要求（每次提问都会带上）", "Other wishes, sent with every question") }),
    wishes,
    make("h2", { textContent: say("服务", "Services") }),
    make("ul", {}, ...services),
    manage,
    everything,
    make("p", { textContent: target }),
  );
}
async function toggleOptions(on = !isShown($("settings"))) {
  if (on === isShown($("settings"))) return;
  $("options").classList.toggle("on", on);
  $("options").setAttribute("aria-expanded", String(on));
  // Leaving the box with the wishes saves them.
  if (!on && $("settings").contains(document.activeElement)) document.activeElement.blur();
  if (on) await showOptions();
  reveal($("settings"), on, "scale(0.94)");
}
$("options").addEventListener("click", () => run(() => toggleOptions()));
document.addEventListener("pointerdown", (e) => $("settings").contains(e.target) || $("options").contains(e.target) || run(() => toggleOptions(false)), true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !isShown($("settings"))) return;
  e.preventDefault();
  run(() => toggleOptions(false));
});

// ---- typing ----
$("question").placeholder = say("问这篇论文…", "Ask about this paper…");
$("question").title = say("回车发送，Shift+回车换行", "Enter sends, Shift+Enter breaks the line");
const resize = () => {
  const box = $("question");
  // The chat gets the height back for a moment and would be scrolled up.
  const wasAtEnd = isAtEnd();
  box.style.height = "auto";
  box.style.height = box.scrollHeight + "px";
  if (wasAtEnd) goToEnd();
  checkSend();
};
$("question").addEventListener("input", resize);
// Its lines break elsewhere in a wider column or at another size.
let questionWidth = 0;
new ResizeObserver(() => {
  const { clientWidth } = $("question");
  if (!clientWidth || clientWidth === questionWidth) return;
  questionWidth = clientWidth;
  resize();
}).observe($("question"));
$("question").addEventListener("keydown", (e) => {
  // Enter also confirms the choice of an input method.
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  if (!answering) run(() => send());
});
// The pages nearby change while reading.
$("question").addEventListener("focus", () => run(showContext));
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  run(() => (answering ? call("chat.stop", { chat: answering.chat }) : send()));
});
$("composer").addEventListener("pointerup", (e) => !e.target.closest("button, textarea") && $("question").focus());
$("new-chat").addEventListener("click", () => {
  run(() => openChat(null));
  $("question").focus();
});
$("log").addEventListener("click", (e) => {
  const link = e.target.closest("a[href]");
  if (!link) return;
  e.preventDefault();
  call("link", { href: link.getAttribute("href") });
});

// ---- notes ----
let note = null; // { id, html, making }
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
dress($("new-note"), "note", "", { title: say("新建笔记", "New note") });
dress($("open-note"), "open", "", { title: say("用 Zotero 打开", "Open in Zotero") });
let notes = []; // [{ id, title }]
const showNoteName = () => dress($("note-list"), "", notes.find((n) => n.id === note?.id)?.title || say("新笔记", "New note"), { arrow: true });

async function loadNotes(id) {
  notes = await call("note.list");
  await openNote(id ?? notes[0]?.id ?? null);
}

async function openNote(id) {
  await saveNote().catch(report);
  note = id ? await call("note.open", { id }) : { id: null, html: "" };
  showNoteName();
  $("open-note").hidden = !note.id;
  dirty = false;
  editor.load(fromZoteroNote(note.html));
  arrive($("editor"));
  $("note-state").textContent = note.id ? say("已保存在 Zotero 里", "Saved in Zotero") : "";
}

// A note is made in Zotero when something is written for the first time.
function ensureNote() {
  const mine = note;
  if (mine.id) return Promise.resolve();
  mine.making ||= call("note.new", { paper: paper.id }).then(
    ({ id, title }) => {
      mine.id = id;
      notes.unshift({ id, title });
      if (mine !== note) return;
      $("open-note").hidden = false;
      showNoteName();
    },
    (e) => {
      mine.making = null;
      throw e;
    },
  );
  return mine.making;
}

// One after the other, so that opening another note waits for the last words.
let lastSave = Promise.resolve();
const saveNote = () => (lastSave = lastSave.catch(() => {}).then(saveNow));
async function saveNow() {
  clearTimeout(saving);
  if (!dirty || !note) return;
  dirty = false;
  const mine = note;
  const html = editor.read();
  try {
    await ensureNote();
    let saved = await call("note.save", { id: mine.id, html });
    if (saved.gone) {
      // Deleted in Zotero while it was being written here. The words go on in a new note.
      notes = notes.filter((n) => n.id !== mine.id);
      mine.id = mine.making = null;
      await ensureNote();
      saved = await call("note.save", { id: mine.id, html });
    }
    const { title } = saved;
    mine.html = html;
    const entry = notes.find((n) => n.id === mine.id);
    if (entry) entry.title = title;
    showNoteName();
    if (!dirty) $("note-state").textContent = say("已保存在 Zotero 里", "Saved in Zotero");
  } catch (e) {
    // What was written stays and is saved with the next change.
    dirty = true;
    $("note-state").textContent = say("还没有保存", "Not saved yet");
    throw e;
  }
}

async function addToNote(html) {
  if (!note) await loadNotes();
  editor.insert(html);
  await saveNote();
}

$("note-list").addEventListener("click", () =>
  openMenu(
    $("note-list"),
    [notes.length ? { title: say("这篇论文的笔记", "Notes on this paper"), items: notes.map((n) => ({ value: String(n.id), label: n.title, on: n.id === note?.id })) } : { note: say("还没有笔记。", "No notes yet.") }],
    (id) => run(() => openNote(Number(id))),
  ),
);
$("new-note").addEventListener("click", () =>
  run(async () => {
    await openNote(null);
    await ensureNote();
    editor.focus();
  }),
);
$("open-note").addEventListener("click", () => run(() => saveNote().then(() => call("note.show", { id: note.id }))));

// ---- notes as files ----
dress($("note-files"), "more", "", { title: say("导入和导出", "Import and export") });
let told = 0;
function hushNote() {
  clearTimeout(told);
  reveal($("note-pill"), false, "translateY(14px) scale(0.97)");
  tellFloor();
}
// What became of the files, for a while, with one thing to do about it.
function tellNote(words, label, action) {
  const line = $("note-pill");
  clearTimeout(told);
  line.replaceChildren(make("span", { textContent: words, title: words }));
  line.classList.toggle("plain", !label);
  if (label) line.append(makePush(label, () => (hushNote(), action())));
  reveal(line, true, "translateY(14px) scale(0.97)");
  tellFloor();
  told = setTimeout(hushNote, 5000 + words.length * 60);
}

// Every file becomes a note of its own. Nothing that is there is changed.
async function importNotes() {
  const target = paper;
  await saveNote();
  const files = await call("note.import");
  const made = [];
  const lost = [];
  try {
    for (const { file, name, text } of files) {
      const { id } = await call("note.new", { paper: target.id });
      made.push(id);
      const picture = async (src) => (await (src.startsWith("data:") ? call("note.image.save", { id, url: src }) : call("note.import.image", { id, file, src })))?.key;
      const next = await markdownToNote(text, name, picture);
      lost.push(...next.lost);
      await call("note.save", { id, html: next.html });
    }
  } finally {
    if (made.length && paper === target) await loadNotes(made[0]);
  }
  if (!made.length || paper !== target) return;
  const words = made.length > 1 ? say(`已导入 ${made.length} 条笔记`, `Imported ${made.length} notes`) : say("已导入", "Imported");
  tellNote(lost.length ? words + say(`，有 ${lost.length} 张图片没有找到：${lost.join("、")}`, `, ${lost.length} ${lost.length > 1 ? "images were" : "image was"} not found: ${lost.join(", ")}`) : words);
}

async function exportNote() {
  await saveNote();
  const { text, images } = noteToMarkdown($("editor"));
  const saved = await call("note.export", { id: note.id, text, images });
  if (!saved) return;
  const words = say(`已导出「${saved.name}」`, `Exported “${saved.name}”`);
  tellNote(saved.lost ? words + say(`，有 ${saved.lost} 张图片不在这台电脑上`, `, ${saved.lost} ${saved.lost > 1 ? "images are" : "image is"} not on this computer`) : words, say("显示文件", "Show file"), () => call("note.export.show"));
}

$("note-files").addEventListener("click", () => {
  const items = [{ value: "bring", icon: "bring", label: say("导入 Markdown…", "Import Markdown…"), about: say("每个文件成为一条新笔记", "Each file becomes a new note") }];
  if (note && !$("editor").classList.contains("empty")) items.push({ value: "take", icon: "take", label: say("导出为 Markdown…", "Export as Markdown…"), about: say("图片放在旁边的文件夹里", "Images go to a folder beside it") });
  openMenu($("note-files"), [{ items }], (value) => run(value === "bring" ? importNotes : exportNote));
});
window.addEventListener("blur", () => run(saveNote));

// ---- from the plugin ----
const events = {
  features: ({ chat, notes, library, pet = 0 }) => {
    // The last lines can be scrolled out from under the cat.
    document.documentElement.style.setProperty("--cat-room", pet + "px");
    tellFloor();
    const isOn = { overview: library && place === "library", paper: library, chat, notes };
    for (const name of TABS) tabButton(name).hidden = !isOn[name];
    if (!isOn[tab]) showTab(TABS.find((name) => name !== "overview" && isOn[name]) || tab);
  },
  // Where the page is and how many papers are chosen there.
  scene({ place: next, count, library }) {
    const isOther = next !== place;
    place = next;
    if (library !== shownLibrary) libraryPage.turnOver();
    shownLibrary = library;
    const none = place === "library" && !count;
    tabButton("overview").hidden = place !== "library";
    $("tabs").hidden = none;
    $("scopes").hidden = !none;
    document.documentElement.dataset.place = place;
    if (none) return showTab("overview");
    // Several papers have no chats and notes of their own.
    for (const name of ["chat", "notes"]) tabButton(name).classList.toggle("away", count > 1);
    if (place === "library" && isOther) kept = "paper";
    if (place === "library") showTab(count > 1 || tabButton(kept).hidden ? "paper" : kept);
    else showTab(tab === "overview" ? "paper" : tab);
  },
  "library.changed": () => libraryPage.refresh(),
  async paper(data) {
    // Whatever happens to the note, the page must follow the paper.
    await saveNote().catch(report);
    closeMenu();
    run(() => toggleOptions(false));
    paper = data.paper;
    attached = [];
    selected = data.selection || null;
    context = null;
    note = null;
    setBusy(false);
    drawAttached();
    if (!paper) return;
    for (const id of data.others || [])
      run(async () => {
        const mine = paper;
        const other = await call("papers.read", { id });
        if (mine !== paper) return;
        attached.push(other);
        drawAttached();
      });
    // In the library papers go by quickly, and most are not asked about.
    unread = place === "library" && tab !== "chat" && tab !== "notes";
    if (!unread) await readPaper();
  },
  show: ({ tab: name }) => {
    showTab(name);
    if (name === "paper" || name === "overview") return;
    // The column may still be on its way. Nothing is to be scrolled to it.
    (name === "chat" ? $("question") : editor).focus({ preventScroll: true });
  },
  models: loadModels,
  save: () => saveNote(),
  // What is selected in the paper right now, or null.
  selection: (data) => {
    // It may already be attached by the button below the selection.
    selected = attached.some((a) => a.text && a.text === data?.text) ? null : data;
    drawAttached();
    checkSend();
  },
  // Chosen with the button below a selection. It stays when something else is selected.
  quote: ({ text, page }) => {
    if (selected?.text === text) selected = null;
    if (!attached.some((a) => a.text === text)) attached.push({ text, page });
    drawAttached();
    checkSend();
    events.show({ tab: "chat" });
  },
  image: ({ url }) => {
    attached.push({ image: url });
    drawAttached();
    checkSend();
    events.show({ tab: "chat" });
  },
  excerpt: ({ text, page }) => {
    const source = page ? ` <a href="${escapeHTML(paper.link)}?page=${Number(page)}">(${say(`第 ${Number(page)} 页`, `p. ${Number(page)}`)})</a>` : "";
    showTab("notes");
    return addToNote(`<blockquote><p>${escapeHTML(text)}${source}</p></blockquote><p><br></p>`);
  },
  // The note was changed elsewhere, for example in Zotero's own editor.
  noteChanged: ({ id, html }) => {
    if (note?.id !== id || dirty || html === note.html) return;
    note.html = html;
    editor.reload(fromZoteroNote(html));
  },
  // Notes were added or removed. The open one stays as it is.
  notesChanged: async () => {
    if (!note) return;
    await lastSave.catch(() => {});
    notes = await call("note.list");
    const isGone = note.id && !notes.some((n) => n.id === note.id);
    const isBlank = !note.id && !dirty && $("editor").classList.contains("empty");
    if ((isGone && !dirty) || (isBlank && notes.length)) await openNote(notes[0]?.id ?? null);
    else showNoteName();
  },
  "chat.delta": onDelta,
  "chat.thought": onThought,
  "chat.done": onDone,
};
window.receive = (type, data) => run(() => events[type](JSON.parse(data)));
setBusy(false);
$("chat").hidden = false;
window.ready = true;
