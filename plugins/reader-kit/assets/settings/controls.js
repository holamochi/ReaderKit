// The controls of the settings window. Every one shows a setting and changes it
// at once. Lists are menus of our own, see ../panel/menu.js.
const Kit = Zotero.ReaderKit;
const BRANCH = "extensions.zotero.readerKit.";
const { say, uiLocale } = Kit;
const pref = {
  get: (name) => Zotero.Prefs.get(BRANCH + name, true),
  set: (name, value) => Zotero.Prefs.set(BRANCH + name, value, true),
};

let toastTimer = 0;
function toast(words, state = "") {
  clearTimeout(toastTimer);
  $("toast").textContent = words;
  $("toast").dataset.state = state;
  reveal($("toast"), true, "translateY(14px) scale(0.96)");
  toastTimer = setTimeout(() => reveal($("toast"), false, "translateY(14px) scale(0.96)"), state === "bad" ? 6000 : 2200);
}
const run = (action) =>
  Promise.resolve()
    .then(action)
    .catch((e) => {
      Zotero.logError(e);
      toast(String(e.message || e), "bad");
    });

// Functions that show the present state again after a change from anywhere.
const updates = new Set();
const refresh = () => updates.forEach((update) => update());

// Replaces what is in a box only if it has changed. A button that is replaced
// while the mouse is down on it, as the window comes to the front, gets no click.
function redraw(box, state, build) {
  const key = JSON.stringify(state);
  const isFirst = box.dataset.shown === undefined;
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  resizeWith(box, () => box.replaceChildren(...build()));
  if (!isFirst) for (const el of box.children) arrive(el);
}

const card = (...rows) => make("div", { className: "card" }, ...rows.filter(Boolean));
const title = (text, id) => make("h2", { textContent: text, ...(id && { id }) });
const note = (text) => make("p", { className: "note", textContent: text });

function push(label, action, className = "") {
  const button = make("button", { type: "button", className: "push " + className, textContent: label });
  button.addEventListener("click", () => run(() => action(button)));
  return button;
}

// A line with a label, an explanation and a control. `needs` names switches
// that have to be on for it to have an effect.
function row(label, about, control, { needs = [], sub = false, tall = false, wide = false } = {}) {
  const line = make("div", { className: "row" + (sub ? " sub" : "") + (tall ? " tall" : "") }, make("div", { className: "text" }, make("div", { textContent: label }), ...(about ? [make("small", { textContent: about })] : [])));
  if (control) line.append(tall ? control : make("div", { className: "control" + (wide ? " wide" : "") }, control));
  const update = () => {
    const on = ["enabled", ...needs].every((name) => pref.get(name));
    line.classList.toggle("off", !on);
    for (const el of line.querySelectorAll("button, input, textarea")) el.disabled = !on;
  };
  if (!needs.includes("always")) {
    updates.add(update);
    update();
  }
  return line;
}

function toggle(name, label, about, options = {}) {
  const button = make("button", { type: "button", className: "switch" });
  button.setAttribute("role", "switch");
  button.setAttribute("aria-label", label);
  const update = () => button.setAttribute("aria-checked", String(!!pref.get(name)));
  button.addEventListener("click", () => pref.set(name, !pref.get(name)));
  updates.add(update);
  update();
  return row(label, about, button, options);
}

// entries() gives [[value, label, about]], read() the present value.
function picker(entries, read, choose) {
  const button = make("button", { type: "button", className: "tool pick" });
  const update = () => {
    const value = read();
    const found = entries().find(([v]) => String(v) === String(value));
    dress(button, "", found?.[1] || String(value || "") || say("请选择…", "Choose…"), { arrow: true });
    button.dataset.value = value;
  };
  button.addEventListener("click", () =>
    openMenu(button, [{ items: entries().map(([value, label, about]) => ({ value: String(value), label, about, on: String(value) === String(read()) })) }], (value) =>
      run(async () => {
        await choose(value);
        refresh();
      }),
    ),
  );
  updates.add(update);
  update();
  return button;
}

function segments(entries, read, choose) {
  const box = make("div", { className: "choices segments" });
  for (const [value, label] of entries) {
    const button = make("button", { type: "button", textContent: label });
    button.dataset.value = value;
    button.addEventListener("click", () =>
      run(async () => {
        await choose(value);
        refresh();
      }),
    );
    box.append(button);
  }
  const update = () => {
    const [old, chosen] = [box.querySelector('[aria-pressed="true"]'), Array.from(box.children).find((b) => b.dataset.value === String(read()))];
    for (const button of box.children) button.setAttribute("aria-pressed", String(button === chosen));
    glide(old, chosen);
  };
  updates.add(update);
  update();
  return box;
}

// change(value, isDone) runs while the slider moves and once more at the end.
function range(label, [min, max, step], read, change, write) {
  const slider = make("input", { type: "range", min, max, step });
  slider.setAttribute("aria-label", label);
  const amount = make("output");
  const update = () => {
    slider.value = read();
    amount.textContent = write(read());
  };
  for (const type of ["input", "change"]) slider.addEventListener(type, () => (change(Number(slider.value), type === "change"), update()));
  updates.add(update);
  update();
  return make("div", { className: "control" }, slider, amount);
}

// A question before something is lost.
const sure = (heading, words) => Services.prompt.confirm(window, heading, words);
