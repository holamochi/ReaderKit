// Helpers for the pages of Reader Kit.
const $ = (id) => document.getElementById(id);
const make = (name, props = {}, ...children) => {
  const el = Object.assign(document.createElement(name), props);
  el.append(...children);
  return el;
};

// What a key asks for: 1 for larger, -1 for smaller, 0 for the usual size, null
// for anything else. The same keys as for a paper in Zotero, on any keyboard.
function zoomStep({ key, code, metaKey, ctrlKey, altKey }, isMac) {
  if (altKey || !(isMac ? metaKey && !ctrlKey : ctrlKey && !metaKey)) return null;
  if (key === "=" || key === "+" || code === "NumpadAdd") return 1;
  if (key === "-" || code === "NumpadSubtract") return -1;
  return key === "0" || code === "Digit0" || code === "Numpad0" ? 0 : null;
}

// A button with a picture, a label and, for menus, an arrow.
function dress(button, name, label = "", { title = label, arrow = false } = {}) {
  button.replaceChildren(...(name ? [icon(name)] : []), ...(label ? [make("span", { textContent: label })] : []));
  if (arrow) {
    const caret = icon("down");
    caret.classList.add("caret");
    button.append(caret);
    button.setAttribute("aria-haspopup", "menu");
  }
  button.title = title;
  if (!label) button.setAttribute("aria-label", title);
}
