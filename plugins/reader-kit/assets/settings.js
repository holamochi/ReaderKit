"use strict";
// Zotero runs this in a scope of its own, the pane needs it on the window.
window.ReaderKitSettings = {
  branch: "extensions.zotero.readerKit.",

  init(pane) {
    this.pane = pane;
    for (const box of pane.querySelectorAll("checkbox[preference]"))
      for (const event of ["syncfrompreference", "synctopreference"])
        box.addEventListener(event, () => this.update());
    this.update();
    this.showProblems();
    this.showOldSpacing().catch(Zotero.logError);
    this.initTranslation().catch(Zotero.logError);
  },

  // Grey out what has no effect while the switch above it is off.
  update() {
    const isOn = (name) => !!Zotero.Prefs.get(this.branch + name, true);
    for (const box of this.pane.querySelectorAll("[data-needs] checkbox")) {
      let on = true;
      for (let e = box.closest("[data-needs]"); e; e = e.parentElement.closest("[data-needs]"))
        on &&= isOn(e.dataset.needs);
      box.disabled = !on;
      box.nextElementSibling.classList.toggle("disabled", !on);
    }
  },

  reset() {
    for (const box of this.pane.querySelectorAll("checkbox[preference]"))
      Zotero.Prefs.clear(box.getAttribute("preference"), true);
    this.update();
  },

  // A feature that failed says so below its switch.
  showProblems() {
    for (const [feature, message] of Zotero.ReaderKit.problems) {
      const box = this.pane.querySelector(`checkbox[preference="${this.branch}${feature}"]`);
      const note = Object.assign(document.createElementNS("http://www.w3.org/1999/xhtml", "p"), { className: "problem" });
      note.textContent = this.say("上次运行时出错：", "Last error: ") + message;
      box?.nextElementSibling.after(note);
    }
  },

  async showOldSpacing() {
    const addon = await Zotero.ReaderKit.findSpacingPlugin();
    this.find("old-spacing").hidden = !addon?.isActive;
  },

  async removeOldSpacing() {
    await (await Zotero.ReaderKit.findSpacingPlugin())?.uninstall();
    await this.showOldSpacing();
  },

  say: (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en),
  find(name) {
    return this.pane.querySelector("#reader-kit-" + name);
  },

  // ---- translation service ----
  async initTranslation() {
    const { config, providers, languages } = Zotero.ReaderKit;
    const option = (value, label) => {
      const o = document.createElementNS("http://www.w3.org/1999/xhtml", "option");
      return Object.assign(o, { value, textContent: label });
    };
    this.option = option;
    const service = this.find("service");
    service.append(option("", this.say("请选择…", "Choose…")));
    for (const { id, name } of providers) service.append(option(id, name || this.say("其他（兼容 OpenAI 接口）", "Other (OpenAI-compatible)")));
    service.value = config.get("service") || "";
    const names = new Intl.DisplayNames([Zotero.locale], { type: "language" });
    const language = this.find("language");
    for (const l of languages) language.append(option(l, names.of({ "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" }[l] || l)));
    language.value = config.readLanguage();
    language.addEventListener("change", () => config.set("language", language.value));

    const size = this.find("size");
    for (const [value, label] of [[84, this.say("小", "Small")], [96, this.say("标准", "Normal")], [108, this.say("大", "Large")], [122, this.say("特大", "Very large")]]) size.append(option(value, label));
    size.value = config.get("translationSize") || 96;
    size.addEventListener("change", () => config.set("translationSize", Number(size.value)));

    service.addEventListener("change", () => {
      config.set("service", service.value);
      Zotero.ReaderKit.modelsChanged();
      this.showService().catch(Zotero.logError);
    });
    const save = (field, name) =>
      this.find(field).addEventListener("change", (e) => {
        config.update(service.value, { [name]: e.target.value.trim() });
        this.showResult("");
        this.showPrivacy();
      });
    save("address", "base");
    save("model-name", "model");
    this.find("key").addEventListener("change", () => this.saveKey().catch((e) => this.showResult(String(e.message || e), "bad")));
    this.find("model").addEventListener("change", (e) => {
      const own = e.target.value === "…";
      this.find("model-name").hidden = !own;
      if (own) this.find("model-name").focus();
      else {
        config.update(service.value, { model: e.target.value });
        Zotero.ReaderKit.modelsChanged();
      }
      this.showResult("");
    });
    this.find("check").addEventListener("click", () => this.check());
    await this.showService();
  },

  async showService() {
    const { config, hasKey } = Zotero.ReaderKit;
    const id = this.find("service").value;
    const service = id && config.describe(id);
    for (const name of ["address", "key", "model", "model-name", "check"]) this.find(name).disabled = !service;
    this.showResult("");
    this.find("address").value = service?.base || "";
    const key = this.find("key");
    key.value = "";
    key.placeholder = !service ? "" : (await hasKey(id)) ? this.say("已保存，填写可替换", "Saved. Type to replace it") : service.needsKey ? "" : this.say("不需要可留空", "Leave empty if not needed");
    this.showModels(service);
    this.showPrivacy();
    const show = (name, on) => {
      for (const el of [this.find(name), this.pane.querySelector(`label[for="reader-kit-${name}"]`)]) el.hidden = !on;
    };
    for (const name of ["address", "key"]) show(name, !service?.tool);
    show("tool", !!service?.tool);
    if (service?.tool) await this.showTool(service);
  },

  // What was found of Claude Code or Codex, and what is missing.
  async showTool(service) {
    const { toolState, tools } = Zotero.ReaderKit;
    const { signIn } = tools[service.tool];
    const status = this.find("tool");
    const tell = (text, state) => {
      if (this.find("service").value !== service.id) return;
      status.textContent = text;
      status.dataset.state = state;
    };
    tell(this.say("正在查找…", "Looking…"), "");
    const { installed, path, version, signedIn, models } = await toolState(service.tool);
    if (installed) {
      const what = `${service.name} ${version}`.trim();
      if (this.find("service").value === service.id) this.showModels(service, models);
      if (signedIn === false) tell(this.say(`${what} 已安装，但没有登录或登录已过期。请在终端运行 ${signIn}。位置：${path}`, `${what} is installed but not signed in. Run ${signIn} in a terminal. Path: ${path}`), "bad");
      else tell(this.say(`${what}，已登录。位置：${path}`, `${what}, signed in. Path: ${path}`), "good");
    } else {
      tell(this.say(`没有找到 ${service.name}。安装后重新打开这个页面。`, `${service.name} was not found. Install it, then open this page again.`), "bad");
    }
  },

  // The models of Claude Code and Codex come from the program itself.
  showModels(service, toolModels) {
    const { option } = this;
    const list = this.find("model");
    const { model = "", models = [] } = service || {};
    const known = models.includes(model);
    if (service?.tool) {
      if (!toolModels) return void Zotero.ReaderKit.toolState(service.tool).then(({ models }) => this.find("service").value === service.id && this.showModels(service, models));
      const found = toolModels.filter((m) => m.id);
      if (model && !found.some((m) => m.id === model)) found.push({ id: model, name: model });
      list.replaceChildren(option("", this.say("用程序自己的设置", "As set in the program")), ...found.map((m) => option(m.id, m.name)), option("…", this.say("手动填写…", "Type a name…")));
      list.value = model;
      this.find("model-name").hidden = true;
      return;
    }
    list.replaceChildren(
      ...(model ? [] : [option("", models.length ? this.say("请选择…", "Choose…") : this.say("检测后从列表里选", "Check first, then choose"))]),
      ...models.map((m) => option(m, m)),
      option("…", this.say("手动填写…", "Type a name…")),
    );
    list.value = known || !model ? model : "…";
    const name = this.find("model-name");
    name.hidden = known || !model;
    name.value = model;
  },

  showPrivacy() {
    const service = Zotero.ReaderKit.config.describe(this.find("service").value);
    let host, isLocal;
    try {
      ({ host, isLocal } = Zotero.ReaderKit.destination(service));
    } catch (e) {}
    this.find("privacy").textContent = !host
      ? ""
      : isLocal
        ? this.say("论文文字只在这台电脑上处理。", "The text of your papers stays on this computer.")
        : this.say(`翻译时，论文文字会发送到 ${host}。审稿论文第一次翻译前会再问你一次。`, `Translating sends the text of the paper to ${host}. For papers under review you are asked first.`);
  },

  async saveKey() {
    const input = this.find("key");
    const key = input.value.trim();
    if (!key) return;
    await Zotero.ReaderKit.saveKey(this.find("service").value, key);
    input.value = "";
    input.placeholder = this.say("已保存，填写可替换", "Saved. Type to replace it");
    this.showResult("");
  },

  showResult(text, state = "") {
    const result = this.find("result");
    result.textContent = text;
    result.dataset.state = state;
  },

  async check() {
    const { config, explain } = Zotero.ReaderKit;
    const id = this.find("service").value;
    const button = this.find("check");
    button.disabled = true;
    this.showResult(this.say("正在检测…", "Checking…"));
    try {
      await this.saveKey();
      const { model, answer, other, ms } = await config.check(id);
      if (this.find("service").value !== id) return;
      this.showModels(config.describe(id));
      if (!model && !config.describe(id).tool)
        this.showResult(
          other.length
            ? this.say(`连上了，但这里只有不能对话的模型：${other.slice(0, 3).join("、")}`, `Connected, but the only models here cannot hold a conversation: ${other.slice(0, 3).join(", ")}`)
            : this.say("连上了，但没有找到模型。请手动填写模型名称。", "Connected, but no models were found. Type the name of a model."),
          "bad",
        );
      else if (!answer) this.showResult(this.say(`${model} 没有按要求返回译文，换一个模型试试。`, `${model} did not answer as asked. Try another model.`), "bad");
      else this.showResult(this.say(`可以用。${model || config.describe(id).name}，${(ms / 1000).toFixed(1)} 秒：${answer}`, `Works. ${model || config.describe(id).name}, ${(ms / 1000).toFixed(1)} s: ${answer}`), "good");
    } catch (e) {
      Zotero.logError(e);
      if (this.find("service").value !== id) return;
      this.showModels(config.describe(id));
      this.showResult(explain(e, config.describe(id).name), "bad");
    } finally {
      Zotero.ReaderKit.modelsChanged();
      button.disabled = false;
    }
  },
};
