// All plugins of Zotero: switch, update, remove, and the way to their settings.
function pluginsSection() {
  const api = Kit.plugins;
  const overlaps = make("div");
  const list = make("div", { className: "card" });
  const places = make("div");
  const state = make("span", { className: "note" });

  const showState = (words, mood = "") => {
    state.textContent = words;
    state.dataset.state = mood;
  };
  // Runs an action of a line and shows the new state, or what went wrong.
  const work = (line, action) =>
    run(async () => {
      line.classList.add("busy");
      try {
        await action();
        await Zotero.Promise.delay(300);
        await draw();
      } finally {
        line.classList.remove("busy");
      }
    });

  function drawOverlap({ id, feature, name, text }) {
    const line = make("div", { className: "overlap" }, make("p", {}, make("strong", { textContent: name }), " ", text));
    if (feature) line.append(push(say("关闭 Reader Kit 的这项功能", "Switch this part of Reader Kit off"), () => work(line, () => pref.set(feature, false))));
    line.append(push(say(`停用 ${name}`, `Disable ${name}`), () => work(line, () => api.setEnabled(id, false))));
    return line;
  }

  function drawPlugin(p) {
    const line = make("div", { className: "plugin" + (p.active ? "" : " off") });
    line.dataset.id = p.id;
    const text = make("div", { className: "text" }, make("div", {}, make("strong", { textContent: p.name }), " ", make("small", { textContent: p.version })), make("small", { textContent: p.description }));
    if (p.unusable) text.append(make("div", { textContent: say("已启用但没有运行，可能不支持这个版本的 Zotero。", "Enabled but not running. It may not support this version of Zotero.") }));
    if (p.errors.length)
      text.append(
        make(
          "details",
          {},
          make("summary", { textContent: say(`本次运行出过 ${p.errors.length} 次错`, `${p.errors.length} errors since Zotero started`) }),
          make("ul", {}, ...[...new Set(p.errors)].slice(-5).map((e) => make("li", { textContent: e }))),
        ),
      );
    const actions = make("div", { className: "actions" });
    if (p.own && Kit.updates.isWanted()) actions.append(push(say(`更新到 ${Kit.updates.state.update.version}…`, `Update to ${Kit.updates.state.update.version}…`), () => showSection("general"), "main"));
    if (p.update) actions.append(push(say(`更新到 ${p.update}`, `Update to ${p.update}`), () => work(line, () => api.update(p.id)), "main"));
    if (p.settings && !p.own) actions.append(push(say("设置…", "Settings…"), () => api.openSettings(p.id)));
    if (p.homepage) actions.append(push(say("主页", "Homepage"), () => Zotero.launchURL(p.homepage)));
    if (!p.own)
      actions.append(
        push(say("移除…", "Remove…"), () => {
          if (sure(say("移除插件", "Remove plugin"), say(`移除插件“${p.name}”？它自己的设置可能会保留。`, `Remove the plugin “${p.name}”? Its own settings may stay.`))) return work(line, () => api.remove(p.id));
        }),
      );
    const button = make("button", { type: "button", className: "switch", disabled: p.own, title: p.own ? say("Reader Kit 自己不能在这里停用", "Reader Kit cannot be switched off here") : say("启用或停用", "Enable or disable") });
    button.setAttribute("role", "switch");
    button.setAttribute("aria-checked", String(p.enabled));
    button.setAttribute("aria-label", p.name);
    button.addEventListener("click", () => work(line, () => api.setEnabled(p.id, !p.enabled)));
    line.append(make("img", { src: p.icon, alt: "" }), text, actions, button);
    return line;
  }

  async function draw() {
    const found = await api.list();
    overlaps.replaceChildren(...found.overlaps.map(drawOverlap));
    const isFirst = !list.childElementCount;
    resizeWith(list, () => list.replaceChildren(...found.plugins.map(drawPlugin)));
    if (isFirst) for (const line of list.children) arrive(line);
    places.replaceChildren();
    if (found.places.length)
      places.append(
        title(say("谁在哪里添加了东西", "Who adds something where")),
        card(...found.places.map(([place, names]) => row(place, names.join(say("、", ", ")), null, { needs: ["always"] }))),
        note(say("这些位置有不止一个插件。界面拥挤或行为异常时，可以逐个停用来排查。", "More than one plugin adds something here. If the reader looks crowded or misbehaves, disable them one by one.")),
      );
    setBadge("plugins", found.overlaps.length);
  }

  const find = push(say("检查更新", "Check for updates"), async () => {
    find.disabled = true;
    showState(say("正在检查…", "Checking…"));
    try {
      const [{ found, failed }] = await Promise.all([api.checkUpdates(), Kit.updates.check(true)]);
      const problem = failed.length ? say(`这些插件没有返回更新信息：${failed.join("、")}。`, `No update information from ${failed.join(", ")}.`) : "";
      showState((found ? say(`有 ${found} 个插件可以更新。`, `${found} plugins can be updated.`) : say("没有发现新版本。", "No newer versions found.")) + " " + problem, failed.length ? "bad" : "good");
      await draw();
    } finally {
      find.disabled = false;
    }
  });
  run(draw);
  return [make("div", { className: "row" }, find, state), overlaps, list, places];
}
