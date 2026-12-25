// The pages about the library: how much is read, one paper, several papers, and
// the arrangement of all that. The plugin has the data, see ../library.js; here
// it is drawn and changed.
const TINTS = ["gray", "red", "orange", "yellow", "green", "blue", "purple"];
const on = (el, type, action) => (el.addEventListener(type, action), el);

// A colour of the palette or that of a tag in Zotero.
function paint(el, color) {
  const isName = TINTS.includes(color);
  el.style.setProperty("--tint", isName ? `var(--${color})` : color || "var(--gray)");
  el.style.setProperty("--tint-soft", isName ? `var(--mark-${color})` : color ? `color-mix(in srgb, ${color} 24%, transparent)` : "var(--soft)");
  return el;
}
const dot = (color, isBlank = false) => paint(make("i", { className: "dot" + (isBlank ? " blank" : "") }), color);

function makeTool(name, label, title, action, className = "") {
  const button = make("button", { type: "button", className: "tool " + className });
  dress(button, name, label, { title: title || label });
  return on(button, "click", () => run(() => action(button)));
}
const makePush = (label, action, className = "") => {
  const button = make("button", { type: "button", className: "push " + className, textContent: label });
  return on(button, "click", () => run(() => action(button)));
};

// Like openMenu(), with anything in it. It closes in the same way.
function openFloat(anchor, build) {
  const again = menu?.anchor === anchor;
  closeMenu();
  if (again) return;
  const element = make("div", { className: "floating sheet" });
  element.setAttribute("role", "dialog");
  document.body.append(element);
  menu = { element, anchor };
  build(element);
  anchor.classList.add("open");
  anchor.setAttribute("aria-expanded", "true");
  const at = anchor.getBoundingClientRect();
  const above = at.bottom + element.offsetHeight + 14 > innerHeight && at.top > innerHeight - at.bottom;
  element.style.maxHeight = (above ? at.top : innerHeight - at.bottom) - 14 + "px";
  element.style.left = Math.max(8, Math.min(at.left, innerWidth - element.offsetWidth - 8)) + "px";
  element.style[above ? "bottom" : "top"] = (above ? innerHeight - at.top : at.bottom) + 6 + "px";
  element.style.transformOrigin = `${at.left + at.width / 2 - element.offsetLeft}px ${above ? "100%" : "0"}`;
  element.style.animation = "none";
  arrive(element, "scale(0.92)", 260);
}

function createLibraryPage({ sheet, bar, scopes, arrange, badge, tell }) {
  const TYPES = [
    ["select", say("单选", "One choice"), say("例如阶段，一次选一个", "For example a stage")],
    ["multi", say("多选", "Several choices"), say("例如研究方向，可以选几个", "For example topics")],
    ["rating", say("星级", "Stars"), say("一到五颗星", "One to five")],
    ["text", say("文字", "Words"), say("自己写一段", "Anything you like")],
  ];
  const NEW = "new";
  const READ = "Read";
  let view = ""; // "overview", "paper", "several", "arrange" or "" while hidden
  let update = () => {};
  let info = null; // what is on the page, as the plugin describes it
  let still = ""; // what of it does not change with a click on this page
  let waiting = 0; // a refresh that waits until nothing is being typed or chosen
  let turn = 0;
  let coming = 0; // pages that are on their way
  let again = false; // something has changed meanwhile
  let pillTimer = 0;
  let pillStays = 0; // until then the line outlives a new page
  const pages = new Map(); // id of a file -> what its first page says
  let isFound = false; // the line at the end tells how many are shown

  const lines = (...rows) => make("div", { className: "lines" }, ...rows);
  const line = (name, box) => make("div", { className: "line" }, make("span", { className: "name", textContent: name, title: name }), box);
  const head = (words, ...tools) => make("h2", {}, make("span", { textContent: words }), make("span", { className: "space" }), ...tools);
  const isEditing = () => !!sheet.querySelector(".field:focus") || !!menu;
  const shown = (blocks, id) => blocks.find((b) => b.id === id)?.shown;

  // ---- the line above the end of the page ----
  const AWAY = "translateY(14px) scale(0.97)";
  function putAway() {
    reveal(bar, false, AWAY);
    tell.floor();
  }
  function pill(words, label, action, stays = false) {
    clearTimeout(pillTimer);
    isFound = false;
    bar.replaceChildren(make("span", { textContent: words, title: words }), ...(label ? [makePush(label, () => (hush(), action()))] : []));
    bar.classList.toggle("plain", !label);
    reveal(bar, true, AWAY);
    tell.floor();
    pillStays = Date.now() + 1500;
    if (!stays) pillTimer = setTimeout(hush, 6000);
  }
  function hush() {
    clearTimeout(pillTimer);
    isFound = false;
    putAway();
    if (view === "overview") showFound();
  }
  const undo = async () => {
    await call("library.undo");
    await refresh();
  };
  function showFound() {
    const isChosen = Object.values(info.filters).some((f) => (Array.isArray(f) ? f.length : f));
    badge(isChosen);
    if (!isChosen) return void (isFound && ((isFound = false), putAway()));
    const words = say(`显示 ${info.shown} 篇，共 ${info.total} 篇`, `${info.shown} of ${info.total} papers`);
    if (isFound) return void (bar.firstChild.textContent = words);
    if (isShown(bar) && !isFound) return;
    pill(words, say("全部显示", "Show all"), () => choose(), true);
    isFound = true;
  }

  // ---- values ----
  // Changes the papers on this page. The answer is how they are now.
  async function commit(prop, data) {
    const mine = info;
    const next = await call("library.set", { ids: mine.ids, prop: prop.id, ...data });
    if (mine !== info || !next) return;
    info = next;
    update();
    if (next.ids.length > 1) pill(say(`已改 ${next.ids.length} 篇的${prop.name}`, `Changed ${prop.name} of ${next.ids.length} papers`), say("撤销", "Undo"), undo);
  }
  const propNow = (id) => info.props.find((p) => p.id === id);

  function tintMenu(options) {
    menu?.element.querySelectorAll(".row button").forEach((button, i) => options[i] && button.querySelector("div").before(dot(options[i].color, options[i].id === NEW)));
  }
  function chooseOption(anchor, prop) {
    const { options } = propNow(prop.id);
    const { same, value } = info.values[prop.id];
    const items = options.map((o) => ({ value: o.id, label: o.name, on: same && value === o.id }));
    if (prop.id !== "status" && value) items.push({ value: "", label: say("清空", "Clear"), on: false });
    openMenu(anchor, [options.length ? { items } : { note: say("还没有选项。在“自定义面板”里添加。", "No choices yet. Add them while arranging the panel.") }], (chosen) => run(() => commit(prop, { value: chosen || null })));
    tintMenu(options);
  }

  function chooseSeveral(anchor, prop) {
    openFloat(anchor, (box) => {
      const hint = say("找一个，或者新建", "Find one or make a new one");
      const input = make("input", { type: "text", placeholder: hint });
      input.setAttribute("aria-label", hint);
      const list = make("div", { className: "terms" });
      let options = propNow(prop.id).options;
      const count = (id) => info.values[prop.id].list.find((v) => v.id === id)?.count || 0;
      const flip = async (id) => {
        await commit(prop, count(id) === info.ids.length ? { drop: id } : { add: id });
        draw();
      };
      const draw = () => {
        const text = input.value.trim();
        const fitting = options.filter((o) => o.name.toLowerCase().includes(text.toLowerCase()));
        const isNew = text && !options.some((o) => o.name === text);
        list.replaceChildren(
          ...fitting.slice(0, 40).map((o) => {
            const chip = make("button", { type: "button", className: "term" }, ...(o.color ? [dot(o.color)] : []), make("span", { textContent: o.name }));
            chip.setAttribute("aria-pressed", String(count(o.id) === info.ids.length));
            return on(chip, "click", () => run(() => flip(o.id)));
          }),
          ...(isNew
            ? [
                on(make("button", { type: "button", className: "term" }, icon("plus"), make("span", { textContent: say(`新建“${text}”`, `New: ${text}`) })), "click", () =>
                  run(async () => {
                    input.value = "";
                    options = [...options, { id: text, name: text, color: "" }];
                    await flip(text);
                    input.focus();
                  }),
                ),
              ]
            : []),
          ...(!fitting.length && !isNew ? [make("span", { className: "quiet", textContent: say("还没有，输入名字就能新建。", "None yet. Type a name to make one.") })] : []),
        );
      };
      on(input, "input", draw);
      on(input, "keydown", (e) => {
        if (e.key !== "Enter" || e.isComposing || !input.value.trim()) return;
        // The one with exactly this name, or a new one.
        const same = options.find((o) => o.name.toLowerCase() === input.value.trim().toLowerCase());
        if (same) run(() => flip(same.id));
        else list.querySelector(".term:last-child")?.click();
        input.value = "";
        draw();
      });
      draw();
      box.append(input, list);
      setTimeout(() => input.focus({ preventScroll: true }));
      if (prop.zotero)
        run(async () => {
          options = await call("library.tags", { ids: info.ids });
          if (box.isConnected) draw();
        });
    });
  }

  function stars(value, choose, label) {
    const box = make("span", { className: "stars" });
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", label);
    for (let i = 1; i <= 5; i++) {
      const name = say(`${i} 星`, i === 1 ? "1 star" : `${i} stars`);
      const button = make("button", { type: "button", title: name }, icon("star"));
      button.setAttribute("aria-label", name);
      box.append(on(button, "click", () => run(() => choose(i === box.value ? 0 : i))));
    }
    box.show = (next, moves = true) => {
      const old = box.value || 0;
      box.value = next || 0;
      Array.from(box.children).forEach((button, i) => {
        button.classList.toggle("on", i < box.value);
        button.setAttribute("aria-pressed", String(i < box.value));
        // The new ones light up one after the other.
        if (moves && i < box.value && i >= old && !isCalm(button)) animate(button.firstChild, [{ transform: "scale(0.4)", opacity: 0.3 }, {}], { duration: TIME.arrive, delay: (i - old) * 35, easing: SPRING, fill: "backwards" });
      });
    };
    box.show(value, false);
    return box;
  }

  // Shows words, and after a click a field in the same place.
  function words({ text, brief = text, long = false, remark = false, fixed = false, waiting = false, label, empty = say("添加", "Add") }, save) {
    if (waiting) return make("span", { className: "text-value fixed empty", textContent: say("在读 PDF…", "Reading the PDF…") });
    if (fixed || !info.editable) return make("span", { className: "text-value fixed" + (remark ? " remark" : ""), textContent: brief || "–" });
    const button = make("button", { type: "button", className: "text-value" + (remark ? " remark" : "") });
    const show = () => {
      button.textContent = brief || empty;
      button.classList.toggle("empty", !text);
      button.title = brief !== text ? text : "";
      button.setAttribute("aria-label", say(`${label}：${text || "空"}，点击修改`, `${label}: ${text || "empty"}, click to change`));
    };
    show();
    button.set = (next) => {
      text = brief = next || "";
      show();
    };
    return on(button, "click", () => {
      const field = make(long ? "textarea" : "input", { className: "field", value: text || "" });
      field.setAttribute("aria-label", label);
      const fit = () => {
        if (!long) return;
        field.style.height = "0";
        field.style.height = field.scrollHeight + 1 + "px";
      };
      let ended = false;
      const end = (keep) => {
        if (ended) return;
        ended = true;
        const next = field.value.trim();
        const isNew = keep && next !== (text || "");
        if (isNew) text = brief = next;
        show();
        field.replaceWith(button);
        if (isNew) run(() => save(next));
      };
      button.replaceWith(field);
      fit();
      field.focus();
      if (!long) field.select();
      on(field, "input", fit);
      on(field, "blur", () => end(true));
      on(field, "keydown", (e) => {
        if (e.isComposing) return;
        if (e.key === "Escape") end(false);
        else if (e.key === "Enter" && (!long || e.metaKey || e.ctrlKey)) end(true);
        else return;
        e.preventDefault();
        e.stopPropagation();
        button.focus();
      });
    });
  }

  // The control for one property of the papers on this page. `show` brings it
  // up to date without building it again.
  function control(prop) {
    const box = make("div", { className: "what" });
    const now = () => info.values[prop.id];
    const mixed = say("不一致", "Mixed");
    if (prop.type === "select") {
      const chip = make("button", { type: "button", className: "term value", disabled: !info.editable });
      chip.setAttribute("aria-haspopup", "menu");
      on(chip, "click", () => chooseOption(chip, prop));
      const show = () => {
        const { same, value } = now();
        const option = same && propNow(prop.id).options.find((o) => o.id === value);
        const caret = icon("down");
        caret.classList.add("caret");
        chip.replaceChildren(...(option ? [dot(option.color, option.id === NEW)] : []), make("span", { textContent: option ? option.name : same ? say("选一个", "Choose") : mixed }), ...(info.editable ? [caret] : []));
        paint(chip, option?.color || "gray");
      };
      show();
      box.append(chip);
      return { box, show };
    }
    if (prop.type === "rating") {
      const row = stars(now().value, (n) => commit(prop, { value: n || null }), prop.name);
      row.inert = !info.editable;
      const other = make("span", { className: "quiet beside", textContent: mixed, hidden: now().same });
      box.append(row, other);
      return {
        box,
        show() {
          row.show(now().value);
          other.hidden = now().same;
        },
      };
    }
    if (prop.type === "multi") {
      const list = make("div", { className: "terms" });
      const more = say(`添加${prop.name}`, `Add to ${prop.name}`);
      const add = make("button", { type: "button", className: "term add", title: more, hidden: !info.editable }, icon("plus"));
      add.setAttribute("aria-label", more);
      on(add, "click", () => chooseSeveral(add, prop));
      const chips = new Map();
      const show = (moves = true) => {
        const wanted = now().list;
        for (const [id, chip] of chips)
          if (!wanted.some((v) => v.id === id)) {
            chips.delete(id);
            chip.remove();
          }
        for (const { id, count } of wanted) {
          const option = propNow(prop.id).options.find((o) => o.id === id) || { id, name: id, color: "" };
          let chip = chips.get(id);
          if (!chip) {
            const drop = make("button", { type: "button", className: "away-term", title: say("去掉", "Remove"), hidden: !info.editable }, icon("close"));
            drop.setAttribute("aria-label", say(`去掉${option.name}`, `Remove ${option.name}`));
            on(drop, "click", () => run(() => commit(prop, { drop: id })));
            chip = make("span", { className: "term value" }, make("span", { textContent: option.name, title: option.name }), make("small"), drop);
            chips.set(id, chip);
            add.before(chip);
            if (moves) arrive(chip, "scale(0.8)");
          }
          paint(chip, option.color);
          const part = chip.querySelector("small");
          part.textContent = `${count}/${info.ids.length}`;
          part.hidden = count === info.ids.length;
        }
      };
      list.append(add);
      show(false);
      box.append(list);
      return { box, show };
    }
    const field = words({ text: now().value || "", long: true, remark: true, label: prop.name, empty: say("写点什么", "Write something") }, (text) => commit(prop, { value: text || null }));
    box.append(field);
    return { box, show: () => field.isConnected && field.set?.(now().value) };
  }

  // ---- the library ----
  const orderOf = (options) => {
    // What is read comes first and what is not read yet last, so that the bar grows from its start.
    const rank = ({ id }) => ({ [READ]: 0, "In Progress": 1, [NEW]: 3 })[id] ?? 2;
    return [...options].sort((a, b) => rank(a) - rank(b));
  };
  // Asked once: what to do with the papers that were there before this plugin.
  function askAbout({ unread, opened }) {
    const read = info.props.find((p) => p.id === "status").options.find((o) => o.id === READ).name;
    const answer = (which, label, className) =>
      makePush(
        label,
        async (button) => {
          const { textContent } = button;
          for (const b of button.parentElement.children) b.disabled = true;
          if (which !== "none") button.textContent = say("正在标记…", "Marking…");
          try {
            const { count } = await call("library.answer", { which });
            await refresh();
            if (which === "none") pill(say("以后可以在设置里批量标记", "You can do it later in the settings"), say("打开设置", "Settings"), () => call("settings", { section: "library" }));
            else pill(say(`已把 ${count} 篇标为${read}`, `Marked ${count} papers as ${read}`), say("撤销", "Undo"), () => run(async () => (await call("library.unmark"), refresh())), true);
          } finally {
            button.textContent = textContent;
            for (const b of button.parentElement?.children || []) b.disabled = false;
          }
        },
        className,
      );
    const some = opened && opened < unread ? [answer("opened", say(`只标打开过的 ${opened} 篇`, `Only the ${opened} opened before`))] : [];
    return make(
      "div",
      { className: "hint" },
      make("strong", { textContent: say("这些文献，以前读过吗？", "Have you read these before?") }),
      make("p", { textContent: say(`“我的文库”里有 ${unread} 篇还是未读。读过的可以现在一次标好，不用一篇篇点。`, `${unread} papers in My Library are unread. Mark the ones you know in one go.`) }),
      make("div", { className: "acts" }, answer("new", say(`全部标为${read}`, `Mark all as ${read}`), "main"), ...some, answer("none", say("先不标", "Not now"))),
      make("small", { className: "quiet", textContent: say("标完可以撤销。已经标过的不会动。", "This can be undone. Papers with a status stay as they are.") }),
    );
  }

  async function choose(id, value) {
    const next = await call("library.filter", { id, value });
    if (view !== "overview" || !next) return;
    info = next;
    update();
  }

  function drawOverview() {
    const heading = make("h1");
    const crumbs = make("div", { id: "crumbs" });
    const status = info.props.find((p) => p.id === "status");
    const order = orderOf(status.options);
    const cat = drawCat(["read", "walk"]);
    on(cat, "click", () => {
      cat.classList.remove("jump", "happy");
      cat.getBoundingClientRect();
      cat.classList.add("jump", "happy");
      setTimeout(() => cat.classList.remove("jump", "happy"), 1300);
    });
    const parts = order.map((o) => paint(make("i", { title: o.name, className: o.id === NEW ? "blank" : "" }), o.color));
    const track = make("div", { className: "track" }, ...parts);
    const shelf = make("div", { id: "shelf", className: "new" }, cat, track);
    const tiles = order.map((o) => on(make("button", { type: "button" }, make("strong"), make("span", {}, dot(o.color, o.id === NEW), o.name)), "click", () => run(() => choose("status", o.id))));

    const facets = [];
    const sections = info.props
      .filter((p) => p.shown && p !== status && p.type !== "text" && (p.type === "rating" || p.options.length))
      .flatMap((prop) => {
        if (prop.type === "rating") {
          const about = make("span", { className: "quiet beside" });
          const row = stars(info.filters[prop.id] || 0, (n) => choose(prop.id, n), say(`按${prop.name}筛选`, `Filter by ${prop.name}`));
          facets.push(() => {
            const n = info.filters[prop.id] || 0;
            const count = info.counts[prop.id][n || 1] || 0;
            row.show(n);
            about.textContent = n ? say(`${n === 5 ? "5 星" : n + " 星及以上"}，${count} 篇`, `${n}${n === 5 ? "" : " or more"}: ${count}`) : say(`${count} 篇评过`, `${count} rated`);
          });
          return [head(prop.name), make("div", { className: "what" }, row, about)];
        }
        const FEW = 12;
        let isAll = false;
        const chips = prop.options.map((o) => on(make("button", { type: "button", className: "term" }, ...(o.color ? [dot(o.color)] : []), make("span", { textContent: o.name, title: o.name }), make("small")), "click", () => run(() => choose(prop.id, o.id))));
        const find = say(`找${prop.name}`, `Find in ${prop.name}`);
        const field = make("input", { className: "field", type: "text", placeholder: find, hidden: true });
        field.setAttribute("aria-label", find);
        const rest = on(make("button", { type: "button", className: "term more" }), "click", () => {
          isAll = true;
          resizeWith(body, sift);
        });
        const body = make("div", {}, field, make("div", { className: "terms" }, ...chips, rest));
        const isOn = (o) => !!info.filters[prop.id]?.includes(o.id);
        const sift = () => {
          const text = field.value.trim().toLowerCase();
          let left = 0;
          prop.options.forEach((o, i) => {
            const isIn = text ? o.name.toLowerCase().includes(text) : isAll || i < FEW || isOn(o);
            chips[i].hidden = !isIn;
            if (!isIn) left++;
          });
          rest.hidden = !left || !!text;
          rest.textContent = say(`还有 ${left} 个`, `${left} more`);
        };
        on(field, "input", sift);
        facets.push(() => {
          prop.options.forEach((o, i) => {
            const count = info.counts[prop.id][o.id] || 0;
            chips[i].lastChild.textContent = count;
            chips[i].setAttribute("aria-pressed", String(isOn(o)));
            chips[i].classList.toggle("none", !count && !isOn(o));
          });
          sift();
        });
        const search = makeTool("search", "", find, () => {
          const next = field.hidden;
          resizeWith(body, () => {
            field.hidden = !next;
            field.value = "";
            sift();
          });
          if (next) field.focus();
        });
        return [head(prop.name, ...(prop.options.length > FEW ? [search] : [])), body];
      });

    const facetBox = make("section", {}, ...sections);
    const folders = make("section");
    const reading = make("section");
    // All papers may lie further down. Then there is little to see up here.
    const hint = make("div", { className: "hint", hidden: true }, make("p"), makePush(say("算上下一级", "Include below"), () => call("library.deeper", { on: true })));
    const states = make("div", { className: "states" }, ...tiles);
    states.style.setProperty("--columns", tiles.length < 5 ? tiles.length : 3);
    const question = make("section", { id: "past" });
    sheet.replaceChildren(crumbs, heading, question, hint, shelf, states, facetBox, folders, reading);

    let at = null;
    let walking = 0;
    function walk(to, moves) {
      const from = at;
      at = to;
      cat.style.translate = to + "px";
      if (from === null || !moves || Math.abs(to - from) < 2 || isCalm(cat)) return;
      cat.dataset.pose = "walk";
      cat.style.scale = to > from ? "-1 1" : "";
      animate(cat, [{ translate: from + "px" }, { translate: to + "px" }], { duration: 700, easing: "ease-in-out" });
      clearTimeout(walking);
      walking = setTimeout(() => {
        cat.dataset.pose = "read";
        cat.style.scale = "";
      }, 700);
    }

    let drawnQuestion = "null";
    let drawnFolders = "";
    let drawnReading = "";
    update = (moves = true) => {
      const { total, counts, filters, path, name, isAll, lastFolder } = info;
      heading.textContent = say(`${total} 篇文献`, total === 1 ? "1 paper" : `${total} papers`);
      drawCrumbs(crumbs, path, isAll ? "" : name);
      const nextQuestion = JSON.stringify(info.question);
      if (nextQuestion !== drawnQuestion) {
        const draw = () => question.replaceChildren(...(info.question ? [askAbout(info.question)] : []));
        moves ? resizeWith(question, draw) : draw();
      }
      drawnQuestion = nextQuestion;
      const further = info.folders.reduce((n, f) => n + f.total, 0);
      hint.hidden = !!total || !further || info.deeper;
      hint.firstChild.textContent = say("文献都在下一级的文件夹里，这一层没有。", "The papers are in the subcollections, there are none at this level.");
      shelf.hidden = states.hidden = facetBox.hidden = !total && !hint.hidden;
      const numbers = order.map((o) => counts.status[o.id] || 0);
      const sum = numbers.reduce((a, b) => a + b, 0);
      const chosen = filters.status || [];
      parts.forEach((part, i) => {
        part.style.setProperty("--n", numbers[i]);
        part.classList.toggle("nil", !numbers[i]);
        part.classList.toggle("on", chosen.includes(order[i].id));
      });
      shelf.classList.toggle("chosen", chosen.length > 0);
      tiles.forEach((tile, i) => {
        tile.firstChild.textContent = numbers[i];
        tile.setAttribute("aria-pressed", String(chosen.includes(order[i].id)));
      });
      facets.forEach((show) => show());
      const width = track.clientWidth || 300;
      const share = (numbers[order.findIndex((o) => o.id === READ)] || 0) / (sum || 1);
      walk(Math.round(Math.max(-3, Math.min(width - 48, share * width - 26))), moves);
      const nextFolders = JSON.stringify([info.folders, info.hasDeeper, info.deeper, !info.total]);
      if (nextFolders !== drawnFolders) drawFolders(folders);
      drawnFolders = nextFolders;
      const nextReading = JSON.stringify(info.reading);
      if (nextReading !== drawnReading) {
        const cards = shown(info.blocks, "place") ? info.reading.map((p) => placeCard(p, p.title, p.id)) : [];
        reading.replaceChildren(...(cards.length ? [head(say("接着读", "Continue reading")), ...cards] : []));
      }
      drawnReading = nextReading;
      drawScopes(isAll, lastFolder || (isAll ? "" : name));
      showFound();
    };
    update(false);
    // The bar is there at once. From now on it glides.
    track.getBoundingClientRect();
    setTimeout(() => shelf.classList.remove("new"), 60);
    if (!isCalm(cat)) animate(cat, [{ transform: "translateY(-20px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: TIME.slide, easing: LIVELY });
  }

  // The way down to a collection, each step leads back up.
  function drawCrumbs(box, path, name) {
    const key = JSON.stringify([path, name]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.hidden = !path.length && !name;
    const steps = path.length ? path : [{ name }];
    box.replaceChildren(
      ...steps.flatMap((step, i) => {
        const isLast = i === steps.length - 1;
        const el = isLast ? make("span", { className: "here", textContent: step.name, title: step.name }) : on(make("button", { type: "button", textContent: step.name, title: step.name }), "click", () => run(() => call("library.folder", { id: step.id })));
        return i ? [make("i", { textContent: "›" }), el] : [el];
      }),
    );
  }

  let allFolders = false;
  function drawFolders(box) {
    const { folders, hasDeeper, deeper, blocks } = info;
    if (!folders.length || !shown(blocks, "folders")) return box.replaceChildren();
    const FEW = 6;
    const both = makeTool(deeper ? "check" : "", say("算上下一级", "Include below"), say("列表和数字都包含子文件夹里的文献，和 Zotero 菜单里的是同一个开关", "The list and the numbers include what is in subcollections, as set in Zotero's menu"), () => call("library.deeper", { on: !deeper }), deeper ? "on" : "");
    both.setAttribute("aria-pressed", String(deeper));
    const rows = folders.map((f, i) => {
      const progress = make("i", {}, make("b"), make("b"));
      progress.children[0].style.width = f.total ? (100 * f.read) / f.total + "%" : 0;
      progress.children[1].style.width = f.total ? (100 * f.reading) / f.total + "%" : 0;
      const about = say(`${f.total} 篇，读完 ${f.read} 篇`, `${f.total} papers, ${f.read} read`) + (f.deeper ? say(`，里面还有 ${f.deeper} 个文件夹`, `, ${f.deeper} collections in it`) : "");
      const row = make("button", { type: "button", className: "folder", title: `${f.name}\n${about}`, hidden: !allFolders && i >= FEW && folders.length > FEW + 1 }, icon(f.deeper ? "folders" : "folder"), make("span", { textContent: f.name }), progress, make("small", { textContent: f.total ? `${f.read}/${f.total}` : "0" }));
      row.setAttribute("aria-label", `${f.name}, ${about}`);
      return on(row, "click", () => run(() => call("library.folder", { id: f.id })));
    });
    const left = rows.filter((r) => r.hidden).length;
    const rest = makeTool("", say(`还有 ${left} 个`, `${left} more`), "", () => {
      allFolders = true;
      resizeWith(list, () => {
        for (const row of rows) row.hidden = false;
        rest.remove();
      });
    });
    const list = make("div", { className: "folders" }, ...rows, ...(left ? [rest] : []));
    box.replaceChildren(head(info.isAll ? say("文件夹", "Collections") : say("子文件夹", "Subcollections"), ...(hasDeeper && (deeper || info.total) ? [both] : [])), list);
  }

  function drawScopes(isAll, folder) {
    const entries = [["all", say("全部文献", "All papers")], ...(folder ? [["folder", say("当前文件夹", "This collection")]] : [])];
    const key = entries.map(([v]) => v).join();
    if (scopes.dataset.key !== key) {
      scopes.dataset.key = key;
      scopes.replaceChildren(
        ...entries.map(([value, label]) => {
          const button = make("button", { type: "button", textContent: label });
          button.dataset.value = value;
          return on(button, "click", () => run(() => button.getAttribute("aria-pressed") !== "true" && call("library.folder", value === "all" ? {} : { last: true })));
        }),
      );
    }
    const old = scopes.querySelector('[aria-pressed="true"]');
    const next = scopes.querySelector(`[data-value="${isAll ? "all" : "folder"}"]`);
    for (const button of scopes.children) button.setAttribute("aria-pressed", String(button === next));
    glide(old, next);
  }

  // ---- one paper ----
  function placeCard({ page, pages }, title, id) {
    const about = page && pages ? say(`第 ${page} 页，共 ${pages} 页`, `p. ${page} of ${pages}`) : page ? say(`第 ${page} 页`, `p. ${page}`) : pages ? say(`共 ${pages} 页`, `${pages} pages`) : say("从头开始", "From the start");
    const progress = make("b");
    progress.style.width = page && pages ? Math.min(100, (100 * page) / pages) + "%" : 0;
    const card = make("button", { type: "button", className: "place" }, make("span", { className: "tile" }, icon("book")), make("span", { className: "text" }, make("strong", { textContent: title, title }), make("small", { textContent: about }), ...(page && pages ? [make("i", {}, progress)] : [])));
    return on(card, "click", () => run(() => call("file.open", { id })));
  }
  const sizeOf = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : n ? Math.max(1, Math.round(n / 1000)) + " KB" : "");

  function drawFact(fact) {
    const { id, name, paths } = fact;
    const box = make("div", { className: "what" });
    if (paths) {
      if (!paths.length) box.append(make("span", { className: "text-value fixed quiet", textContent: say("不在文件夹里", "In no collection") }));
      else
        box.append(
          make(
            "div",
            { className: "paths" },
            ...paths.map(({ id: folder, names }) => {
              const whole = names.join(" › ");
              const button = make("button", { type: "button", className: "text-value", title: whole }, ...(names.length > 1 ? [make("span", { className: "above", textContent: names.slice(0, -1).join(" › ") + " › " })] : []), names.at(-1));
              return on(button, "click", () => run(() => call("library.folder", { id: folder })));
            }),
          ),
        );
      return line(name, box);
    }
    const save = async (text) => {
      const next = await call("library.fact", { id: info.ids[0], field: id, text });
      if (!next) return;
      take(next);
      if (next.made) tellMade(next.made);
    };
    box.append(words({ ...fact, label: name }, save));
    if (fact.canFind && !fact.text && info.isEntry && info.editable)
      box.append(
        makePush(say("查一下", "Look up"), async (button) => {
          button.textContent = say("在查…", "Looking…");
          button.disabled = true;
          const mine = info.ids[0];
          const next = await call("library.affiliation", { id: mine }).catch((e) => ({ failed: e }));
          if (info?.ids?.[0] !== mine) return;
          if (next && !next.nothing && !next.failed) return take(next);
          button.textContent = say("查一下", "Look up");
          button.disabled = false;
          pill(say("没有查到，可以自己填。", "Nothing was found. You can fill it in."));
        }),
      );
    return line(name, box);
  }

  const tellMade = (n) => pill(say(n > 1 ? `已存成 ${n} 个条目` : "已存成条目", n > 1 ? `Saved ${n} entries` : "Saved as an entry"), say("撤销", "Undo"), undo);
  // A file gets the entry that Zotero has not made for it.
  const makeEntries = (label) =>
    makePush(
      label,
      async (button) => {
        button.disabled = true;
        button.textContent = say("在存…", "Saving…");
        const next = await call("library.entries", { ids: info.ids }).catch((e) => (report(e), null));
        if (!next) return refresh();
        take(next);
        tellMade(next.made);
      },
      "main",
    );

  // What the first page of a file says, once it is known.
  function withPage(next) {
    const page = next?.isFile && pages.get(next.ids[0]);
    return page ? { ...next, facts: page.facts.map((f) => (f.paths ? next.facts.find((o) => o.id === f.id) || f : f)), title: page.title || next.title, abstract: page.abstract, anonymous: page.anonymous, isRead: true } : next;
  }
  async function readPage() {
    const mine = info.ids[0];
    const page = await call("library.firstpage", { id: mine }).catch(() => ({ facts: info.facts.map((f) => ({ ...f, waiting: false })), title: "", abstract: "" }));
    pages.set(mine, page);
    if (pages.size > 80) pages.delete(pages.keys().next().value);
    if (view === "paper" && info.ids[0] === mine && !isEditing()) take(info);
    else if (view === "paper" && info.ids[0] === mine) refresh();
  }

  function drawPaper() {
    const { props, blocks, facts, place, ids, title, abstract, file, isEntry, canFindFile, canRecognize } = info;
    const controls = props.filter((p) => p.shown).map((prop) => ({ prop, ...control(prop) }));
    const parts = [make("h1", { textContent: title })];
    if (shown(blocks, "place") && file && !file.missing && !tell.inReader()) parts.push(placeCard(info, info.page ? say("接着读", "Continue reading") : say("打开论文", "Open the paper"), ids[0]));
    parts.push(lines(...controls.map(({ prop, box }) => line(prop.name, box))));
    if (facts.length) parts.push(lines(...facts.map(drawFact)));
    if (canRecognize) {
      const about = !info.isRead
        ? say("这个 PDF 在 Zotero 里还没有条目。", "Zotero has no entry for this PDF yet.")
        : info.anonymous
          ? say("这些是从 PDF 首页读的，还没有存进 Zotero。它是匿名投稿，联网多半查不到。", "This was read from the first page and is not saved in Zotero. It is anonymous, so a look-up will hardly find it.")
          : say("这些是从 PDF 首页读的，还没有存进 Zotero。核对一下再存。", "This was read from the first page and is not saved in Zotero. Check it before you save it.");
      parts.push(make("div", { className: "hint" }, make("p", { textContent: about }), ...(info.editable ? [make("div", { className: "acts" }, makeEntries(say("存成条目", "Save as entry")), makePush(say("联网检索", "Look up online"), () => call("file.recognize")))] : [])));
    }
    if (shown(blocks, "abstract") && abstract) {
      const text = make("p", { className: "words short", textContent: abstract });
      const body = make("div", {}, text);
      const more = makeTool("", say("展开", "More"), "", () => {
        resizeWith(body, () => text.classList.toggle("short"));
        dress(more, "", text.classList.contains("short") ? say("展开", "More") : say("收起", "Less"));
      });
      const translated = makeTool("translate", say("翻译", "Translate"), "", async () => {
        const old = body.querySelector(".zh");
        if (old) {
          resizeWith(body, () => old.remove());
          translated.classList.remove("on");
          return;
        }
        dress(translated, "translate", say("翻译中…", "Translating…"));
        translated.disabled = true;
        try {
          const answer = await call("library.translate", { id: ids[0] });
          if (!body.isConnected) return;
          const zh = make("p", { className: "words zh", textContent: answer });
          resizeWith(body, () => body.append(zh));
          arrive(zh);
          translated.classList.add("on");
        } catch (e) {
          pill(String(e.message || e));
        } finally {
          dress(translated, "translate", say("翻译", "Translate"));
          translated.disabled = false;
        }
      });
      parts.push(head(say("摘要", "Abstract"), more, translated), body);
      more.hidden = true;
      requestAnimationFrame(() => (more.hidden = text.scrollHeight <= text.clientHeight + 2));
    }
    if (shown(blocks, "file") && (file || canFindFile || isEntry)) parts.push(head(say("文件", "File")), drawFile(file, canFindFile));
    if (!tell.inReader()) {
      const all = makeTool("", say("在 Zotero 里看全部字段", "All fields in Zotero"), "", () => call("close"));
      all.classList.add("last");
      parts.push(all);
    }
    sheet.replaceChildren(...parts);
    update = () => controls.forEach(({ show }) => show());
    if (info.isFile && !info.isRead) run(readPage);
  }

  function drawFile(file, canFind) {
    if (!file) {
      const row = make("div", { className: "file" }, icon("file"), make("span", { className: "quiet", textContent: say("没有文件", "No file") }));
      if (canFind && info.editable)
        row.append(
          makePush(say("找全文", "Find full text"), async (button) => {
            button.textContent = say("在找…", "Looking…");
            button.disabled = true;
            const mine = info.ids[0];
            const next = await call("file.find", { id: mine });
            if (info?.ids?.[0] !== mine) return;
            if (!next.nothing) return take(next);
            button.textContent = say("找全文", "Find full text");
            button.disabled = false;
            pill(say("没有找到可以下载的全文。", "No full text was found."));
          }),
        );
      return row;
    }
    const more = makeTool("more", "", say("文件操作", "File actions"), () =>
      openMenu(
        more,
        [
          {
            note: file.linked ? say("链接的文件，改名会改到原文件。", "A linked file. Renaming it renames the original.") : undefined,
            items: [
              { value: "open", label: say("打开", "Open"), icon: "open" },
              { value: "reveal", label: say("在文件夹中显示", "Show in folder"), icon: "folder" },
              ...(info.editable && info.isEntry && !file.missing ? [{ value: "rename", label: say("按 Zotero 的规则改名", "Rename with Zotero's rule"), about: say("作者、年份、标题", "Author, year, title"), icon: "note" }] : []),
            ],
          },
        ],
        (value) =>
          run(async () => {
            if (value !== "rename") return call("file." + value, { id: value === "open" ? info.ids[0] : file.id });
            const next = await call("file.rename", { id: file.id });
            if (!next) return;
            if (next.same) return pill(say("文件名已经符合规则。", "The name already follows the rule."));
            take(next.info);
            pill(say(`已改名为 ${next.name}`, `Renamed to ${next.name}`), say("撤销", "Undo"), undo);
          }),
      ),
    );
    return make("div", { className: "file" + (file.missing ? " missing" : "") }, icon("file"), make("span", { textContent: file.name, title: file.name }), make("small", { textContent: file.missing ? say("文件不在了", "missing") : sizeOf(file.size) }), more);
  }

  // ---- several papers ----
  function drawSeveral() {
    const { props, ids, titles, files } = info;
    const controls = props.filter((p) => p.shown && p.type !== "text").map((prop) => ({ prop, ...control(prop) }));
    const list = make("ul", { className: "picked" }, ...titles.map((t) => make("li", { textContent: t, title: t })));
    if (ids.length > titles.length) list.append(make("li", { textContent: say(`还有 ${ids.length - titles.length} 篇`, `and ${ids.length - titles.length} more`) }));
    const parts = [make("h1", { textContent: say(`选中了 ${ids.length} 篇`, `${ids.length} papers chosen`) }), list];
    if (tell.canAsk()) {
      const many = Math.min(8, ids.length);
      parts.push(on(make("button", { type: "button", className: "place" }, make("span", { className: "tile" }, icon("chat")), make("span", { className: "text" }, make("strong", { textContent: say("一起提问", "Ask about them") }), make("small", { textContent: ids.length > 8 ? say("把前 8 篇放进一个对话", "The first 8 in one chat") : say(`把这 ${many} 篇放进一个对话`, `All ${many} in one chat`) }))), "click", () => run(tell.together)));
    }
    parts.push(lines(...controls.map(({ prop, box }) => line(prop.name, box))));
    if (files && info.editable)
      parts.push(make("div", { className: "hint" }, make("p", { textContent: say(`其中 ${files} 个 PDF 还没有条目。标题、作者这些可以从它们的首页读出来。`, `${files} of them ${files > 1 ? "are PDFs" : "is a PDF"} without an entry. Title, authors and the like can be read from the first page.`) }), make("div", { className: "acts" }, makeEntries(say(files > 1 ? `存成 ${files} 个条目` : "存成条目", files > 1 ? `Save ${files} entries` : "Save as entry")))));
    sheet.replaceChildren(...parts);
    update = () => controls.forEach(({ show }) => show());
  }

  // ---- the arrangement ----
  const ROW = 36;
  function drawArrange(made = "") {
    const group = (words, part, tool) => {
      const box = lines();
      box.append(...info[part].map((entry) => arrangeRow(entry, part, box)));
      return [head(words, ...(tool ? [tool] : [])), box];
    };
    const create = makeTool("plus", say("新建", "New"), "", () =>
      openMenu(create, [{ title: say("哪一种", "Which kind"), items: TYPES.map(([value, label, about]) => ({ value, label, about })) }], (type) =>
        run(async () => {
          info = await call("library.arrange", { action: "add", type });
          drawArrange(info.made);
        }),
      ),
    );
    sheet.replaceChildren(
      make("h1", { textContent: say("自定义面板", "Arrange the panel") }),
      make("p", { className: "quiet", textContent: say("拖动可以排序，点名字可以修改。", "Drag to sort, click a name to change it.") }),
      ...group(say("我的标记", "My properties"), "props", create),
      ...group(say("文献信息", "About the paper"), "fields"),
      ...group(say("其他内容", "Other parts"), "blocks"),
      makeTool("settings", say("Reader Kit 设置…", "Reader Kit settings…"), "", () => call("settings", { section: "library" }), "last"),
    );
    update = () => {};
    if (!made) return;
    const row = Array.from(sheet.querySelectorAll(".arrange")).find((r) => r.dataset.id === made);
    row.scrollIntoView({ block: "nearest" });
    arrive(row, "translateY(-8px)");
    editProp(row.querySelector(".label"), made, true);
  }

  function arrangeRow(entry, part, box) {
    const isProp = part === "props";
    const type = entry.zotero ? say("Zotero 标签", "Zotero tags") : TYPES.find(([t]) => t === entry.type)?.[1] || "";
    const grip = make("button", { type: "button", className: "grip", title: say("拖动排序，也可以用上下方向键", "Drag, or use the arrow keys") }, icon("grip"));
    grip.setAttribute("aria-label", say(`移动${entry.name}`, `Move ${entry.name}`));
    const label = make(isProp ? "button" : "span", { className: "label" }, make("span", { textContent: entry.name }), make("small", { textContent: type }));
    if (isProp) on(Object.assign(label, { type: "button" }), "click", () => editProp(label, entry.id));
    const toggle = make("button", { type: "button", className: "switch" });
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", say(`显示${entry.name}`, `Show ${entry.name}`));
    const row = make("div", { className: "line arrange" }, grip, label, toggle);
    row.dataset.id = entry.id;
    const show = () => {
      toggle.setAttribute("aria-checked", String(!!entry.shown));
      row.classList.toggle("off", !entry.shown);
    };
    show();
    on(toggle, "click", () => {
      entry.shown = !entry.shown;
      show();
      run(() => call("library.arrange", { action: "show", part, id: entry.id, shown: entry.shown }));
    });
    const save = () => run(() => call("library.arrange", { action: "order", [part]: Array.from(box.children, (r) => r.dataset.id) }));

    on(grip, "keydown", (e) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      const other = step && box.children[Array.from(box.children).indexOf(row) + step];
      if (!other) return;
      e.preventDefault();
      step > 0 ? other.after(row) : other.before(row);
      if (!isCalm(row)) for (const [el, way] of [[row, -step], [other, step]]) animate(el, [{ translate: `0 ${way * ROW}px` }, { translate: "0 0" }], { duration: TIME.arrive, easing: SPRING });
      grip.focus();
      save();
    });
    on(grip, "pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const rows = Array.from(box.children);
      const from = rows.indexOf(row);
      const top = sheet.scrollTop;
      const calm = isCalm(row);
      let to = from;
      row.classList.add("held");
      for (const el of rows) if (el !== row && !calm) el.style.transition = `translate ${TIME.arrive}ms var(--spring)`;
      const follow = (event) => {
        const y = Math.max(-from * ROW, Math.min((rows.length - 1 - from) * ROW, event.clientY - e.clientY + sheet.scrollTop - top));
        row.style.translate = `0 ${y}px`;
        to = from + Math.round(y / ROW);
        rows.forEach((el, i) => el !== row && (el.style.translate = i > from && i <= to ? `0 ${-ROW}px` : i < from && i >= to ? `0 ${ROW}px` : ""));
      };
      const drop = () => {
        grip.removeEventListener("pointermove", follow);
        const start = row.style.translate || "0 0";
        const end = `0 ${(to - from) * ROW}px`;
        row.style.translate = end;
        if (!calm) animate(row, [{ translate: start }, { translate: end }], { duration: TIME.arrive, easing: SPRING });
        setTimeout(
          () => {
            for (const el of rows) {
              el.style.transition = "none";
              el.style.translate = "";
            }
            row.classList.remove("held");
            if (to !== from) {
              to > from ? rows[to].after(row) : rows[to].before(row);
              save();
            }
            box.getBoundingClientRect();
            for (const el of rows) el.style.transition = "";
          },
          calm ? 0 : TIME.arrive,
        );
      };
      grip.addEventListener("pointermove", follow);
      grip.addEventListener("lostpointercapture", drop, { once: true });
    });
    return row;
  }

  // The name of a property and its choices. A name is written into the entries,
  // so it changes when it is finished, not with every letter.
  function editProp(anchor, id, isNew = false) {
    openFloat(anchor, (box) => {
      const label = anchor.querySelector("span");
      const prop = () => info.props.find((p) => p.id === id);
      const { zotero, type } = prop();
      const act = async (data) => {
        const next = await call("library.arrange", { id, ...data });
        info = next;
        return next.made;
      };
      const finish = (input, save) => {
        on(input, "change", () => run(save));
        on(input, "keydown", (e) => {
          if (e.key !== "Enter" || e.isComposing) return;
          input.blur();
          if (input.dataset.last) closeMenu(true);
        });
      };
      const input = make("input", { type: "text", value: prop().name, placeholder: say("例如：研究方向", "For example: Topic") });
      input.dataset.last = "yes";
      input.setAttribute("aria-label", say("名字", "Name"));
      finish(input, async () => {
        const made = await act({ action: "rename", name: input.value });
        const row = anchor.closest(".arrange");
        id = row.dataset.id = made;
        label.textContent = input.value = prop().name;
      });
      box.append(make("label", { textContent: say("名字", "Name") }), input);
      if (zotero) box.append(make("p", { className: "quiet", textContent: say("这就是 Zotero 的标签，在哪边改都一样。", "These are the tags of Zotero, wherever you change them.") }));
      const list = make("div");
      const drawOptions = (fresh = "") => {
        if (zotero || (type !== "select" && type !== "multi")) return list.replaceChildren();
        const rows = prop().options.map((option) => {
          let key = option.id;
          const tint = make("button", { type: "button", className: "tint", title: say("换颜色", "Another colour") }, dot(option.color));
          tint.setAttribute("aria-label", say(`换${option.name}的颜色`, `Another colour for ${option.name}`));
          on(tint, "click", () =>
            run(() => {
              option.color = TINTS[(TINTS.indexOf(option.color) + 1) % TINTS.length];
              paint(tint.firstChild, option.color);
              return act({ action: "option.color", option: key, color: option.color });
            }),
          );
          const name = make("input", { type: "text", value: option.name });
          name.setAttribute("aria-label", say("选项的名字", "Name of the choice"));
          finish(name, async () => {
            key = await act({ action: "option.rename", option: key, name: name.value });
            name.value = prop().options.find((o) => o.id === key)?.name || name.value;
          });
          const bin = makeTool("trash", "", say("删除这个选项", "Delete this choice"), async () => {
            const count = await call("library.uses", { id, option: key });
            // The papers that have it lose it, so a second click is asked for.
            if (count && !bin.dataset.sure) {
              bin.dataset.sure = "yes";
              dress(bin, "", say(`删掉 ${count} 篇里的？`, `Also in ${count}?`));
              bin.classList.add("danger");
              return;
            }
            await act({ action: "option.remove", option: key });
            resizeWith(box, () => drawOptions());
          });
          if (option.fixed) bin.style.visibility = "hidden";
          const row = make("div", { className: "option" }, tint, name, bin);
          if (key === fresh)
            setTimeout(() => {
              arrive(row, "translateY(-6px)");
              name.focus();
              name.select();
            });
          return row;
        });
        const add = makeTool("plus", say("添加选项", "Add a choice"), "", async () => {
          const made = await act({ action: "option.add" });
          resizeWith(box, () => drawOptions(made));
        });
        list.replaceChildren(make("span", { className: "cap", textContent: say("选项", "Choices") }), ...rows, add);
      };
      drawOptions();
      box.append(list);
      if (!["status", "rating", "tags", "remark"].includes(id)) {
        const remove = makePush(
          say("删除", "Delete"),
          async () => {
            const count = await call("library.uses", { id });
            if (count && !remove.dataset.sure) {
              remove.dataset.sure = "yes";
              remove.textContent = say(`连同 ${count} 篇里的内容删除`, `Delete it in ${count} papers`);
              return;
            }
            await act({ action: "remove" });
            closeMenu();
            drawArrange();
          },
          "danger",
        );
        box.append(make("div", { className: "foot" }, remove, make("span", { className: "space" }), makePush(say("好了", "Done"), () => closeMenu(true), "main")));
      }
      setTimeout(() => {
        input.focus({ preventScroll: true });
        if (isNew) input.select();
      });
    });
  }

  // ---- what is shown ----
  // What a click on this page does not change by itself.
  const stillOf = ({ ids, props, title, titles, facts, abstract, file, page, pages, blocks, editable, canFindFile, isEntry, isRead, files }) => JSON.stringify([ids, props?.map((p) => [p.id, p.type, p.shown, p.name]), title, titles, facts, abstract, file, page, pages, blocks, editable, canFindFile, isEntry, isRead, files]);

  // Something new about the papers on the page.
  function take(next) {
    next = withPage(next);
    info = next;
    const now = stillOf(next);
    if (now === still) return update();
    const top = sheet.scrollTop;
    still = now;
    (next.ids.length > 1 ? drawSeveral : drawPaper)();
    sheet.scrollTop = top;
  }

  const overviewKey = () => JSON.stringify([info.props.map((p) => [p.id, p.name, p.shown, p.options.map((o) => [o.id, o.name, o.color])]), info.blocks]);

  // Shows a page. From one paper to the next it is simply another one: that
  // happens too often for an animation. Only what is of another kind fades in.
  async function show(name) {
    coming++;
    try {
      await showNow(name);
    } finally {
      coming--;
      if (!coming && again) run(refresh);
    }
  }
  async function showNow(name) {
    const mine = ++turn;
    closeMenu();
    clearTimeout(waiting);
    const next = withPage(await (name === "overview" ? call("library.overview") : name === "arrange" ? call("library.setup") : call("library.describe")));
    if (mine !== turn || !next) return;
    const kind = name === "paper" && next.ids.length > 1 ? "several" : name;
    const isOther = kind !== view;
    clearTimeout(pillTimer);
    isFound = false;
    if (Date.now() < pillStays && kind !== "overview") pillTimer = setTimeout(hush, 6000);
    else if (kind !== "overview" && isShown(bar)) putAway();
    view = kind;
    info = next;
    if ("filtered" in next) badge(next.filtered);
    document.documentElement.dataset.library = kind;
    if (kind === "overview") {
      still = overviewKey();
      drawOverview();
    } else if (kind === "arrange") drawArrange();
    else {
      still = stillOf(next);
      (kind === "several" ? drawSeveral : drawPaper)();
    }
    arrange.classList.toggle("main", kind === "arrange");
    if (kind === "arrange") dress(arrange, "check", say("完成", "Done"));
    else dress(arrange, "sliders", "", { title: say("自定义面板", "Arrange the panel") });
    sheet.scrollTop = 0;
    if (isOther) arrive(sheet);
    call("cat", { on: kind === "overview" });
  }

  // The papers have changed, here or elsewhere.
  async function refresh() {
    // It must not take the place of a page that is about to come.
    again = coming > 0;
    if (again || !view || view === "arrange") return;
    clearTimeout(waiting);
    const later = () => void (waiting = setTimeout(() => run(refresh), 400));
    if (isEditing()) return later();
    const mine = ++turn;
    const next = await (view === "overview" ? call("library.overview") : call("library.describe"));
    if (mine !== turn || !next) return;
    if (isEditing()) return later();
    if (view !== "overview") {
      badge(next.filtered);
      return take(next);
    }
    info = next;
    const now = overviewKey();
    if (now === still) return update();
    still = now;
    drawOverview();
  }

  return {
    show,
    refresh,
    hide() {
      if (!view) return;
      turn++;
      view = "";
      delete document.documentElement.dataset.library;
      putAway();
      call("cat", { on: false });
    },
    // The library in another tab has a filter of its own.
    turnOver() {
      clearTimeout(pillTimer);
      isFound = false;
      pillStays = 0;
      if (isShown(bar)) putAway();
    },
    isArranging: () => view === "arrange",
    say: (words) => pill(words),
  };
}
