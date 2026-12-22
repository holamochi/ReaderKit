"use strict";
// Zotero runs this in a scope of its own, the pane needs it on the window.
window.ReaderKitManager = {
  say: (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en),
  make(name, props = {}, ...children) {
    const el = Object.assign(document.createElementNS("http://www.w3.org/1999/xhtml", name), props);
    el.append(...children);
    return el;
  },
  find(name) {
    return this.pane.querySelector("#reader-kit-" + name);
  },

  init(pane) {
    this.pane = pane;
    this.api = Zotero.ReaderKit.plugins;
    this.find("find-updates").addEventListener("click", () => this.checkUpdates());
    this.draw().catch(Zotero.logError);
  },

  // Runs an action of a row and shows the new state, or what went wrong.
  async run(row, action) {
    row.classList.add("busy");
    try {
      await action();
      await Zotero.Promise.delay(300);
      await this.draw();
    } catch (e) {
      Zotero.logError(e);
      row.classList.remove("busy");
      this.showState(String(e.message || e), "bad");
    }
  },

  showState(text, state = "") {
    this.find("update-state").textContent = text;
    this.find("update-state").dataset.state = state;
  },

  async draw() {
    const { plugins, overlaps, places } = await this.api.list();
    this.find("overlaps").replaceChildren(...overlaps.map((o) => this.drawOverlap(o)));
    this.find("plugins").replaceChildren(...plugins.map((p) => this.drawPlugin(p)));
    this.find("places-box").hidden = !places.length;
    this.find("places").replaceChildren(...places.map(([place, names]) => this.make("li", {}, this.make("strong", { textContent: place }), this.say("：", ": ") + names.join(this.say("、", ", ")))));
  },

  drawOverlap({ id, feature, name, text }) {
    const { make, say } = this;
    const row = make("div", { className: "overlap" });
    const button = (label, action) => {
      const b = make("button", { textContent: label });
      b.addEventListener("click", () => this.run(row, action));
      return b;
    };
    row.append(make("p", {}, make("strong", { textContent: name }), " ", text));
    const choices = make("div", { className: "actions" });
    if (feature) choices.append(button(say("关闭 Reader Kit 的这项功能", "Switch this part of Reader Kit off"), () => Zotero.Prefs.set("extensions.zotero.readerKit." + feature, false, true)));
    choices.append(button(say(`停用 ${name}`, `Disable ${name}`), () => this.api.setEnabled(id, false)));
    row.append(choices);
    return row;
  },

  drawPlugin(p) {
    const { make, say } = this;
    const row = make("div", { className: "plugin" + (p.active ? "" : " off") });
    const box = make("input", { type: "checkbox", checked: p.enabled, disabled: p.own, title: p.own ? say("Reader Kit 自己不能在这里停用", "Reader Kit cannot be switched off here") : say("启用或停用", "Enable or disable") });
    box.addEventListener("change", () => this.run(row, () => this.api.setEnabled(p.id, box.checked)));
    const icon = make("img", { src: p.icon, alt: "" });
    const text = make("div", { className: "text" }, make("div", {}, make("strong", { textContent: p.name }), " ", make("span", { className: "dim", textContent: p.version })), make("div", { className: "dim", textContent: p.description }));
    if (p.unusable) text.append(make("div", { className: "bad", textContent: say("已启用但没有运行，可能不支持这个版本的 Zotero。", "Enabled but not running. It may not support this version of Zotero.") }));
    if (p.errors.length) {
      const list = make("ul", {}, ...[...new Set(p.errors)].slice(-5).map((e) => make("li", { textContent: e })));
      text.append(make("details", {}, make("summary", { className: "bad", textContent: say(`本次运行出过 ${p.errors.length} 次错`, `${p.errors.length} errors since Zotero started`) }), list));
    }
    const actions = make("div", { className: "actions" });
    const button = (label, action, className = "") => {
      const b = make("button", { textContent: label, className });
      b.addEventListener("click", action);
      actions.append(b);
    };
    if (p.update) button(say(`更新到 ${p.update}`, `Update to ${p.update}`), () => this.run(row, () => this.api.update(p.id)), "main");
    if (p.settings && !p.own) button(say("设置", "Settings"), () => this.api.openSettings(p.id));
    if (p.homepage) button(say("主页", "Homepage"), () => Zotero.launchURL(p.homepage));
    if (!p.own)
      button(say("移除", "Remove"), () => {
        const question = say(`移除插件“${p.name}”？它自己的设置可能会保留。`, `Remove the plugin “${p.name}”? Its own settings may stay.`);
        if (Services.prompt.confirm(window, say("移除插件", "Remove plugin"), question)) this.run(row, () => this.api.remove(p.id));
      });
    row.append(box, icon, text, actions);
    return row;
  },

  async checkUpdates() {
    const button = this.find("find-updates");
    button.disabled = true;
    this.showState(this.say("正在检查…", "Checking…"));
    try {
      const { found, failed } = await this.api.checkUpdates();
      const result = found ? this.say(`有 ${found} 个插件可以更新。`, `${found} plugins can be updated.`) : this.say("没有发现新版本。", "No newer versions found.");
      const problem = failed.length ? this.say(`这些插件没有返回更新信息：${failed.join("、")}。`, `No update information from ${failed.join(", ")}.`) : "";
      this.showState(result + " " + problem, failed.length ? "bad" : "good");
      await this.draw();
    } catch (e) {
      Zotero.logError(e);
      this.showState(String(e.message || e), "bad");
    } finally {
      button.disabled = false;
    }
  },
};
