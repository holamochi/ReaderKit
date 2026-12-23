// Menus of our own: Zotero does not open the list of a <select> in this page.
let menu = null; // { element, anchor }

function closeMenu(refocus = false) {
  if (!menu) return;
  const { element, anchor } = menu;
  menu = null;
  leave(element, "scale(0.97)");
  anchor.classList.remove("open");
  anchor.setAttribute("aria-expanded", "false");
  if (refocus) anchor.focus();
}

// sections: [{ title, side, note, items: [{ value, label, about, on, remove }] }]
// `note` may be an element. `pick(value)` runs after a choice, `remove(value)`
// after a click on the bin of an entry.
function openMenu(anchor, sections, pick, remove) {
  const again = menu?.anchor === anchor;
  closeMenu();
  if (again) return;
  const element = document.createElement("div");
  element.className = "floating menu";
  element.setAttribute("role", "menu");
  const add = (parent, name, text) => {
    const el = document.createElement(name);
    if (text) el.append(text);
    parent.append(el);
    return el;
  };
  for (const { title, side, note, items = [] } of sections) {
    if (title) {
      const head = add(element, "h2", title);
      if (side) add(head, "span", side);
    }
    if (note) add(element, "p", note);
    for (const { value, label, about, on, icon: name } of items) {
      const row = add(element, "div");
      row.className = "row";
      const button = add(row, "button");
      button.type = "button";
      button.dataset.value = value;
      button.setAttribute("role", on === undefined ? "menuitem" : "menuitemradio");
      if (on !== undefined) button.setAttribute("aria-checked", String(on));
      if (on !== undefined || name) button.append(icon(on !== undefined ? "check" : name));
      const words = add(button, "div");
      add(words, "span", label);
      if (about) add(words, "small", about);
      button.title = about || "";
      button.addEventListener("click", () => {
        closeMenu(true);
        pick(value);
      });
      if (!remove) continue;
      const bin = add(row, "button");
      bin.type = "button";
      bin.className = "remove";
      bin.append(icon("trash"));
      bin.addEventListener("click", () => {
        closeMenu();
        remove(value);
      });
    }
  }
  document.body.append(element);
  menu = { element, anchor };
  anchor.classList.add("open");
  anchor.setAttribute("aria-expanded", "true");
  const at = anchor.getBoundingClientRect();
  const above = at.top > innerHeight - at.bottom;
  element.style.maxHeight = Math.min(420, (above ? at.top : innerHeight - at.bottom) - 14) + "px";
  element.style.left = Math.max(8, Math.min(at.left, innerWidth - element.offsetWidth - 8)) + "px";
  element.style[above ? "bottom" : "top"] = (above ? innerHeight - at.top : at.bottom) + 6 + "px";
  // It grows out of its button.
  element.style.transformOrigin = `${at.left + at.width / 2 - element.offsetLeft}px ${above ? "100%" : "0"}`;
  element.style.animation = "none";
  arrive(element, "scale(0.92)", 260);
  (element.querySelector('[aria-checked="true"]') || element.querySelector("button"))?.focus({ preventScroll: false });
}

document.addEventListener("pointerdown", (e) => menu && !menu.element.contains(e.target) && !menu.anchor.contains(e.target) && closeMenu(), true);
window.addEventListener("resize", () => closeMenu());
window.addEventListener("blur", () => closeMenu());
document.addEventListener(
  "keydown",
  (e) => {
    if (!menu) return;
    if (e.key === "Escape") closeMenu(true);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const buttons = Array.from(menu.element.querySelectorAll("button[role]"));
      const i = buttons.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
      buttons.at(i % buttons.length)?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
