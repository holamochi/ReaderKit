// What the settings window shows, section by section. plugins.js has the last one.
const REPOSITORY = "https://github.com/holamochi/ReaderKit";

// ---- general ----
function generalSection() {
  const cat = drawCat(["read"]);
  cat.addEventListener("click", () => cheer(cat));
  const link = (label, url) => {
    const button = make("button", { type: "button", className: "link", textContent: label });
    button.addEventListener("click", () => Zotero.launchURL(url));
    return button;
  };
  const guide = `${REPOSITORY}/blob/main/plugins/reader-kit/`;
  const hello = make(
    "div",
    { className: "hello" },
    cat,
    make(
      "div",
      {},
      make("h1", { textContent: say("阅读工具箱", "Reader Kit") }),
      make("p", { textContent: say("翻译、提问、记笔记，让论文好读一点。", "Translate, ask, take notes, and read papers with less effort.") }),
      make("div", { className: "links" }, link(say("使用说明", "Guide"), guide + say("README.md", "README.en.md")), link(say("更新记录", "Changelog"), guide + "CHANGELOG.md"), link(say("反馈问题", "Report a problem"), REPOSITORY + "/issues")),
    ),
  );

  // One line for each part, with a way to its settings.
  const state = (label, id, read) => {
    const value = make("small", { textContent: "…" });
    const open = push(say("设置", "Settings"), () => showSection(id));
    const line = row(label, "", open, { needs: ["always"] });
    line.firstChild.append(value);
    const update = () =>
      run(async () => {
        const [words, mood = ""] = await read();
        value.textContent = words;
        value.dataset.state = mood;
      });
    updates.add(update);
    update();
    return line;
  };
  const overview = card(
    state(say("段落翻译", "Translation"), "translation", () => [pref.get("translation") ? Kit.config.listWays().find((w) => w.on).name : say("已关闭", "Off")]),
    state(say("大模型", "Language model"), "model", async () => {
      const service = await Kit.config.readService();
      if (!service) return [say("还没设置，对话要用到", "Not set up yet, chat needs it")];
      if (service.tool) {
        const { installed, signedIn } = await Kit.toolState(service.tool);
        if (!installed) return [say(`找不到 ${service.name}`, `${service.name} was not found`), "bad"];
        if (signedIn === false) return [say(`${service.name} 没有登录`, `${service.name} is not signed in`), "bad"];
      }
      return [[service.name, service.model].filter(Boolean).join(" · ")];
    }),
    state(say("插件", "Plugins"), "plugins", async () => {
      const { plugins, overlaps } = await Kit.plugins.list();
      const failing = plugins.filter((p) => p.errors.length || p.unusable).length;
      const words = [say(`${plugins.filter((p) => p.active).length} 个正在运行`, `${plugins.filter((p) => p.active).length} running`)];
      if (failing) words.push(say(`${failing} 个出过错`, `${failing} with errors`));
      if (overlaps.length) words.push(say(`${overlaps.length} 处功能重复`, `${overlaps.length} doing the same`));
      return [words.join(say("，", ", ")), overlaps.length ? "bad" : ""];
    }),
  );

  const problems = [...Kit.problems];
  const reset = push(say("恢复默认设置…", "Reset…"), () => {
    if (!sure(say("恢复默认设置", "Reset settings"), say("所有开关和选项会恢复成默认值。大模型的服务和密钥、译文、对话、笔记都会保留。", "All switches and options go back to their defaults. Services, keys, translations, chats and notes are kept."))) return;
    Kit.resetSettings();
    refresh();
    toast(say("已恢复默认设置。", "Everything is back to its default."));
  });
  return [
    card(hello),
    updatesCard(),
    title(say("语言", "Language"), "language"),
    languageCard(),
    title(say("总开关", "Main switch")),
    card(toggle("enabled", say("启用阅读工具箱", "Use Reader Kit"), say("关闭后，已打开的论文立即恢复原样。不会改动 PDF、批注和文献数据。", "Switching it off restores open papers at once. PDFs, annotations and your library are never changed."), { needs: ["always"] })),
    title(say("现在的状态", "Right now")),
    overview,
    ...(problems.length ? [title(say("出过的错", "Errors")), card(...problems.map(([part, words]) => row(part, words, null, { needs: ["always"] })))] : []),
    title(say("其他", "More")),
    card(row(say("恢复默认设置", "Reset settings"), say("只恢复开关和选项，不删除任何内容。", "Only switches and options, nothing is deleted."), reset, { needs: ["always"] })),
  ];
}

// The languages into which papers can be translated.
function targetPicker() {
  const names = new Intl.DisplayNames([uiLocale()], { type: "language" });
  const languages = () => Kit.languages.map((l) => [l, names.of({ "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" }[l] || l)]);
  return picker(languages, () => Kit.config.readLanguage(), (l) => pref.set("language", l));
}

// Each language by its own name, so that everybody finds the way back.
const languageCard = () =>
  card(
    row(say("界面语言", "Interface"), say("按钮、菜单和提示用的语言，马上生效。", "For buttons, menus and messages. It changes at once."), segments([["", say("跟随 Zotero", "Like Zotero")], ["zh", "简体中文"], ["en", "English"]], () => pref.get("uiLanguage") || "", (v) => pref.set("uiLanguage", v)), { needs: ["always"] }),
    row(say("把论文译成", "Translate papers into"), say("段落翻译和划词翻译都用它，不受界面语言影响。", "For paragraphs and selected text, whatever the interface is in."), targetPicker(), { needs: ["always"] }),
  );

// The version, and what to do about a new one.
function updatesCard() {
  const { updates: updater } = Kit;
  const { state } = updater;
  const box = make("div", { className: "card updates" });
  const errors = {
    network: say("连不上更新服务器，请检查网络后再试。", "The update server cannot be reached. Check your connection and try again."),
    signature: say("更新信息的签名不对，已经停下，没有安装任何东西。", "The update information has a wrong signature. Nothing was installed."),
    content: say("更新信息不完整，稍后再试。", "The update information is incomplete. Try again later."),
    package: say("下载的安装包和说明对不上，已经丢弃，没有安装。", "The downloaded package does not match its description. It was discarded."),
    install: say("安装没有成功，现在的版本不受影响。", "The installation failed. Your present version is not affected."),
  };
  const newsOf = (notes) => {
    const lines = notes?.[say("zh", "en")];
    return Array.isArray(lines) && lines.length ? make("ul", {}, ...lines.map((line) => make("li", { textContent: String(line) }))) : "";
  };
  const heading = (words) => make("div", {}, make("strong", { textContent: words }));
  const when = () => {
    const seconds = pref.get("updateCheckedAt");
    return seconds ? new Intl.DateTimeFormat(document.documentElement.lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(seconds * 1000) : "";
  };

  const slot = make("div");
  const look = push(say("检查更新", "Check for updates"), () => updater.check(true));
  const line = row(say(`版本 ${Kit.version}`, `Version ${Kit.version}`), " ", look, { needs: ["always"] });
  const about = line.querySelector("small");
  const mode = segments([["ask", say("提醒我", "Tell me")], ["auto", say("自动安装", "Install it")], ["off", say("不检查", "Do not check")]], () => pref.get("updateMode") || "ask", (value) => pref.set("updateMode", value));
  box.append(slot, line, row(say("有新版本时", "When there is a new version"), "", mode, { needs: ["always"] }));

  const drawOffer = ({ update, phase }) => {
    const isSkipped = pref.get("updateSkipped") === update.version;
    const isInstalling = phase === "installing";
    const buttons = [push(isInstalling ? say("正在更新…", "Updating…") : say("更新", "Update"), () => updater.install(), "main")];
    if (!isSkipped)
      buttons.push(
        push(say("以后再说", "Later"), () => {
          updater.later();
          toast(say("好，三天后再提醒你。", "You will be reminded in three days."));
        }),
        push(say("跳过这一版", "Skip this version"), () => updater.skip()),
      );
    for (const button of buttons) button.disabled = isInstalling;
    const facts = [update.date, `${(update.size / 1e6).toFixed(1)} MB`, say(`现在是 ${Kit.version}`, `you have ${Kit.version}`)];
    return make(
      "div",
      { className: "offer" },
      heading(isSkipped ? say(`新版本 ${update.version}（你跳过了）`, `Version ${update.version} (skipped)`) : say(`有新版本 ${update.version}`, `Version ${update.version} is here`)),
      make("small", { textContent: facts.filter(Boolean).join(" · ") }),
      newsOf(update.notes),
      make("div", { className: "actions" }, ...buttons),
    );
  };
  const drawDone = () => {
    let notes = null;
    try {
      notes = JSON.parse(pref.get("updatedNotes") || "null");
    } catch (e) {}
    if (!notes) return "";
    const thanks = push(say("知道了", "Got it"), () => updater.thanks());
    return make("div", { className: "offer" }, heading(say(`已经更新到 ${Kit.version}`, `Updated to ${Kit.version}`)), newsOf(notes), make("div", { className: "actions" }, thanks));
  };
  const draw = () => {
    const { update, phase, error } = state;
    redraw(slot, [update?.version, phase === "installing", pref.get("updateSkipped"), pref.get("updatedNotes")], () => [update ? drawOffer(state) : drawDone()]);
    look.textContent = phase === "checking" ? say("正在检查…", "Checking…") : say("检查更新", "Check for updates");
    look.disabled = !!phase;
    about.dataset.state = error ? "bad" : "";
    about.textContent = error
      ? errors[error] || errors.install
      : update
        ? say(`上次检查：${when()}`, `Last check: ${when()}`)
        : when()
          ? say(`没有更新的版本。上次检查：${when()}`, `This is the newest version. Last check: ${when()}`)
          : say("还没有检查过。", "Not checked yet.");
    setBadge("general", updater.isWanted() ? 1 : 0);
  };
  updates.add(draw);
  draw();
  return box;
}

function cheer(cat) {
  cat.classList.remove("happy", "jump");
  cat.getBoundingClientRect(); // starts the jump again
  cat.classList.add("happy", "jump");
  setTimeout(() => cat.classList.remove("happy", "jump"), 1350);
}

// ---- translation ----
function translationSection() {
  const { config } = Kit;
  const about = {
    microsoft: say("免费，不用密钥，国内可以直连。段落会发送到 edge.microsoft.com，这是 Edge 浏览器翻译网页用的接口。划词查单词时，还会向有道词典（dict.youdao.com）查读音和释义。", "Free, no key. The paragraphs go to edge.microsoft.com, which the Edge browser uses to translate pages. If you translate into Simplified Chinese, single words you select are also looked up at dict.youdao.com."),
    volcengine: say("免费，不用密钥，国内可以直连。段落会发送到 translate.volcengine.com，这是火山翻译浏览器插件用的接口。划词查单词时，还会向有道词典（dict.youdao.com）查读音和释义。", "Free, no key. The paragraphs go to translate.volcengine.com, which the browser extension of Volcengine uses. If you translate into Simplified Chinese, single words you select are also looked up at dict.youdao.com."),
    google: say("免费，不用密钥。段落会发送到 translate.googleapis.com，需要能连上 Google。这是网页版的公开接口，偶尔可能被限流。", "Free, no key. The paragraphs go to translate.googleapis.com. This is the public interface of the web page, which may limit how much you send."),
    "zotero-translate": say("沿用你在 Translate for Zotero 里选好的服务和密钥，Reader Kit 不读取密钥。上下标会变成普通文字，术语表不生效。", "Uses the service and key you chose in Translate for Zotero. Reader Kit does not read the key. Superscripts become plain text and the glossary has no effect."),
    model: say("更贴合上下文，术语也更准。用“大模型”里设置的服务。", "Knows the context and gets more terms right. Uses the service from “Language model”."),
  };
  const ways = () => config.listWays().map((w) => [w.id, w.name, about[w.id]]);
  const hint = note("");
  const showHint = () => (hint.textContent = about[config.listWays().find((w) => w.on).id]);
  updates.add(showHint);
  showHint();

  // The examples follow a slider while it moves. Papers change when it is let go.
  const drafts = {};
  const look = (name) => drafts[name] ?? config.readLook(name);
  const slider = (name, label, write) =>
    range(label, config.LOOKS[name], () => look(name), (value, isDone) => {
      drafts[name] = value;
      if (isDone || value === config.readLook(name)) delete drafts[name];
      if (isDone) pref.set(name, value);
      showLooks();
    }, write);
  const percent = (value) => value + "%";
  const pixels = (value) => say(`${value} 像素`, `${value} px`);
  const times = (value) => (value / 100).toFixed(2);
  const usual = (names) =>
    push(say("恢复默认", "Reset"), () => {
      for (const name of names) pref.set(name, config.LOOKS[name]?.[3] ?? "");
      refresh();
    });

  const translated = make("span");
  const words = make("div");
  const more = make("small");
  const popup = make("div", { className: "popup" }, words, more);
  const showLooks = () => {
    const isChinese = config.readLanguage().startsWith("zh");
    translated.textContent = isChinese ? "译文会以这个样子显示在原文下面。拖动滑杆，就能看到字号、行距和间距的变化，松开后，已经打开的论文也会跟着变。" : "Translations look like this below the text. Move the sliders to see another size, line height and distance. Open papers follow when you let go.";
    words.textContent = isChinese ? "选中文字后，译文会以这个样子显示在小窗里。拖动下面的滑杆，就能看到字号、行距和宽度的变化。" : "The translation of a selection looks like this in the popup. Move the sliders below to see another size, line height and width.";
    more.textContent = isChinese ? "单词的音标和其他意思用小一点的字。" : "Other meanings of a word are a little smaller.";
    Object.assign(translated.style, { fontSize: look("translationSize") / 100 + "em", lineHeight: look("translationLeading") / 100, marginTop: (look("translationGap") + 5) / 100 + "em" });
    Object.assign(popup.style, { width: look("selectionWidth") + "px", maxHeight: look("selectionHeight") + "px", fontFamily: pref.get("selectionFont") === "serif" ? "inherit" : "system-ui", fontSize: look("selectionSize") + "px", lineHeight: look("selectionLeading") / 100, letterSpacing: look("selectionTracking") / 100 + "em" });
  };
  updates.add(showLooks);
  showLooks();

  const terms = make("textarea", { rows: 6, spellcheck: false, placeholder: "attention head = 注意力头\nresidual stream = 残差流" });
  run(async () => (terms.value = await Kit.readSharedTerms()));
  terms.addEventListener("change", () =>
    run(async () => {
      await Kit.saveSharedTerms(terms.value);
      terms.value = await Kit.readSharedTerms();
      toast(say("术语表已保存。", "Glossary saved."));
    }),
  );

  const count = make("output", { textContent: "…" });
  const showCount = async () => (count.textContent = say(`${await Kit.countTranslations()} 段`, String(await Kit.countTranslations())));
  run(showCount);
  const clear = push(say("清除…", "Clear…"), async () => {
    if (!sure(say("清除译文", "Clear translations"), say("删除本机保存的全部译文？之后打开论文要重新翻译。", "Delete all translations stored on this computer? Papers have to be translated again."))) return;
    await Kit.clearTranslations();
    await showCount();
    toast(say("已清除。", "Cleared."));
  });
  const on = { needs: ["translation"] };
  const selecting = { needs: ["selection"] };
  const selectionWays = () => [["", say("和段落翻译一样", "The same as for paragraphs")], ...config.listWays(pref.get("selectionWith") || undefined).map((w) => [w.id, w.name, about[w.id]])];
  return [
    card(toggle("translation", say("段落翻译", "Translate paragraphs"), say("在阅读工具栏显示翻译按钮，译文出现在每段原文下面。点按钮前不会发送任何内容。", "Shows the translate button in the reader. Translations appear below each paragraph. Nothing is sent before you click."))),
    title(say("怎么翻译", "How")),
    card(
      row(say("翻译方式", "Translate with"), "", picker(ways, () => ways().find(([id]) => config.listWays().find((w) => w.on).id === id)[0], (id) => pref.set("translateWith", id)), { ...on, wide: true }),
      row(say("译成", "Translate into"), "", targetPicker()),
    ),
    hint,
    title(say("段落译文的样子", "Look of the paragraphs")),
    card(
      make("div", { className: "sample" }, "The translation follows the paragraph.", translated),
      row(say("字号", "Text size"), say("和原文相比。", "Compared with the text."), slider("translationSize", say("段落译文字号", "Text size of paragraphs"), percent), on),
      row(say("行距", "Line height"), "", slider("translationLeading", say("段落译文行距", "Line height of paragraphs"), times), on),
      row(say("和原文的距离", "Distance to the text"), "", slider("translationGap", say("和原文的距离", "Distance to the text"), percent), on),
      row(say("恢复这几项", "Back to the usual look"), "", usual(["translationSize", "translationLeading", "translationGap"]), on),
    ),
    title(say("划词翻译", "Selected text"), "selected"),
    card(
      toggle("selection", say("翻译选中的文字", "Translate what you select"), say("选中文字，弹出的小窗里就是译文，PDF、电子书和网页快照都能用。单词会列出其他意思，或者讲它在这篇里的意思。", "Select text and the popup shows its translation, in PDFs, books and snapshots. A single word comes with its other meanings, or with what it means in this paper.")),
      row(say("什么时候翻译", "When"), say("选中就翻译时，每次选中的文字都会发送给翻译服务。审稿论文会先问你。", "With “At once”, everything you select is sent to the service. For a paper under review you are asked first."), segments([["auto", say("选中就翻译", "At once")], ["click", say("点按钮后", "On a click")]], () => pref.get("selectionStart") || "auto", (v) => pref.set("selectionStart", v)), selecting),
      row(say("翻译方式", "Translate with"), say("段落用大模型时，这里可以单独选一个更快、不花钱的。", "If a language model translates your paragraphs, choose a faster one without costs here."), picker(selectionWays, () => pref.get("selectionWith") || "", (id) => pref.set("selectionWith", id)), { ...selecting, wide: true }),
      toggle("selectionComment", say("高亮时附上译文", "Add it to the highlight"), say("看过译文再选颜色高亮，译文会写进这条高亮的批注，跟着 Zotero 同步。", "If you highlight the text after translating it, the translation becomes the comment of the highlight and is synced by Zotero."), selecting),
    ),
    title(say("划词小窗的样子", "Look of the popup"), "look"),
    card(
      make("div", { className: "sample" }, popup),
      row(say("字体", "Font"), "", segments([["", say("和界面一样", "Like Zotero")], ["serif", say("宋体", "Serif")]], () => pref.get("selectionFont") || "", (v) => pref.set("selectionFont", v)), selecting),
      row(say("字号", "Text size"), "", slider("selectionSize", say("小窗字号", "Text size of the popup"), pixels), selecting),
      row(say("行距", "Line height"), "", slider("selectionLeading", say("小窗行距", "Line height of the popup"), times), selecting),
      row(say("字间距", "Letter spacing"), "", slider("selectionTracking", say("字间距", "Letter spacing"), percent), selecting),
      row(say("小窗宽度", "Width"), say("译文很短时会窄一些。", "Narrower for a short translation."), slider("selectionWidth", say("小窗宽度", "Width"), pixels), selecting),
      row(say("译文最多多高", "Greatest height"), say("超出的部分可以滚动，最多占窗口的一半。", "Longer ones scroll. Never more than half of the window."), slider("selectionHeight", say("译文最多多高", "Greatest height"), pixels), selecting),
      row(say("恢复这几项", "Back to the usual look"), "", usual(["selectionFont", "selectionSize", "selectionLeading", "selectionTracking", "selectionWidth", "selectionHeight"]), selecting),
    ),
    title(say("术语表（所有论文）", "Glossary for all papers")),
    card(row(say("每行一个，写成“原文 = 译法”", "One per line, as “term = translation”"), say("只用于某一篇的术语，在那篇论文的翻译按钮旁边添加。", "Terms for a single paper are added next to its translate button."), terms, { tall: true })),
    title(say("本机保存", "On this computer")),
    card(row(say("已保存的译文", "Stored translations"), say("再次打开论文时直接显示，不用重新翻译。", "Shown again when you reopen a paper."), make("div", { className: "control" }, count, clear), { needs: ["always"] })),
  ];
}

// ---- language model ----
function modelSection() {
  const { config } = Kit;
  const current = () => (pref.get("service") ? config.describe(pref.get("service")) : null);
  const nameOf = ({ name }) => name || say("其他（兼容 OpenAI 接口）", "Other (OpenAI-compatible)");
  const services = () => Kit.providers.map((p) => [p.id, nameOf(p), p.tool ? say("本机程序，不用密钥", "On this computer, no key") : p.local ? say("本机模型", "Models on this computer") : ""]);
  const base = make("input", { type: "text", spellcheck: false, placeholder: "https://…/v1" });
  const key = make("input", { type: "password", autocomplete: "off" });
  const model = make("input", { type: "text", spellcheck: false, placeholder: say("模型名称", "Name of the model") });
  const result = make("span", { textContent: "" });
  const status = make("small", {});
  const privacy = note("");
  let toolModels = [];
  let own = false; // the name of a model is typed

  const show = (words, state = "") => {
    result.textContent = words;
    result.dataset.state = state;
  };
  const change = (changes) => {
    config.update(pref.get("service"), changes);
    show("");
    Kit.modelsChanged();
    refresh();
  };
  base.addEventListener("change", () => change({ base: base.value.trim() }));
  model.addEventListener("change", () => change({ model: model.value.trim() }));
  const saveKey = async () => {
    const value = key.value.trim();
    if (!value) return;
    await Kit.saveKey(pref.get("service"), value);
    key.value = "";
    Kit.modelsChanged();
    await update();
  };
  key.addEventListener("change", () => run(saveKey));

  const models = () => {
    const service = current();
    if (!service) return [];
    const list = service.tool ? [["", say("用程序自己的设置", "As set in the program")], ...toolModels.filter((m) => m.id).map((m) => [m.id, m.name, m.note])] : service.models.map((m) => [m, m]);
    if (service.model && !list.some(([m]) => m === service.model)) list.push([service.model, service.model]);
    return [...list, ["…", say("手动填写…", "Type a name…")]];
  };
  const pickModel = picker(
    models,
    () => (own ? "…" : current()?.model || ""),
    (value) => {
      own = value === "…";
      if (own) setTimeout(() => model.focus(), 50);
      else change({ model: value });
    },
  );
  const lines = {
    base: row(say("地址", "Address"), "", base, { wide: true }),
    key: row(say("API 密钥", "API key"), say("用系统钥匙串加密后保存在本机。", "Encrypted with the keychain of your system."), key, { wide: true }),
    tool: row(say("本机程序", "Program"), "", null, {}),
    model: row(say("模型", "Model"), "", pickModel, { wide: true }),
    own: row(say("模型名称", "Name of the model"), "", model, { wide: true }),
  };
  lines.tool.firstChild.append(status);

  const check = push(
    say("检测", "Check"),
    async () => {
      const { id } = current();
      check.disabled = true;
      show(say("正在检测…", "Checking…"));
      try {
        await saveKey();
        const found = await config.check(id);
        if (pref.get("service") !== id) return;
        const { name, tool } = config.describe(id);
        if (!found.model && !tool)
          show(found.other.length ? say(`连上了，但这里只有不能对话的模型：${found.other.slice(0, 3).join("、")}`, `Connected, but the only models here cannot hold a conversation: ${found.other.slice(0, 3).join(", ")}`) : say("连上了，但没有找到模型。请手动填写模型名称。", "Connected, but no models were found. Type the name of a model."), "bad");
        else if (!found.answer) show(say(`${found.model || name} 没有按要求回答，换一个模型试试。`, `${found.model || name} did not answer as asked. Try another model.`), "bad");
        else show(say(`可以用。${found.model || name}，${(found.ms / 1000).toFixed(1)} 秒：${found.answer}`, `Works. ${found.model || name}, ${(found.ms / 1000).toFixed(1)} s: ${found.answer}`), "good");
      } catch (e) {
        Zotero.logError(e);
        if (pref.get("service") === id) show(Kit.explain(e, config.describe(id).name), "bad");
      } finally {
        Kit.modelsChanged();
        refresh();
        check.disabled = false;
      }
    },
    "main",
  );
  const checking = row(say("试一试", "Try it"), "", check, {});
  checking.firstChild.append(result);

  const update = async () => {
    const service = current();
    const isTool = !!service?.tool;
    resizeWith(checking.parentElement || checking, () => {
      for (const line of [...Object.values(lines), checking]) line.hidden = !service;
      if (!service) return;
      lines.base.hidden = lines.key.hidden = isTool;
      lines.tool.hidden = !isTool;
      lines.own.hidden = !own;
    });
    if (!service) return void (privacy.textContent = say("选好服务后点“检测”，能用时会显示一句译文。", "Choose a service and click “Check”. If it works you see a translated sentence."));
    if (document.activeElement !== base) base.value = service.base || "";
    if (document.activeElement !== model) model.value = service.model;
    try {
      const { host, isLocal } = Kit.destination(service);
      privacy.textContent = isLocal ? say("论文文字只在这台电脑上处理。", "The text of your papers stays on this computer.") : say(`使用时，论文文字会发送到 ${host}。审稿论文第一次发送前会再问你一次。`, `The text of the paper goes to ${host} when you use it. For papers under review you are asked first.`);
    } catch (e) {
      privacy.textContent = "";
    }
    if (!isTool) return void (key.placeholder = (await Kit.hasKey(service.id)) ? say("已保存，填写可替换", "Saved. Type to replace it") : service.needsKey ? say("粘贴你的密钥", "Paste your key") : say("不需要可留空", "Leave empty if not needed"));
    const state = await Kit.toolState(service.tool);
    if (current()?.id !== service.id) return;
    const isNew = toolModels !== state.models;
    toolModels = state.models;
    const { signIn } = Kit.tools[service.tool];
    status.dataset.state = state.installed && state.signedIn !== false ? "good" : "bad";
    status.textContent = !state.installed
      ? say(`没有找到 ${service.name}，安装后再打开这个窗口。`, `${service.name} was not found. Install it, then open this window again.`)
      : state.signedIn === false
        ? say(`${state.version} 已安装，但没有登录。请在终端运行 ${signIn}`, `${state.version} is installed but not signed in. Run ${signIn} in a terminal.`)
        : say(`${state.version}，已登录`, `${state.version}, signed in`);
    status.title = state.path;
    if (isNew) refresh();
  };
  updates.add(() => run(update));
  run(update);

  // Programs that are ready on this computer, as long as nothing is chosen.
  const ready = card();
  const suggest = async () => {
    const found = [];
    for (const p of pref.get("service") ? [] : Kit.providers.filter((p) => p.tool)) {
      const { installed, signedIn, version } = await Kit.toolState(p.tool);
      if (installed && signedIn !== false) found.push({ id: p.id, name: p.name, version });
    }
    ready.hidden = !found.length || !!pref.get("service");
    redraw(ready, found, () => found.map(offer));
  };
  const offer = ({ id, name, version }) => {
    const use = push(
      say("使用它", "Use it"),
      () => {
        pref.set("service", id);
        Kit.modelsChanged();
      },
      "main",
    );
    return row(say(`这台电脑上有 ${name}`, `${name} is on this computer`), say(`${version}，已登录，不用密钥就能用。`, `${version}, signed in, works without a key.`), use, { needs: ["always"] });
  };
  updates.add(() => run(suggest));
  run(suggest);
  return [
    ready,
    card(
      row(say("服务", "Service"), say("对话要用到，也可以用来翻译。只想翻译的话不用设置。", "Needed for chat, and an option for translation."), picker(services, () => pref.get("service") || "", (id) => {
        own = false;
        show("");
        pref.set("service", id);
        Kit.modelsChanged();
      }), { wide: true }),
      lines.base,
      lines.key,
      lines.tool,
      lines.model,
      lines.own,
      checking,
    ),
    privacy,
  ];
}

// ---- the library panel ----
// A status for a whole library or a collection at once.
function bulkParts(on) {
  const { bulk } = Kit;
  const choice = { place: bulk.home(), which: "new", status: "Read" };
  const nameOf = (id) => bulk.statuses().find((s) => s.id === id)?.name || id;
  const places = () => bulk.places().map(({ value, name, within }) => [value, name, within]);
  const placeNow = () => bulk.places().find((p) => p.value === choice.place);
  const take = (name) => (value) => void (choice[name] = value);
  let found = { count: 0, marked: 0 };
  let isBusy = false;
  let turn = 0;

  const button = push(say("标记", "Mark"), mark, "main");
  const line = row("…", " ", button, on);
  const [words, about] = line.firstChild.children;
  const undo = push(say("撤销", "Undo"), async () => {
    const count = await busy(() => bulk.undo());
    toast(say(`已恢复 ${count} 篇`, `${count} papers are as before`));
  });
  const undoLine = row(" ", say("Zotero 退出前都可以撤销，之后又改过的不会动。", "Possible until Zotero quits. What you changed since then stays."), undo, on);

  function show() {
    const { count, marked } = found;
    const last = bulk.last();
    undoLine.hidden = !last;
    if (last) undoLine.firstChild.firstChild.textContent = say(`上次把 ${last.count} 篇标为${nameOf(last.status)}`, `Marked ${last.count} papers as ${nameOf(last.status)}`);
    if (isBusy) return;
    words.textContent = count ? say(`会把 ${count} 篇标为${nameOf(choice.status)}`, `${count} papers will be marked as ${nameOf(choice.status)}`) : say("没有要改的文献", "No paper to change");
    about.textContent = [marked && say(`其中 ${marked} 篇已经标过别的状态。`, `${marked} of them have another status now.`), placeNow()?.isShared && say("群组里的其他人也会看到。", "Everyone in the group will see it.")].filter(Boolean).join(say("", " "));
    about.hidden = !about.textContent;
    button.disabled = !count || !pref.get("library") || !pref.get("enabled");
  }
  const recount = () =>
    run(async () => {
      if (isBusy || !line.offsetParent) return;
      const mine = ++turn;
      if (!placeNow()) choice.place = bulk.home();
      const next = await bulk.count(choice);
      if (mine !== turn || isBusy) return;
      found = next;
      show();
    });
  async function busy(action) {
    isBusy = true;
    button.disabled = undo.disabled = true;
    try {
      return await action();
    } finally {
      isBusy = false;
      undo.disabled = false;
      await recount();
      show();
    }
  }
  async function mark() {
    // As it is now. Something may have changed since it was counted.
    found = await bulk.count(choice);
    const { count, marked } = found;
    const name = nameOf(choice.status);
    if (!count) return show();
    if (marked && !sure(say("批量标记", "Mark many papers"), say(`${marked} 篇已经标过别的状态，会一起改成“${name}”。要继续吗？`, `${marked} papers have another status, which will be replaced by “${name}”. Continue?`))) return;
    const n = await busy(() => bulk.mark({ ...choice }, (done, all) => (words.textContent = say(`已标 ${done} / ${all}`, `${done} of ${all}`))));
    toast(say(`已把 ${n} 篇标为${name}`, `Marked ${n} papers as ${name}`));
  }

  updates.add(recount);
  // Counting reads the whole library. It waits until someone looks at it.
  new IntersectionObserver((entries) => entries.at(-1).isIntersecting && recount()).observe(line);
  undoLine.hidden = !bulk.last();
  return [
    card(
      row(say("范围", "Where"), say("文件夹包含它下面的所有子文件夹。", "A collection includes everything below it."), picker(places, () => choice.place, take("place")), on),
      row(say("哪些文献", "Which papers"), say("“打开过的”是未读里曾在 Zotero 打开过文件的。", "“Opened” are unread papers whose file was open in Zotero before."), segments([["new", say("未读的", "Unread")], ["opened", say("打开过的", "Opened")], ["all", say("全部", "All")]], () => choice.which, take("which")), on),
      row(say("标为", "Mark as"), "", picker(() => bulk.statuses().map(({ id, name }) => [id, name]), () => choice.status, take("status")), on),
      line,
      undoLine,
    ),
    note(say("只想改几篇时，在列表里选中它们，面板里就能一起改。", "For a few papers, select them in the list and change them together in the panel.")),
  ];
}

function librarySection() {
  const on = { needs: ["library"] };
  const change = (name) => (value) => {
    pref.set(name, value === "on");
    Kit.libraryChanged();
  };
  const read = (name) => () => (pref.get(name) === false ? "off" : "on");
  const choices = [["on", say("开", "On")], ["off", say("关", "Off")]];
  const reset = push(say("恢复默认排列", "Usual arrangement"), () => {
    if (!sure(say("恢复默认排列", "Usual arrangement"), say("顺序和显示哪些内容会回到最初的样子。写在文献里的内容不会丢。", "The order and what is shown go back to how they were. What is noted in your papers stays."))) return;
    pref.set("libraryPanel", "");
    Kit.libraryChanged();
    toast(say("已经恢复", "Done"));
  });
  return [
    title(say("面板", "Panel")),
    card(
      toggle("library", say("文献面板", "Library panel"), say("在文库页点右上角的小猫打开，盖在 Zotero 的信息栏上，再点一下收起。", "Click the cat at the top right of the library. The panel covers Zotero's item pane until you click again.")),
      row(say("列表里的状态和评级", "Status and rating in the list"), say("多出两列，也可以右键列标题单独隐藏。", "Two more columns. Right-click a column heading to hide one."), segments(choices, read("libraryColumns"), change("libraryColumns")), on),
      row(say("打开论文后标为在读", "Mark opened papers as being read"), say("打开 10 秒以上，而且还没有标过状态。", "After ten seconds, if no status was set before."), segments(choices, read("autoReading"), change("autoReading")), on),
      row(say("显示哪些内容", "What is shown"), say("在面板里点滑杆图标就能排序、隐藏和新建。", "Use the sliders icon in the panel to sort, hide and add."), reset, on),
    ),
    title(say("批量标记", "Mark many papers")),
    ...bulkParts(on),
    title(say("数据在哪里", "Where it is kept")),
    note(say("状态、评级和你新建的内容写在每篇文献的“其他”字段里，一行一个，会随 Zotero 同步，卸载插件也还在。标签就是 Zotero 的标签。导出 BibTeX 时，“其他”字段会出现在备注里。", "Status, rating and your own properties are lines in the field Extra of each entry. They are synced by Zotero and stay without this plugin. Tags are the tags of Zotero. A BibTeX export puts the field Extra into its note.")),
    note(say("“查一下”第一单位时，会把这篇论文的 DOI 发给 openalex.org，没有结果就在本机的 PDF 首页里找。", "Looking up an institution sends the DOI of the paper to openalex.org. Without a result, the first page of the PDF is searched on this computer.")),
  ];
}

// ---- chat and notes ----
function chatSection() {
  const read = (name) => () => pref.get(name) || "";
  const write = (name) => (value) => pref.set(name, value);
  const wishes = make("textarea", { rows: 3, value: pref.get("chatInstructions") || "", placeholder: say("例如：我做生物方向，少用计算机术语；关键结论加粗。", "For example: I am a biologist, avoid computing jargon. Set key findings in bold.") });
  wishes.addEventListener("change", () => pref.set("chatInstructions", wishes.value.trim()));
  updates.add(() => document.activeElement !== wishes && (wishes.value = pref.get("chatInstructions") || ""));
  const on = { needs: ["chat"] };
  const width = () => pref.get("sidebarWidth") || 380;
  const keys = Zotero.isMac ? "⌘" : "Ctrl";
  return [
    title(say("侧边栏", "Sidebar")),
    card(
      toggle("chat", say("对话", "Chat"), say("针对论文提问，回答标出页码。点工具栏的小猫打开。", "Ask about the paper, answers name the pages. Click the cat in the toolbar.")),
      toggle("notes", say("笔记", "Notes"), say("保存为 Zotero 笔记，挂在论文下面，可以同步和搜索。", "Saved as Zotero notes below the paper, so they are synced and found by search.")),
      row(say("宽度", "Width"), say("也可以直接拖动侧边栏的边缘。", "You can also drag the edge of the sidebar."), segments([[320, say("窄", "Narrow")], [380, say("标准", "Normal")], [460, say("宽", "Wide")]], width, (v) => {
        pref.set("sidebarWidth", Number(v));
        Kit.sidebarChanged();
      })),
      row(say("缩放", "Zoom"), say(`在侧边栏里点一下，再按 ${keys} 加 + 或 − 也能调，加 0 恢复。`, `Or click in the sidebar and press ${keys} with + or −. With 0 it goes back to normal.`), range(say("缩放", "Zoom"), Kit.config.LOOKS.sidebarZoom, () => Kit.config.readLook("sidebarZoom"), (value) => pref.set("sidebarZoom", value), (value) => value + "%")),
    ),
    title(say("回答方式", "Answers")),
    card(
      row(say("语言", "Language"), "", segments([["", say("跟随提问", "As asked")], ["zh-CN", "中文"], ["en", "English"]], read("chatLanguage"), write("chatLanguage")), on),
      row(say("详细程度", "Length"), "", segments([["short", say("简短", "Short")], ["", say("适中", "Normal")], ["long", say("详细", "Detailed")]], read("chatDetail"), write("chatDetail")), on),
      row(say("画示意图", "Drawings"), say("需要时在回答里画一张图。", "Draws a sketch in the answer when it helps."), segments([["on", say("开", "On")], ["", say("关", "Off")]], read("chatDrawing"), (v) => {
        pref.set("chatDrawing", v);
        Kit.modelsChanged();
      }), on),
      row(say("思考过程", "Thinking"), say("回答之前，显示模型在想什么。有的模型只给出要点，有的不提供。", "Shows what the model thinks before it answers. Some models only give the main points, some nothing."), segments([["", say("显示", "Show")], ["off", say("不显示", "Hide")]], read("chatThoughts"), write("chatThoughts")), on),
      row(say("选中文字自动带入", "Take selected text"), say("在论文里选中一段，它会出现在输入框里。点发送前不会发出去。", "A passage you select appears in the question box. It is not sent before you click Send."), segments([["", say("开", "On")], ["off", say("关", "Off")]], read("chatFollow"), write("chatFollow")), on),
      row(say("额外要求", "Other wishes"), say("每次提问都会带上。", "Sent with every question."), wishes, { ...on, tall: true }),
    ),
  ];
}

// ---- reading ----
function readingSection() {
  const lines = { needs: ["lineNumbers"], sub: true };
  return [
    title(say("正文", "Text")),
    card(
      toggle("wordSpacing", say("补回缺失的空格", "Restore missing spaces"), say("对照 PDF，把粘在一起的英文单词分开。只改变显示。", "Separates English words that run together. Only the display changes.")),
      toggle("citations", say("悬停查看引用", "Show references on hover"), say("鼠标停在引用或“图 3”上，直接显示那条文献或那张图。", "Rest the pointer on a citation or “Figure 3” to see it.")),
      toggle("resume", say("回到上次读到的地方", "Return to where you stopped"), say("上次在阅读模式里关掉的论文，再次打开时回到同一位置。", "A paper closed in Reading Mode opens there again.")),
    ),
    title(say("图和表", "Figures and tables")),
    card(
      toggle("imageZoom", say("点击图片放大", "Enlarge images"), say("按 Esc 关闭，双指张合可以继续放大。", "Esc closes it, pinch to zoom further.")),
      toggle("captions", say("让图注紧跟对应的图表", "Keep captions with their figures"), say("图注和图被隔开几段时，把图注移回图的旁边。", "Moves a caption back when paragraphs came between.")),
    ),
    title(say("审阅稿（页边带行号的论文）", "Review copies with line numbers")),
    card(
      toggle("lineNumbers", say("隐藏行号", "Hide line numbers"), say("去掉混进正文的行号，并裁掉表格和公式图片边上的行号。", "Removes the numbers from the text and from images of tables and formulas.")),
      toggle("paragraphs", say("接回被切断的段落", "Join cut paragraphs"), say("接回被行号、图表或脚注切断的句子，并把参考文献逐条分开。", "Joins sentences that were cut, and separates references that ran together."), lines),
      toggle("tableText", say("把误认成表格的正文还原成文字", "Show text taken for a table as text"), say("真正的表格仍是图片。", "Real tables stay images."), lines),
      toggle("furniture", say("隐藏重复的页眉、页码和水印", "Hide repeated headers and watermarks"), say("只处理在多页同一位置重复出现的内容。", "Only what appears in the same place on several pages."), lines),
    ),
  ];
}

// ---- the cat ----
function petSection() {
  const usual = Kit.petDefaults;
  const option = (name) => {
    const value = pref.get("pet" + name[0].toUpperCase() + name.slice(1));
    return value === undefined || value === "" ? usual[name] : value;
  };
  const change = (name, value) => {
    pref.set("pet" + name[0].toUpperCase() + name.slice(1), value);
    Kit.pet.restyle();
    refresh();
  };
  const stage = make("div", { className: "stage" });
  const cat = drawCat(["sit", "read", "walk", "sleep"]);
  cat.addEventListener("click", () => cheer(cat));
  stage.append(cat);

  const poses = segments(
    [["read", say("看书", "Reads")], ["sit", say("坐着", "Sits")], ["play", say("玩球", "Plays")], ["walk", say("散步", "Strolls")], ["sleep", say("睡觉", "Naps")]],
    () => (cat.classList.contains("playing") ? "play" : cat.dataset.pose),
    (pose) => {
      cat.classList.toggle("playing", pose === "play");
      cat.dataset.pose = pose === "play" ? "sit" : pose;
    },
  );
  const slider = make("input", { type: "range", min: 2, max: 9, step: 1 });
  slider.setAttribute("aria-label", say("大小", "Size"));
  const amount = make("output", {});
  slider.addEventListener("input", () => change("size", Number(slider.value)));

  const coats = make("div", { className: "coats" });
  for (const [coat, label] of [["orange", say("橘猫", "Orange")], ["grey", say("灰猫", "Grey")], ["black", say("黑猫", "Black")], ["white", say("白猫", "White")]]) {
    const small = drawCat(["sit"]);
    small.classList.add("still");
    const button = make("button", { type: "button", title: label }, small);
    button.dataset.coat = coat;
    button.addEventListener("click", () => {
      change("coat", coat);
      Kit.modelsChanged();
    });
    coats.append(button);
  }

  const update = () => {
    const size = Number(option("size"));
    if (document.activeElement !== slider) slider.value = size;
    amount.textContent = say(`${size * 16} 像素`, `${size * 16} px`);
    cat.style.width = size * 22 + "px";
    cat.style.height = size * 20 + "px";
    document.documentElement.dataset.coat = option("coat");
    for (const button of coats.children) button.setAttribute("aria-pressed", String(button.dataset.coat === option("coat")));
  };
  updates.add(update);
  update();
  const on = { needs: ["pet"] };
  const yesNo = (name) => segments([[true, say("开", "On")], [false, say("关", "Off")]], () => option(name), (v) => change(name, v));
  return [
    card(stage, row(say("看看它的样子", "Have a look"), say("点一下摸摸它。", "Click to pet it."), poses, { needs: ["always"] })),
    title(say("外观", "Looks")),
    card(
      toggle("pet", say("让小猫待在窗口右下角", "Keep the cat in the corner"), say("它陪你看书，等回答和翻译时会翻书，没事就打瞌睡。", "It reads along, turns pages while you wait, and naps when nothing happens.")),
      row(say("大小", "Size"), "", make("div", { className: "control" }, slider, amount), on),
      row(say("花色", "Coat"), say("对话页里的小猫也会换。", "Also for the cat on the chat page."), coats, { needs: [] }),
    ),
    title(say("习惯", "Habits")),
    card(
      row(say("散步和玩毛线球", "Strolls and plays"), say("只在文献库里，读论文时它会安静看书。", "Only in the library. Beside a paper it sits still and reads."), yesNo("plays"), on),
      row(say("说话", "Talks"), say("翻译好、回答好或被摸时冒一句话。", "Says a word when something is done or when you pet it."), yesNo("talks"), on),
      row(say("多久没事就睡觉", "Falls asleep after"), "", segments([[100, say("一会儿", "A while")], [300, say("5 分钟", "5 min")], [900, say("15 分钟", "15 min")], [0, say("不睡", "Never")]], () => option("sleep"), (v) => change("sleep", Number(v))), on),
      row(say("位置", "Place"), say("按住它可以拖到任何地方，双击也能回到角落。", "Drag it anywhere. A double-click sends it back as well."), push(say("回到角落", "Back to the corner"), () => Kit.pet.goHome()), on),
    ),
  ];
}
