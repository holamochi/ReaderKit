// The settings window of Reader Kit: sections on the left, their settings on the
// right, and a search over all of them.
const SECTIONS = [
  ["general", "home", ["总览", "Overview"], generalSection],
  ["translation", "translate", ["翻译", "Translation"], translationSection],
  ["model", "brain", ["大模型", "Language model"], modelSection],
  ["library", "shelf", ["文献面板", "Library panel"], librarySection],
  ["chat", "chat", ["对话和笔记", "Chat and notes"], chatSection],
  ["reading", "book", ["阅读", "Reading"], readingSection],
  ["pet", "cat", ["小猫", "Cat"], petSection],
  ["plugins", "plugins", ["插件", "Plugins"], pluginsSection],
];
const content = document.querySelector("main");
const list = document.querySelector("nav");
const search = document.querySelector("#find input");

function showSection(id, part = "") {
  const old = Array.from(content.children).findIndex((section) => !section.hidden);
  const wasSearching = content.classList.contains("searching");
  search.value = "";
  content.classList.remove("searching");
  if (!SECTIONS.some(([name]) => name === id)) id = "general";
  for (const button of list.children) button.setAttribute("aria-current", String(button.dataset.section === id));
  for (const section of content.children) {
    section.hidden = section.dataset.section !== id;
    for (const el of section.querySelectorAll(".unmatched")) el.classList.remove("unmatched");
    for (const el of section.querySelectorAll("[data-unmatched]")) {
      el.hidden = false;
      delete el.dataset.unmatched;
    }
  }
  content.scrollTop = 0;
  if (part) document.getElementById(part)?.scrollIntoView();
  const now = SECTIONS.findIndex(([name]) => name === id);
  const name = say(...SECTIONS[now][2]);
  document.title = say(`${name} · Reader Kit 设置`, `${name} · Reader Kit Settings`);
  if (part || (old === now && !wasSearching)) return;
  // A section further down in the list comes from below, one further up from above.
  arrive(content.children[now], old < 0 || wasSearching ? "none" : `translateY(${now > old ? 12 : -12}px)`);
}

function setBadge(id, count) {
  const button = Array.from(list.children).find((b) => b.dataset.section === id);
  button?.querySelector(".badge")?.remove();
  if (count) button?.append(make("span", { className: "badge", textContent: String(count) }));
}

// Shows the lines that contain the words, whatever section they are in.
function find(words) {
  const wanted = words.trim().toLowerCase();
  const { section } = Array.from(list.children).find((b) => b.getAttribute("aria-current") === "true")?.dataset || {};
  if (!wanted) return showSection(section || "general");
  content.classList.add("searching");
  for (const part of content.children) {
    let any = false;
    const inTitle = part.firstChild.textContent.toLowerCase().includes(wanted);
    for (const line of part.querySelectorAll(".row, .plugin")) {
      const heading = line.closest(".card")?.previousElementSibling;
      const hit = inTitle || line.textContent.toLowerCase().includes(wanted) || (!!heading?.matches("h2") && heading.textContent.toLowerCase().includes(wanted));
      if (hit) any = true;
      if (line.hidden && !line.dataset.unmatched) continue; // has no use at the moment
      line.hidden = !hit;
      if (hit) delete line.dataset.unmatched;
      else line.dataset.unmatched = "1";
    }
    for (const box of part.querySelectorAll(".card, .hello, h2, .note, .stage, .sample")) {
      const used = box.matches(".card") ? !!box.querySelector(".row:not([hidden]), .plugin:not([hidden])") : inTitle;
      if (box.hidden && !box.dataset.unmatched) continue;
      box.hidden = !used;
      if (used) delete box.dataset.unmatched;
      else box.dataset.unmatched = "1";
    }
    part.hidden = !any;
  }
}

const writtenIn = () => say("zh-CN", "en");
function draw() {
  document.documentElement.lang = writtenIn();
  updates.clear();
  const cat = drawCat(["read"]);
  cat.addEventListener("click", () => cheer(cat));
  $("brand").replaceChildren(cat, make("div", {}, make("strong", { textContent: say("阅读工具箱", "Reader Kit") }), make("small", { textContent: Kit.version })));
  search.placeholder = say("搜索设置", "Search settings");
  list.replaceChildren();
  content.replaceChildren();
  for (const [id, sign, names, build] of SECTIONS) {
    const name = say(...names);
    const button = make("button", { type: "button" }, icon(sign), make("span", { textContent: name }));
    button.dataset.section = id;
    button.addEventListener("click", () => showSection(id));
    list.append(button);
    const section = make("section", {}, make("h1", { textContent: name }));
    section.dataset.section = id;
    content.append(section);
    try {
      section.append(...build());
    } catch (e) {
      // One section that fails leaves the others alone.
      Zotero.logError(e);
      section.append(note(String(e.message || e)));
    }
  }
}

// Another language: everything is written anew, at the same place.
function changeLanguage() {
  if (document.documentElement.lang === writtenIn()) return;
  const { section } = list.querySelector('[aria-current="true"]').dataset;
  const [top, hadFocus] = [content.scrollTop, !!document.activeElement?.closest(".segments")];
  draw();
  showSection(section);
  content.scrollTop = top;
  if (hadFocus) document.querySelector('#language + .card [aria-pressed="true"]')?.focus({ preventScroll: true });
}

$("find").prepend(icon("search"));
search.addEventListener("input", () => find(search.value));
draw();
{
  const { section, part } = window.arguments?.[0]?.wrappedJSObject || window.arguments?.[0] || {};
  showSection(section, part);
}

const watching = Kit.settings.map((name) => Zotero.Prefs.registerObserver(BRANCH + name, name === "uiLanguage" ? changeLanguage : refresh, true));
Kit.updates.watch(refresh);
window.addEventListener("unload", () => {
  watching.forEach((id) => Zotero.Prefs.unregisterObserver(id));
  Kit.updates.unwatch(refresh);
});
// Someone may have signed in to a program meanwhile.
window.addEventListener("focus", () => {
  Kit.toolsForgotten();
  refresh();
});
window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "w") window.close();
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") search.focus();
  else return;
  e.preventDefault();
});
window.showSection = showSection;
window.ready = true;
