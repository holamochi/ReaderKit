"use strict";
// Translates what is selected in a paper, a book or a web page, inside the
// popup that Zotero opens for a selection. That happens at once, or after a
// click if the user has asked for that in the settings.

// Whoever selects a whole chapter hardly wants to read it in the popup, so more
// characters than this wait for a click.
const AT_ONCE = 3000;

const FONTS = { serif: 'Georgia,"Songti SC","SimSun",serif' };

// Drawn like the icons of Zotero's toolbar, on a grid of 20 units.
const SIGNS = {
  settings: "M8.3 4.3L8.7 2.4L11.3 2.4L11.7 4.3L12.8 4.8L14.4 3.7L16.3 5.6L15.2 7.2L15.7 8.3L17.6 8.7L17.6 11.3L15.7 11.7L15.2 12.8L16.3 14.4L14.4 16.3L12.8 15.2L11.7 15.7L11.3 17.6L8.7 17.6L8.3 15.7L7.2 15.2L5.6 16.3L3.7 14.4L4.8 12.8L4.3 11.7L2.4 11.3L2.4 8.7L4.3 8.3L4.8 7.2L3.7 5.6L5.6 3.7L7.2 4.8zM12.4 10a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 1 1 4.8 0z",
  copy: "M7.5 7.5h9v9h-9zM12.5 7.5v-4h-9v9h4",
  again: "M16 10a6 6 0 1 1-1.9-4.4L16.2 7.5M16.2 3.7v3.8h-3.8",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  down: "M6 8l4 4 4-4",
};

// The popup of Zotero has room for its buttons only, so it gets wider.
const selectionCss = (look, font) => `.selection-popup:has(.reader-kit-words[data-state]){max-width:${look("selectionWidth")}px}
.selection-popup:has(.reader-kit-words.passage[data-state]){box-sizing:border-box;width:${look("selectionWidth")}px}
.reader-kit-words{padding:2px 0}
.reader-kit-words button{padding:4px 8px;border:.5px solid var(--fill-quarternary,#0003);border-radius:6px;background:none;color:inherit;font:inherit;text-align:center;white-space:nowrap;transition:background-color .14s}
.reader-kit-words button:hover{background:var(--fill-quinary,#0001)}
.reader-kit-words button:active{background:var(--fill-quarternary,#0002);transition-duration:0s}
.reader-kit-words>button{width:100%}
.reader-kit-words .words{max-height:min(${look("selectionHeight")}px,50vh);overflow-y:auto;font-family:${FONTS[font] || "inherit"};font-size:${look("selectionSize")}px;line-height:${look("selectionLeading") / 100};letter-spacing:${look("selectionTracking") / 100}em;white-space:pre-line;overflow-wrap:anywhere}
.reader-kit-words .more{margin-top:2px;font-size:.92em;color:var(--fill-secondary)}
.reader-kit-words[data-state=waiting] .words{opacity:.55}
.reader-kit-words[data-state=failed] .words,.reader-kit-words[data-state=asking] .words{font-size:12px;letter-spacing:0}
.reader-kit-words .tools{display:flex;gap:4px;justify-content:flex-end;margin-top:4px}
.reader-kit-words .tools button.sign{display:flex;flex:none;align-items:center;justify-content:center;width:26px;height:24px;padding:0;border:0;opacity:.75}
.reader-kit-words .sign svg{width:17px;height:17px}
.reader-kit-words .tools button.sign:hover{opacity:1}
.reader-kit-words .tools button.by{display:flex;flex:0 1 auto;gap:9px;align-items:center;min-width:0;height:24px;margin-inline-start:auto;padding:0 5px;border:0;font-size:11px;color:var(--fill-secondary)}
.reader-kit-words .tools button.other{margin-inline-start:auto}
.reader-kit-words .by span{display:flex;gap:4px;align-items:center;min-width:0}
.reader-kit-words .by span+span{flex-shrink:9999}
.reader-kit-words .by b{overflow:hidden;font-weight:inherit;text-overflow:ellipsis}
.reader-kit-words .by svg{flex:none;width:13px;height:13px}
.reader-kit-words .by>svg{margin-inline-start:-5px}
.reader-kit-pop.engines{background:var(--color-toolbar,Canvas)}
.reader-kit-pop.engines button{display:flex;gap:8px;align-items:center}
.reader-kit-pop.engines button:hover,.reader-kit-pop.engines button:focus-visible{background:color-mix(in srgb,currentColor 11%,transparent);color:inherit}
.reader-kit-pop.engines svg{flex:none;width:15px;height:15px}
.reader-kit-pop.engines .on svg:last-child{margin-inline-start:auto}`;

// A word or a short term is looked up, anything longer is translated.
function isTerm(words) {
  if (/[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(words)) return words.length <= 6;
  return words.length <= 60 && /^[\p{L}\d][\p{L}\p{M}\d'’-]*(?: [\p{L}\d][\p{L}\p{M}\d'’-]*){0,2}$/u.test(words);
}

// Translate for Zotero puts its translation into the same popup.
const isTaken = (doc) => Array.from(doc.querySelectorAll(".selection-popup .zoteropdftranslate-readerpopup")).some((el) => el.getClientRects().length > 0);

function createSelection({ translate, translators, drawEngine, popup, papers, services, store, config, tidy, needsTranslation, plainText, copy, openSettings, isOn, problem }) {
  const jobs = new Map(); // document of a reader -> the request for its popup
  const readers = new Map(); // the same document -> its reader, once it has our style

  const run = async (action) => {
    try {
      await action();
    } catch (e) {
      problem(e);
    }
  };

  function dress(doc) {
    let style = doc.querySelector("style.reader-kit-words-style");
    if (!style) {
      style = doc.createElement("style");
      style.className = "reader-kit-words-style";
      doc.head.append(style);
    }
    style.textContent = selectionCss(config.readLook, config.get("selectionFont"));
  }

  // Zotero places its popup by its size whenever it draws it. Without this a
  // long translation covers the selection or leaves the window.
  const place = (reader) => reader._internalReader?._updateState?.(Cu.cloneInto({}, reader._iframeWindow));

  // Where a paper under review would be sent to without the consent of the
  // user, null if there is nothing to ask. The same consent as for paragraphs.
  async function consentFor(reader, item, words, way) {
    const service = await config.readTranslator(way);
    if (!service || !item.isPDFAttachment()) return null;
    const { host, isLocal } = services.destination(service);
    const key = item.libraryID + "/" + item.key;
    const state = isLocal ? null : await store.readPaper(key);
    if (isLocal || state.allowed) return null;
    const { isReviewCopy } = await papers.load(item, reader._internalReader?._primarySDTView);
    const hosts = isTerm(words) && translators.usesDictionary(service.id, config.readLanguage(), words) ? [host, translators.DICTIONARY] : [host];
    return isReviewCopy ? { host: hosts.join(say(" 和 ", " and ")), allow: () => store.savePaper(key, { ...state, allowed: true }) } : null;
  }

  async function contextOf(item) {
    const parent = item.parentItem;
    // The terms of this paper come before those for all papers.
    const terms = [...new Map([...(await store.readTerms("")), ...(await store.readTerms(item.libraryID + "/" + item.key))])];
    return { title: parent?.getField("title") || "", abstract: (parent?.getField("abstractNote") || "").slice(0, 900), terms };
  }

  function onSelection({ reader, doc, params, append }) {
    if (!isOn("selection")) return;
    const { annotation } = params;
    const words = tidy(annotation?.text || "");
    if (!needsTranslation({ reference: false }, words, config.readLanguage())) return;
    for (const known of [jobs, readers]) for (const old of [...known.keys()]) if (Cu.isDeadWrapper(old)) known.delete(old);
    dress(doc);
    readers.set(doc, reader);
    jobs.get(doc)?.cancel?.();
    jobs.delete(doc);

    const make = (name, props = {}, ...children) => {
      const el = Object.assign(doc.createElement(name), props);
      el.append(...children);
      return el;
    };
    const box = make("div", { className: "reader-kit-words" + (isTerm(words) ? "" : " passage") });
    const isOpen = () => !Cu.isDeadWrapper(box) && box.isConnected;

    const sign = (name) => popup.lineIcon(doc, SIGNS[name]);
    const button = (label, title, action, className = "") => {
      const el = make("button", { title, className }, label);
      el.addEventListener("click", () => run(() => action(el)));
      return el;
    };

    let height = 0;
    function show(state, text, tools = []) {
      const [first, ...more] = text.split("\n");
      const body = make("div", { className: "words", dir: "auto" }, first);
      if (more.length) body.append(make("div", { className: "more", dir: "auto" }, more.join("\n")));
      box.dataset.state = state;
      box.replaceChildren(body, ...(tools.length ? [make("div", { className: "tools" }, ...tools)] : []));
      if (box.offsetHeight === height) return;
      height = box.offsetHeight;
      place(reader);
    }

    // Another service, which translates at once and from now on. `used` is the
    // one that has made what the popup shows.
    function chooseEngine(el, used) {
      popup.addPopupStyle(doc);
      popup.openPopup(el, el, (panel, close) => {
        panel.classList.add("engines");
        for (const { id, name } of config.listWays(used)) {
          const isUsed = id === used;
          const pick = async () => {
            close(null);
            if (isUsed && box.dataset.state === "done") return;
            // A language model has to be set up first.
            if (!(await config.readTranslator(id))) return openSettings("model");
            config.set("selectionWith", id);
            if (isOpen()) await start();
          };
          popup.addChoice(panel, "", isUsed ? "on" : "", () => run(pick)).append(drawEngine(doc, id), name, ...(isUsed ? [sign("check")] : []));
        }
      });
    }

    // Who has made the translation, in the lower right corner.
    function signature(service, way, text = "") {
      const parts = [[service.id, service.name]];
      // The lines below a word are from the dictionary.
      if (text.includes("\n") && translators.usesDictionary(service.id, config.readLanguage(), words)) parts.push(["dictionary", say("有道词典", "Youdao")]);
      const full = [service.name, service.model].filter(Boolean).join(" · ");
      const el = button("", say(`${full}，点这里换一种翻译方式`, `${full}. Click to use another service.`), () => chooseEngine(el, way), "by");
      el.append(...parts.map(([id, name]) => make("span", {}, drawEngine(doc, id), make("b", {}, name))), sign("down"));
      return el;
    }

    async function start({ fresh = false, agreed = false } = {}) {
      jobs.get(doc)?.cancel?.();
      const job = {};
      jobs.set(doc, job);
      const isLive = () => isOpen() && jobs.get(doc) === job;
      const way = config.listWays(config.get("selectionWith") || undefined).find((w) => w.on);
      let service = way;
      const again = button(sign("again"), say("重新翻译", "Translate again"), () => start({ fresh: true, agreed }), "sign");
      show("waiting", "…");
      try {
        const item = await Zotero.Items.getAsync(reader.itemID);
        const consent = agreed ? null : await consentFor(reader, item, words, way.id);
        if (!isLive()) return;
        if (consent) {
          const go = button(say("继续翻译", "Translate"), "", async () => {
            await consent.allow();
            await start({ fresh, agreed: true });
          });
          return show("asking", say(`这篇像是审稿论文，通常有保密要求。选中的文字会发送到 ${consent.host}。`, `This looks like a paper under review, which is usually confidential. What you selected will be sent to ${consent.host}.`), [go]);
        }
        const { title, abstract, terms } = await contextOf(item);
        const text = plainText(
          await translate(words, {
            title,
            abstract,
            terms: terms.filter(([term]) => words.toLowerCase().includes(term.toLowerCase())),
            word: isTerm(words),
            way: way.id,
            own: true, // or a new service would seem to change nothing
            fresh,
            by: (used) => (service = used),
            job,
            // Nobody waits for the rest once the popup is gone.
            progress: (part) => (isLive() ? show("waiting", plainText(part)) : job.cancel?.()),
          }),
        );
        if (!isLive()) return;
        const translation = isTerm(words) ? text.split("\n")[0] : text;
        // Zotero makes the highlight out of this object when a colour is chosen.
        if (config.get("selectionComment")) annotation.comment = translation;
        const copied = (el) => {
          copy(translation);
          el.replaceChildren(sign("check"));
          Zotero.Promise.delay(1200).then(() => isOpen() && el.replaceChildren(sign("copy")));
        };
        const settings = button(sign("settings"), say("划词翻译设置", "Settings for selected text"), () => openSettings("translation", "selected"), "sign");
        show("done", text, [settings, button(sign("copy"), say("复制译文", "Copy translation"), copied, "sign"), again, signature(service, way.id, text)]);
      } catch (e) {
        if (!isLive() || e.kind === "cancelled") return;
        if (!e.kind) problem(e);
        const settings = !e.direct && /^(setup|key|credit|model|address|insecure|signin|missing)$/.test(e.kind) ? [button(say("打开设置", "Open Settings"), "", () => openSettings("model"))] : [];
        // Whoever has just failed can be replaced right here.
        const other = e.direct ? button(say("换一种翻译方式", "Use another service"), "", (el) => chooseEngine(el, way.id), "other") : signature(service, way.id);
        show("failed", String(e.message || e), [...settings, again, other]);
      }
    }

    const isAutomatic = config.get("selectionStart") !== "click" && words.length <= AT_ONCE;
    if (isAutomatic) {
      // A passage has the width of its translation from the start and does not jump.
      box.dataset.state = "waiting";
      box.append(make("div", { className: "words" }, "…"));
    } else box.append(button(say("翻译", "Translate"), "", () => start()));
    append(box);
    run(async () => {
      // Another plugin may add its part after this one. And a selection that is
      // made with the keyboard changes with every key.
      for (const time of isAutomatic ? [0, 250] : [0]) {
        await Zotero.Promise.delay(time);
        if (!isOpen()) return;
        if (isTaken(doc)) return (box.closest(".section") || box).remove();
      }
      if (isAutomatic) await start();
    });
  }

  return {
    onSelection,
    // Another size or spacing shows at once in an open popup.
    restyle() {
      for (const [doc, reader] of readers) {
        if (Cu.isDeadWrapper(doc)) continue;
        dress(doc);
        place(reader);
      }
    },
    shutdown() {
      for (const job of jobs.values()) job.cancel?.();
      jobs.clear();
      readers.clear();
    },
  };
}
