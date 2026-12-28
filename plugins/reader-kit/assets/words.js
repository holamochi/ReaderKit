"use strict";
// Every text of Reader Kit is written in Chinese and in English, side by side.
// Which of the two is shown follows Zotero, unless the settings say otherwise.
// The other scripts find say() and uiLocale() among their globals, see
// load() in bootstrap.js.
const WRITTEN = { zh: "zh-CN", en: "en-US" };

// readChoice() gives "zh", "en", or nothing for the language of Zotero. It is
// asked every time, so that a change shows with the next text.
function createWords(readChoice) {
  // Also for dates and for the names of languages.
  const uiLocale = () => {
    const choice = readChoice();
    return Object.hasOwn(WRITTEN, choice) && !Zotero.locale.startsWith(choice) ? WRITTEN[choice] : Zotero.locale;
  };
  const say = (zh, en) => (uiLocale().startsWith("zh") ? zh : en);
  return { say, uiLocale };
}
