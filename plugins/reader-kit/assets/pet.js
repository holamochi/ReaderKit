"use strict";
// The cat in the corner of the main window. What it does follows the beaver of
// ArcMD (MIT License, see licenses/arcmd.txt): it reacts to what happens, plays
// or strolls now and then, and falls asleep when nothing goes on.
const GRID = { width: 22, height: 20 }; // pixels of the picture
// What can be set. `size` is that of one pixel, `sleep` in seconds, 0 for never.
var PET_DEFAULTS = { size: 3, coat: "orange", plays: true, talks: true, sleep: 100 };
const HTML_NS = "http://www.w3.org/1999/xhtml";
const STILL_AFTER = 15000; // asleep for so long, it stops moving to save power
const sayPet = (zh, en) => (Zotero.locale.startsWith("zh") ? zh : en);

const petCss = `#reader-kit-pet{position:fixed;z-index:50;width:calc(var(--px)*${GRID.width});height:calc(var(--px)*${GRID.height});pointer-events:none;user-select:none;-moz-user-select:none}
#reader-kit-pet[hidden]{display:none}
#reader-kit-pet .pixel-cat{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transform-origin:50% 20%;transition:transform .5s LIVELY}
#reader-kit-pet.dragging .pixel-cat{transition-duration:.1s}
#reader-kit-pet .pixel-cat path{pointer-events:auto;cursor:pointer}
#reader-kit-pet.dragging .shield{position:fixed;inset:0;pointer-events:auto;cursor:grabbing}
#reader-kit-pet .bubble{position:absolute;bottom:calc(100% - var(--px));right:4px;width:max-content;max-width:210px;padding:5px 10px;border:2px solid #3a2a33;border-radius:12px;background:#fffaf2;color:#3a2a33;font:12px/1.45 system-ui,sans-serif;opacity:0;transform:translateY(6px) scale(.9);transform-origin:80% 100%;transition:opacity .16s,transform .16s}
#reader-kit-pet.left .bubble{transform-origin:20% 100%}
#reader-kit-pet.left .bubble{right:auto;left:4px}
#reader-kit-pet .bubble.on{opacity:1;transform:none;transition:opacity .16s,transform .45s LIVELY}
@media (prefers-reduced-motion:reduce){#reader-kit-pet :is(.bubble,.pixel-cat){transform:none;transition:opacity .16s}}
#reader-kit-pet .bubble.on.offer{pointer-events:auto;cursor:pointer}
#reader-kit-pet .bit{position:absolute;pointer-events:none;font:700 13px/1 ui-monospace,Menlo,monospace;color:#a9bedf;text-shadow:0 0 2px #0006}`;

const POKES = [
  ["喵～继续读呀！", "Meow. Read on!"],
  ["这篇看起来很有意思。", "This one looks interesting."],
  ["读累了就伸个懒腰吧。", "Tired? Stretch a little."],
  ["不懂的地方，选中了问我。", "Select what is unclear and ask me."],
  ["我也在认真看呢。", "I am reading along."],
  ["今天也要读完一篇！", "One more paper today!"],
];

// mood -> pose and classes of the picture. Without a pose it stays as it is.
const LOOKS = {
  read: ["read"],
  sit: ["sit"],
  play: ["sit", "playing"],
  walk: ["walk"],
  sleep: ["sleep"],
  think: ["read", "quick"],
  happy: ["", "happy"],
  joy: ["sit", "happy"],
  worried: ["sit", "worried"],
  carried: ["sit", "worried"],
};

// What it does right now, the most important first. Times in milliseconds.
function moodOf({ dragged, happyUntil = 0, worriedUntil = 0, joyUntil = 0, busy, activeAt = 0, sleepAfter = 0, act, onPaper }, now) {
  if (dragged) return "carried";
  if (now < happyUntil) return "happy";
  if (now < worriedUntil) return "worried";
  if (now < joyUntil) return "joy";
  if (busy) return "think";
  if (sleepAfter && now - activeAt >= sleepAfter) return "sleep";
  return act || (onPaper ? "read" : "sit");
}

// The corner of the window, or the place it was dragged to as a share of the
// room. The corner stays the same whether the column is open or not. Only where
// the column has buttons at its foot does the cat sit on top of them: `panel` is
// the width of the column and `floor` the height of the buttons.
function placeOfPet({ width, height, panel = 0, floor = 0, place, size = PET_DEFAULTS.size }) {
  const own = { width: GRID.width * size, height: GRID.height * size };
  const left = 10;
  const top = 70;
  const bottom = Math.max(top, height - own.height - 16);
  const most = Math.max(left, width - own.width - 10);
  const within = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  const x = place ? Math.round(left + within(place.x) * (most - left)) : Math.max(left, width - own.width - 14);
  const y = place ? Math.round(top + within(place.y) * (bottom - top)) : bottom;
  const isAbove = panel && x + own.width > width - panel;
  return { x, y: isAbove ? Math.max(top, Math.min(y, height - own.height - Math.max(16, floor))) : y };
}

function createPet({ rootURI, cat, motion, isOn, get, set, ask, openSettings, problem }) {
  const pets = new Map(); // main window -> pet
  const homes = new Map(); // main window -> { stop, floor, away }, where it can go
  const jobs = new Set(); // "ask" and "translate" while they run
  let pokes = 0;
  let offer = ""; // a new version that can be installed

  const run = (action) => {
    try {
      return action();
    } catch (e) {
      problem(e);
    }
  };
  // The settings, each with its usual value as long as nothing was chosen.
  const option = (name) => {
    const value = get("pet" + name[0].toUpperCase() + name.slice(1));
    return value === undefined || value === "" ? PET_DEFAULTS[name] : value;
  };
  const size = () => Math.min(10, Math.max(2, Math.round(option("size")) || PET_DEFAULTS.size));
  const extent = () => ({ width: GRID.width * size(), height: GRID.height * size() });

  const calm = (pet) => pet.win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const readPlace = () => {
    try {
      return JSON.parse(get("petPlace") || "null");
    } catch (e) {
      return null;
    }
  };

  // One cat is enough for all windows. It goes where the reader goes.
  function join(win) {
    if (homes.has(win) || !win.ZoteroPane) return;
    const onFocus = () => run(() => come(win));
    win.addEventListener("activate", onFocus);
    homes.set(win, { stop: () => win.removeEventListener("activate", onFocus), floor: 0, away: false });
    if (!pets.size) add(win);
  }
  function part(win) {
    if (!Cu.isDeadWrapper(win)) homes.get(win)?.stop();
    homes.delete(win);
    remove(win);
    const [next] = homes.keys();
    if (next && !pets.size) add(next);
  }
  function come(win) {
    if (pets.has(win) || !isOn("pet")) return;
    for (const other of [...pets.keys()]) remove(other, true);
    add(win);
  }

  function add(win) {
    if (pets.has(win) || !isOn("pet")) return;
    const doc = win.document;
    const make = (name, className = "") => Object.assign(doc.createElementNS(HTML_NS, name), { className });
    const box = make("div");
    box.id = "reader-kit-pet";
    box.setAttribute("aria-hidden", "true");
    const style = make("style");
    style.textContent = petCss.replaceAll("LIVELY", motion.LIVELY);
    const link = make("link");
    Object.assign(link, { rel: "stylesheet", href: rootURI + "assets/panel/cat.css" });
    const svg = cat.drawCat(["sit", "read", "walk", "sleep"], doc);
    const bubble = make("div", "bubble");
    bubble.addEventListener("click", () => {
      if (!bubble.classList.contains("offer")) return;
      bubble.classList.remove("on", "offer");
      openSettings("general");
    });
    box.append(style, link, make("div", "shield"), svg, bubble);
    doc.documentElement.append(box);
    const pet = { win, box, svg, bubble, activeAt: Date.now(), restSince: Date.now(), acts: 0 };
    pets.set(win, pet);
    dress(pet);

    // Events of the open paper pass through the window as well.
    pet.onActivity = () => {
      const slept = pet.mood === "sleep";
      pet.activeAt = Date.now();
      if (!slept) return;
      talk(pet, sayPet("唔…醒啦，继续读。", "Mm… awake again."), 1800);
      tick(pet);
    };
    for (const type of ["keydown", "pointerdown", "wheel"]) win.addEventListener(type, pet.onActivity, { capture: true, passive: true });
    pet.onResize = () => place(pet, false);
    win.addEventListener("resize", pet.onResize);
    svg.addEventListener("pointerdown", (e) => run(() => press(pet, e)));
    svg.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      run(() => showMenu(pet, e));
    });
    place(pet);
    tick(pet);
    if (homes.get(win)?.away) {
      box.hidden = pet.away = true;
      return;
    }
    // It looks up from below the edge of the window.
    motion.arrive(box, "translateY(60px)", 600);
  }

  function dress(pet) {
    pet.box.style.setProperty("--px", size() + "px");
    pet.box.dataset.coat = option("coat");
  }

  function remove(win, slowly = false) {
    const pet = pets.get(win);
    pets.delete(win);
    if (!pet || Cu.isDeadWrapper(win)) return;
    win.clearTimeout(pet.timer);
    win.clearTimeout(pet.quiet);
    for (const type of ["keydown", "pointerdown", "wheel"]) win.removeEventListener(type, pet.onActivity, true);
    win.removeEventListener("resize", pet.onResize);
    pet.menu?.remove();
    // Switched off it sinks away, but it does not outlive the plugin.
    if (slowly) motion.leave(pet.box, "translateY(60px)", undefined, 260);
    else pet.box.remove();
  }

  function place(pet, slides = true) {
    if (pet.drag) return;
    const dock = pet.win.document.getElementById("reader-kit-dock");
    const old = pet.box.style.left ? pet.box.getBoundingClientRect() : null;
    const { x, y } = placeOfPet({ width: pet.win.innerWidth, height: pet.win.innerHeight, panel: dock?.dataset.open === "true" ? dock.getBoundingClientRect().width : 0, floor: homes.get(pet.win)?.floor || 0, place: readPlace(), size: size() });
    if (parseFloat(pet.box.style.left) === x && parseFloat(pet.box.style.top) === y) return;
    pet.box.style.left = x + "px";
    pet.box.style.top = y + "px";
    pet.box.classList.toggle("left", x < 130);
    pet.glide?.cancel();
    pet.glide = null;
    if (!old || !slides || calm(pet)) return;
    pet.glide = pet.box.animate([{ transform: `translate(${old.left - x}px,${old.top - y}px)` }, { transform: "none" }], { duration: motion.TIME.slide, easing: motion.SPRING });
  }

  const onPaper = (pet) => /^reader/.test(pet.win.Zotero_Tabs?.selectedType || "");

  // Once a second is enough. Fast asleep it waits to be woken.
  function tick(pet) {
    const { win } = pet;
    win.clearTimeout(pet.timer);
    if (!pets.has(win)) return;
    const now = Date.now();
    run(() => {
      place(pet);
      const mood = moodOf({ ...pet, dragged: pet.drag?.moved > 5, busy: jobs.size > 0, sleepAfter: option("sleep") * 1000, onPaper: onPaper(pet) }, now);
      if (mood !== pet.mood) show(pet, mood, now);
      if (mood === "sleep" && now - pet.moodSince < STILL_AFTER && (pet.beats = (pet.beats || 0) + 1) % 2) puff(pet, "z");
      if (mood === "think" && !calm(pet)) puff(pet, "dot");
      if (mood === "sit" || mood === "read") amuse(pet, now);
    });
    if (pet.mood === "sleep" && now - pet.moodSince >= STILL_AFTER) return void pet.svg.classList.add("still");
    pet.timer = win.setTimeout(() => tick(pet), 1000);
  }

  function show(pet, mood, now = Date.now()) {
    const [pose, ...classes] = LOOKS[mood];
    if (mood !== "walk") pet.stroll?.cancel();
    pet.mood = mood;
    pet.moodSince = now;
    if (mood !== "sit" && mood !== "read") pet.restSince = now;
    pet.svg.classList.remove("happy", "worried", "playing", "quick", "still", "jump");
    pet.svg.classList.add(...classes);
    if (pose) pet.svg.dataset.pose = pose;
    else if (/^(walk|sleep)$/.test(pet.svg.dataset.pose)) pet.svg.dataset.pose = "sit";
    if (mood === "happy" || mood === "joy") {
      pet.svg.getBoundingClientRect();
      pet.svg.classList.add("jump");
    }
  }

  // Now and then it plays or takes a few steps, but never beside an open paper.
  function amuse(pet, now) {
    if (!option("plays") || onPaper(pet) || calm(pet) || now - pet.restSince < 22000 || now - pet.activeAt > 60000) return;
    pet.act = pet.acts++ % 2 ? "walk" : "play";
    show(pet, pet.act, now);
    if (pet.act === "walk") return stroll(pet);
    pet.win.setTimeout(() => pet.act === "play" && rest(pet), 6000);
  }
  function rest(pet) {
    pet.act = "";
    pet.restSince = Date.now();
    tick(pet);
  }
  function stroll(pet) {
    const far = Math.min(19 * size(), parseFloat(pet.box.style.left) - 10);
    if (far < 24) return rest(pet);
    const flip = "scaleX(-1)";
    const walk = pet.svg.animate(
      [
        { transform: "none", offset: 0 },
        { transform: `translateX(${-far}px)`, offset: 0.42 },
        { transform: `translateX(${-far}px)`, offset: 0.5 },
        { transform: `translateX(${-far}px) ${flip}`, offset: 0.5 },
        { transform: `translateX(${-far}px) ${flip}`, offset: 0.58 },
        { transform: flip, offset: 1 },
      ],
      { duration: 6400 },
    );
    pet.stroll = walk;
    walk.onfinish = walk.oncancel = () => {
      if (pet.stroll !== walk) return;
      pet.stroll = null;
      if (pet.act === "walk") rest(pet);
    };
  }

  function talk(pet, words, time = 2400) {
    if (!option("talks")) return;
    pet.win.clearTimeout(pet.quiet);
    pet.bubble.classList.remove("offer");
    pet.bubble.textContent = words;
    pet.bubble.classList.add("on");
    pet.quiet = pet.win.setTimeout(() => pet.bubble.classList.remove("on"), time);
  }

  // Hearts, paper bits, a "z" or a dot that fly off and are gone.
  function puff(pet, kind, i = 0) {
    if (calm(pet)) return;
    const bit = pet.box.ownerDocument.createElementNS(HTML_NS, "span");
    bit.className = "bit";
    const from = { z: [14, 4], dot: [13, 1], heart: [7.5 + i * 3.5, 1.5], paper: [10, 3.5] }[kind];
    bit.style.left = from[0] * size() + "px";
    bit.style.top = from[1] * size() + "px";
    let to = [10 + Math.random() * 8, -30];
    if (kind === "z") bit.textContent = Math.random() < 0.5 ? "z" : "Z";
    else if (kind === "heart") Object.assign(bit, { textContent: "♥" }).style.color = "#ee5566";
    else {
      const size = kind === "dot" ? 5 : 6;
      bit.style.cssText += `width:${size}px;height:${size}px;background:${kind === "dot" ? "#a9bedf" : ["#ee5566", "#f2c43d", "#4bb36f", "#3b78e7"][i % 4]}`;
      if (kind === "paper") to = [Math.cos((i / 6) * Math.PI) * 46, -24 - Math.sin((i / 6) * Math.PI) * 26];
    }
    pet.box.append(bit);
    const flight = bit.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: `translate(${to[0]}px,${to[1]}px)`, opacity: 0 }], { duration: kind === "z" ? 1700 : 1050, delay: kind === "heart" ? i * 90 : 0, easing: "ease-out", fill: "both" });
    flight.onfinish = flight.oncancel = () => bit.remove();
  }

  function poke(pet) {
    pet.act = "";
    pet.activeAt = Date.now();
    pet.happyUntil = Date.now() + 1300;
    show(pet, "happy");
    talk(pet, sayPet(...POKES[pokes++ % POKES.length]));
    for (let i = 0; i < 3; i++) puff(pet, "heart", i);
    tick(pet);
  }

  // ---- mouse ----
  function press(pet, event) {
    if (event.button !== 0) return;
    // The place with the caret keeps it.
    event.preventDefault();
    const { box, svg } = pet;
    const { width: ownWidth, height: ownHeight } = extent();
    if (pet.glide) {
      // Caught on its way.
      const { left, top } = box.getBoundingClientRect();
      pet.glide.cancel();
      pet.glide = null;
      Object.assign(box.style, { left: left + "px", top: top + "px" });
    }
    const start = { x: event.clientX, y: event.clientY, left: parseFloat(box.style.left), top: parseFloat(box.style.top) };
    pet.drag = { moved: 0 };
    svg.setPointerCapture(event.pointerId);
    let last = event.clientX;
    const move = (e) => {
      const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
      pet.drag.moved = Math.max(pet.drag.moved, Math.hypot(dx, dy));
      if (pet.drag.moved <= 5) return;
      if (pet.mood !== "carried") {
        pet.act = "";
        box.classList.add("dragging");
        show(pet, "carried");
      }
      box.style.left = Math.min(pet.win.innerWidth - ownWidth - 10, Math.max(10, start.left + dx)) + "px";
      box.style.top = Math.min(pet.win.innerHeight - ownHeight - 16, Math.max(70, start.top + dy)) + "px";
      svg.style.transform = `rotate(${Math.max(-14, Math.min(14, (e.clientX - last) * 1.6))}deg)`;
      last = e.clientX;
    };
    const end = (e) => {
      svg.removeEventListener("pointermove", move);
      svg.removeEventListener("pointerup", end);
      svg.removeEventListener("pointercancel", end);
      box.classList.remove("dragging");
      svg.style.transform = "";
      const { moved } = pet.drag;
      const [x, y] = [parseFloat(box.style.left), parseFloat(box.style.top)];
      pet.drag = null;
      if (moved > 5 && e.type === "pointerup") {
        const [width, height] = [pet.win.innerWidth - ownWidth - 20, pet.win.innerHeight - ownHeight - 86];
        set("petPlace", JSON.stringify({ x: (x - 10) / width, y: (y - 70) / height }));
      } else if (moved <= 5) {
        // Twice in a row: back to the corner.
        const again = Date.now() - (pet.clickedAt || 0) < 350;
        pet.clickedAt = again ? 0 : Date.now();
        if (again && readPlace()) return goHome(pet);
        return poke(pet);
      }
      tick(pet);
    };
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
  }

  function goHome(pet) {
    set("petPlace", "");
    for (const p of pets.values()) place(p);
    talk(pet, sayPet("回到角落啦。", "Back in my corner."), 1800);
    tick(pet);
  }

  function showMenu(pet, event) {
    const doc = pet.win.document;
    pet.menu?.remove();
    const menu = (pet.menu = doc.createXULElement("menupopup"));
    const item = (label, action) => {
      const entry = doc.createXULElement("menuitem");
      entry.setAttribute("label", label);
      entry.addEventListener("command", () => run(action));
      menu.append(entry);
    };
    if (offer) {
      item(sayPet(`更新到 ${offer}…`, `Update to ${offer}…`), () => openSettings("general"));
      menu.append(doc.createXULElement("menuseparator"));
    }
    item(sayPet("摸摸小猫", "Pet the cat"), () => poke(pet));
    if (onPaper(pet) && isOn("chat")) item(sayPet("问问这篇论文", "Ask about this paper"), () => ask(pet.win));
    if (readPlace()) item(sayPet("回到角落", "Back to the corner"), () => goHome(pet));
    menu.append(doc.createXULElement("menuseparator"));
    item(sayPet("小猫设置…", "Settings of the cat…"), () => openSettings("pet"));
    item(sayPet("隐藏小猫", "Hide the cat"), () => set("pet", false));
    (doc.getElementById("mainPopupSet") || doc.documentElement).append(menu);
    menu.openPopupAtScreen(event.screenX, event.screenY, true);
  }

  return {
    add: join,
    remove: part,
    // After a change in the settings.
    refresh() {
      for (const win of Zotero.getMainWindows()) join(win);
      if (!isOn("pet")) for (const win of [...pets.keys()]) remove(win, true);
      else if (!pets.size && homes.size) add(homes.has(Zotero.getMainWindow()) ? Zotero.getMainWindow() : [...homes.keys()][0]);
    },
    // The column comes or goes, or has something to click at its foot.
    follow(win, floor = 0) {
      if (homes.has(win)) homes.get(win).floor = floor;
      const pet = pets.get(win);
      if (pet) run(() => place(pet));
    },
    // The height that it needs, so that the page can leave room.
    room: () => (isOn("pet") ? extent().height : 0),
    // Away while there is a cat on the page of the column.
    rest(win, on) {
      if (homes.has(win)) homes.get(win).away = on;
      const pet = pets.get(win);
      if (!pet || pet.away === on || (!on && !pet.away)) return;
      pet.away = on;
      run(() => {
        if (!on) place(pet, false);
        motion.reveal(pet.box, !on, "translateY(60px)");
      });
    },
    // Another size, coat or habit.
    restyle() {
      for (const pet of pets.values())
        run(() => {
          dress(pet);
          pet.activeAt = Date.now();
          if (!option("plays") && pet.act) rest(pet);
          if (!option("talks")) pet.bubble.classList.remove("on");
          tick(pet);
        });
    },
    // "update": a version is there, "updated": it has been installed.
    showNews(version) {
      offer = version;
      if (!offer) for (const pet of pets.values()) if (pet.bubble.classList.contains("offer")) pet.bubble.classList.remove("on", "offer");
    },
    tellNews(what, version) {
      for (const pet of pets.values())
        run(() => {
          pet.activeAt = Date.now();
          tick(pet);
          if (what === "update") {
            talk(pet, sayPet(`Reader Kit ${version} 来啦，点这里看看。`, `Reader Kit ${version} is here. Click to see what is new.`), 14000);
            pet.bubble.classList.toggle("offer", pet.bubble.classList.contains("on"));
          } else {
            pet.joyUntil = Date.now() + 2400;
            talk(pet, sayPet(`已经更新到 ${version} 啦！`, `Updated to ${version}!`), 5000);
            tick(pet);
          }
        });
    },
    goHome() {
      set("petPlace", "");
      for (const pet of pets.values()) place(pet);
    },
    // What happens elsewhere: ask, translate, answered, translated, failed, stopped.
    notice(what, job) {
      if (job) jobs.add(job);
      else jobs.delete(/^translat/.test(what) ? "translate" : "ask");
      for (const pet of pets.values())
        run(() => {
          const now = Date.now();
          pet.activeAt = now;
          if (job) pet.act = "";
          if (what === "answered" || what === "translated") {
            pet.joyUntil = now + 2400;
            talk(pet, what === "answered" ? sayPet("答好啦！", "Answered!") : sayPet("翻好啦！", "Translated!"));
            for (let i = 0; i < 7; i++) puff(pet, "paper", i);
          } else if (/failed$/.test(what)) {
            pet.worriedUntil = now + 3000;
            talk(pet, sayPet("哎呀，好像卡住了…", "Oh no, something went wrong…"), 2600);
          }
          tick(pet);
        });
    },
    shutdown() {
      for (const win of [...pets.keys()]) remove(win);
      for (const [win, { stop }] of homes) if (!Cu.isDeadWrapper(win)) stop();
      homes.clear();
      for (const win of Zotero.getMainWindows()) for (const box of win.document.querySelectorAll("#reader-kit-pet")) box.remove();
    },
  };
}
