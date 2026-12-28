"use strict";
// All plugins of Zotero in one place: switch, update, remove, and what they do
// to each other. Uses only what Zotero offers to every plugin.
const OWN = "reader-kit@local";

// Known plugins that do the same as a part of Reader Kit.
// `feature` is the switch of that part, null if the plugin is simply replaced.
var OVERLAPS = [
  { id: "reader-word-spacing@local", feature: null, text: ["Reader Kit 已包含它的全部功能，可以移除。", "Reader Kit does everything it does. You can remove it."] },
  { id: "reader-patches@local", feature: null, text: ["这是 Reader Kit 的旧名字，请移除，否则会重复处理。", "This is the old name of Reader Kit. Remove it, or papers are changed twice."] },
  { id: "reader-hide-line-numbers@local", feature: null, text: ["已并入 Reader Kit，请移除，否则会重复处理。", "Now part of Reader Kit. Remove it, or papers are changed twice."] },
  { id: "reader-image-zoom@local", feature: null, text: ["已并入 Reader Kit，请移除，否则点图片会打开两次。", "Now part of Reader Kit. Remove it, or an image opens twice."] },
  { id: "bilingual-reader@zotero.local", feature: "translation", text: ["它和 Reader Kit 的段落翻译都会在原文下面插入译文，同时使用会出现两份。建议只留一个。", "It and the translation of Reader Kit both put text below the paragraphs, so you would see two translations. Keep one of them."] },
  { id: "zoteropdftranslate@euclpts.com", feature: "selection", text: ["它和 Reader Kit 都会翻译选中的文字。它的译文框出现时，Reader Kit 会让开，不会显示两份。想用 Reader Kit 的，请在它的设置里关掉“启用阅读器选择弹窗”。", "Both translate what you select. Reader Kit steps back whenever the other one shows its translation, so you never see two. To use Reader Kit instead, switch off the popup in the settings of that plugin."] },
  { id: "zusia@firekern.github.io", feature: "chat", text: ["它和 Reader Kit 的侧边栏都停在阅读器旁边，同时打开会挤占正文。建议只留一个。", "It and the sidebar of Reader Kit both sit beside the reader and leave little room for the paper. Keep one of them."] },
  { id: "md-notes@wuok.dev", feature: "notes", text: ["它和 Reader Kit 都提供侧边栏笔记，但保存位置不同：它用 Markdown 文件，Reader Kit 用 Zotero 笔记。注意别把笔记分散在两处。", "Both offer notes beside the paper but store them differently: it uses Markdown files, Reader Kit uses Zotero notes. Take care not to spread your notes over both."] },
];

// Where plugins add something, for the overview of who is where.
const PLACES = {
  renderToolbar: ["阅读器工具栏", "Reader toolbar"],
  renderTextSelectionPopup: ["选中文字后的弹窗", "Popup of a text selection"],
  renderSidebarAnnotationHeader: ["注释列表", "List of annotations"],
  createAnnotationContextMenu: ["注释的右键菜单", "Menu of an annotation"],
  createViewContextMenu: ["正文的右键菜单", "Menu of the text"],
};

// Errors that name the package of a plugin: Map id -> [messages], newest last.
function sortErrors(messages, ids) {
  const found = new Map();
  for (const message of messages) {
    const id = ids.find((i) => message.includes(i + ".xpi") || message.includes(encodeURIComponent(i) + ".xpi") || message.includes("/" + i + "/"));
    if (id) found.set(id, [...(found.get(id) || []), message]);
  }
  return found;
}

// "[JavaScript Error: "text" {file: …" becomes "text".
const shortError = (message) => (message.match(/^\[JavaScript \w+: "([^]*?)" \{file/)?.[1] || message).split("\n")[0].slice(0, 220);

// What to tell the user about plugins that get in each other's way.
function findOverlaps(active, isOn) {
  return OVERLAPS.filter((o) => active.includes(o.id) && (!o.feature || isOn(o.feature))).map(({ id, feature, text }) => ({ id, feature, text: say(...text) }));
}

function createPluginManager({ AddonManager, isOn, icon }) {
  const updates = new Map(); // id -> AddonInstall
  const addon = (id) => AddonManager.getAddonByID(id);
  const paneOf = (id) => Zotero.PreferencePanes.pluginPanes.find((p) => p.pluginID === id);

  return {
    async list() {
      const all = await AddonManager.getAddonsByTypes(["extension"]);
      const ids = all.map((a) => a.id);
      const errors = sortErrors(Zotero.getErrors(true).map(String), ids);
      const plugins = all
        .filter((a) => !a.isSystem && !a.hidden)
        .map((a) => ({
          id: a.id,
          own: a.id === OWN,
          name: a.name,
          version: a.version,
          description: a.description || "",
          icon: a.iconURL || icon,
          active: a.isActive,
          enabled: !a.userDisabled,
          // Installed for another version of Zotero, or damaged.
          unusable: !a.userDisabled && !a.isActive,
          homepage: /^https?:/.test(a.homepageURL || "") ? a.homepageURL : "",
          settings: !!paneOf(a.id),
          update: updates.get(a.id)?.version || "",
          errors: (errors.get(a.id) || []).map(shortError),
        }))
        .sort((a, b) => b.own - a.own || a.name.localeCompare(b.name));
      const active = plugins.filter((p) => p.active);
      const nameOf = (id) => plugins.find((p) => p.id === id)?.name || id;
      const places = Object.entries(PLACES)
        .map(([type, name]) => [say(...name), [...new Set(Zotero.Reader._registeredListeners.filter((l) => l.type === type && l.pluginID).map((l) => nameOf(l.pluginID)))]])
        .filter(([, names]) => names.length > 1);
      return { plugins, overlaps: findOverlaps(active.map((p) => p.id), isOn).map((o) => ({ ...o, name: nameOf(o.id) })), places };
    },

    async setEnabled(id, on) {
      const a = await addon(id);
      await (on ? a.enable() : a.disable());
    },

    async remove(id) {
      await (await addon(id)).uninstall();
    },

    // Asks every plugin's update address. Returns { found, failed: [names] }.
    async checkUpdates() {
      const failed = [];
      // Reader Kit looks for its own updates, see updates.js.
      const all = (await AddonManager.getAddonsByTypes(["extension"])).filter((a) => !a.isSystem && !a.hidden && a.id !== OWN);
      const check = (a) =>
        new Promise((resolve) => {
          const done = () => resolve();
          a.findUpdates(
            {
              onUpdateAvailable: (x, install) => updates.set(a.id, install),
              onNoUpdateAvailable: () => updates.delete(a.id),
              onUpdateFinished: (x, error) => {
                if (error) failed.push(a.name);
                done();
              },
            },
            AddonManager.UPDATE_WHEN_USER_REQUESTED,
          );
          // An address that never answers must not hold up the others.
          Zotero.Promise.delay(20000).then(() => {
            if (!failed.includes(a.name) && !finished.has(a.id)) failed.push(a.name);
            done();
          });
        }).then(() => finished.add(a.id));
      const finished = new Set();
      await Promise.all(all.map(check));
      return { found: updates.size, failed };
    },

    async update(id) {
      const install = updates.get(id);
      if (!install) return;
      await install.install();
      updates.delete(id);
    },

    openSettings(id) {
      const pane = paneOf(id);
      if (pane) Zotero.Utilities.Internal.openPreferences(pane.id);
    },
  };
}
