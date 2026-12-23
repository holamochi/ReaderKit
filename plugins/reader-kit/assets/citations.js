"use strict";
// Shows what a citation or a mention of a figure points to, beside the pointer.
// Zotero has this in the PDF view but not in Reading Mode. bootstrap.js adds
// panel/motion.js as `motion`.
const cardClass = "reader-kit-card";
const cardCss = `.${cardClass}{position:absolute;z-index:6;box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-height:320px;overflow:auto;padding:11px 15px;border-radius:14px;background:var(--background-color,Canvas);color:inherit;box-shadow:0 0 0 .5px color-mix(in srgb,currentColor 32%,transparent),0 2px 6px rgba(0,0,0,.1),0 14px 38px rgba(0,0,0,.24);font-size:14px;line-height:1.5;text-align:start}
.${cardClass} p{margin:0 0 .6em}
.${cardClass} p:last-child{margin:0}
.${cardClass} img{display:block;max-width:100%;max-height:220px;margin:0 auto 8px;border-radius:5px;background:#fff}`;

const DELAY = 220; // ms before a card opens, so that it does not follow every movement

// Words that tell one reference from another: names and years.
function clues(before, words) {
  const text = before.slice(-60) + " " + words;
  return [...new Set(text.match(/\p{Lu}[\p{L}'’-]{2,}|\b(?:19|20)\d\d[a-z]?\b/gu) || [])];
}

// From several references in one block, the one that is meant. All of them if
// nothing speaks for one.
function chooseEntry(entries, hints) {
  if (entries.length < 2) return entries;
  const score = (entry) => hints.filter((h) => entry.includes(h)).length;
  const best = Math.max(...entries.map(score));
  const found = entries.filter((e) => score(e) === best);
  return best > 0 && found.length <= 2 ? found : entries.slice(0, 3);
}

function applyCitations(view) {
  const doc = view._iframeDocument;
  const root = doc.querySelector("#sdt-content");
  const win = doc.defaultView;
  const style = doc.createElement("style");
  style.textContent = cardCss;
  doc.head.append(style);
  let card = null;
  let link = null; // the citation below the pointer
  let turn = 0;

  const close = () => {
    turn++;
    link = null;
    if (card) motion.leave(card);
    card = null;
  };

  // The visible text of a block. Hidden line numbers and translations stay out.
  function visibleText(el) {
    const copy = el.cloneNode(true);
    for (const x of copy.querySelectorAll(".reader-kit-translation,.reader-line-number")) x.remove();
    for (const x of copy.querySelectorAll(".reader-line-number-entry,br,li,p,tr")) x.before("\n");
    return copy.textContent
      .split("\n")
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter((l) => /\p{L}{2}/u.test(l));
  }

  function fill(target, hints) {
    const parts = [];
    const figure = target.matches(".sdt-source-crop") ? target : target.localName === "figcaption" && [target.previousElementSibling, target.nextElementSibling].find((e) => e?.matches(".sdt-source-crop"));
    const isText = target.classList.contains("reader-line-number-text");
    const img = !isText && figure && figure.querySelector("img");
    if (img?.naturalWidth) parts.push(Object.assign(doc.createElement("img"), { src: img.src, alt: "" }));
    const caption = target.localName === "figcaption" ? target : figure && [figure.nextElementSibling, figure.previousElementSibling].find((e) => e?.localName === "figcaption");
    const lines = !figure || isText ? chooseEntry(visibleText(target), hints) : caption ? visibleText(caption) : [];
    for (const line of lines) parts.push(Object.assign(doc.createElement("p"), { textContent: line.length > 700 ? line.slice(0, 700) + "…" : line }));
    return parts;
  }

  async function open(a) {
    link = a;
    const mine = ++turn;
    await Zotero.Promise.delay(DELAY);
    if (mine !== turn || !a.isConnected) return;
    const paths = (a.dataset.refs || (a.getAttribute("href") || "").replace(/^#sdt-/, "")).split(" ").filter(Boolean);
    const block = a.closest("[data-ref-path]");
    const all = block ? block.textContent : "";
    const at = all.indexOf(a.textContent);
    const hints = clues(at < 0 ? "" : all.slice(0, at), a.textContent);
    const parts = paths.slice(0, 5).flatMap((path) => {
      const target = root.querySelector(`[data-ref-path="${path.replace(/[^\d.]/g, "")}"]`);
      // The number of a section says enough by itself.
      return target && !/^h\d$/.test(target.localName) ? fill(target, hints) : [];
    });
    if (!parts.length) return;
    card?.remove();
    card = doc.createElement("div");
    card.className = cardClass;
    card.append(...parts);
    card.addEventListener("mouseleave", leave);
    doc.body.append(card);
    const box = a.getBoundingClientRect();
    const below = box.bottom + 8 + card.offsetHeight < win.innerHeight || box.top < card.offsetHeight + 8;
    card.style.left = Math.max(16, Math.min(box.left - 20, win.innerWidth - card.offsetWidth - 16)) + win.scrollX + "px";
    card.style.top = (below ? box.bottom + 8 : box.top - card.offsetHeight - 8) + win.scrollY + "px";
    // From the side of the citation.
    motion.arrive(card, `translateY(${below ? -6 : 6}px)`, 260);
  }

  // Time to move from the citation to the card.
  async function leave() {
    const mine = turn;
    await Zotero.Promise.delay(250);
    if (mine === turn && !card?.matches(":hover") && !link?.matches(":hover")) close();
  }

  const onOver = (e) => {
    const a = e.target.closest?.("a.sdt-ref");
    if (a && a !== link) {
      if (card) motion.leave(card);
      card = null;
      open(a);
    } else if (!a && link) leave();
  };
  // A click goes to the reference itself, as before.
  const onClick = () => close();
  doc.addEventListener("mouseover", onOver);
  root.addEventListener("click", onClick);
  return () => {
    close();
    if (view._destroyed || !root.isConnected) return;
    for (const el of doc.querySelectorAll("." + cardClass)) el.remove();
    doc.removeEventListener("mouseover", onOver);
    root.removeEventListener("click", onClick);
    style.remove();
  };
}
