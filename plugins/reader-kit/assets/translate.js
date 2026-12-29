"use strict";
// Puts translations below the paragraphs of a paper in Reading Mode and runs
// the requests for them. Showing and requesting are separate: hiding the
// translations keeps what is already there.
const blockClass = "reader-kit-translation";
const offClass = "reader-kit-translation-off";
const toolsClass = "reader-kit-tools";
// Outside #sdt-content the block stays invisible. Zotero copies a selection
// across paragraphs out of there, so translations never end up in a highlight.
const translateCss = (look) => `.${blockClass}{display:none}
#sdt-content .${blockClass}{display:block;margin-block:${(look("translationGap") - 70) / 100}em 1.15em;padding-inline-start:.75em;border-inline-start:3px solid color-mix(in srgb,currentColor 22%,transparent);font-size:${look("translationSize") / 100}em;font-weight:400;font-style:normal;line-height:${look("translationLeading") / 100};text-align:start;opacity:.92;transition:opacity .3s}
#sdt-content .reader-line-number-join+.${blockClass},#sdt-content li .${blockClass}{margin-block-start:.35em}
#sdt-content.${offClass} .${blockClass}{display:none}
#sdt-content .${blockClass}.waiting{opacity:.5}
#sdt-content .${blockClass}.failed{font-size:.85em;opacity:.75}
#sdt-content .${blockClass}.folded{max-height:${look("translationLeading") / 100}em;overflow:hidden;opacity:.5;cursor:pointer}
.${blockClass} button{font:inherit;margin-inline-start:.6em;padding:0 .75em;border:.5px solid color-mix(in srgb,currentColor 55%,transparent);border-radius:99px;background:none;color:inherit;cursor:pointer;transition:background-color .14s}
.${blockClass} button:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
.${blockClass} button:active{background:color-mix(in srgb,currentColor 20%,transparent);transition-duration:0s}
.${blockClass} .check{margin-inline-start:.35em;padding:0 .3em;border-radius:4px;background:color-mix(in srgb,#e8a33d 35%,transparent);font-size:.8em;cursor:help}
.${toolsClass}{position:absolute;z-index:5;display:flex;gap:1px;padding:3px;border-radius:10px;background:var(--background-color,Canvas);color:inherit;box-shadow:0 0 0 .5px color-mix(in srgb,currentColor 30%,transparent),0 1px 3px rgba(0,0,0,.1),0 4px 14px rgba(0,0,0,.16);user-select:none;animation:reader-kit-in .16s ease-out}
@keyframes reader-kit-in{from{opacity:0}}
.${toolsClass} button{width:26px;height:24px;padding:0;border:0;border-radius:7px;background:none;color:inherit;font:15px/24px system-ui;opacity:.75;cursor:pointer;transition:background-color .14s,opacity .14s}
.${toolsClass} button:hover{background:color-mix(in srgb,currentColor 12%,transparent);opacity:1}
.${toolsClass} button:active{background:color-mix(in srgb,currentColor 26%,transparent);transition-duration:0s}`;

// `asked` if it was a question in the chat, not a translation.
function explain({ kind, detail }, name, direct = false, asked = false) {
  const why = {
    setup: say("还没有设置大模型。", "No language model is set up yet."),
    address: say("服务地址不对。", "The address of the service is not valid."),
    insecure: say("这个地址没有加密，只有本机和内网可以用 http。", "This address is not encrypted. Only this computer and the local network may use http."),
    key: say(`${name} 不接受这个密钥。`, `${name} did not accept the key.`),
    credit: say(`${name} 的余额或额度不够。`, `${name} reports no remaining credit.`),
    model: say("找不到这个模型。", "This model was not found."),
    rate: say(`${name} 现在请求太多，请稍后再试。`, `${name} is receiving too many requests. Try again later.`),
    refused: asked ? say("服务拒绝回答这个问题。", "The service refused to answer this.") : say("服务拒绝翻译这一段。", "The service refused to translate this paragraph."),
    length: say(asked ? "回答太长，被服务截断。" : "译文太长，被服务截断。", "The answer was cut off because it is too long."),
    network: say(`连不上 ${name}。`, `${name} cannot be reached.`) + (direct ? say("请检查网络或代理，也可以换一种翻译方式。", " Check your network or proxy, or choose another way to translate.") : ""),
    server: say(`${name} 出错了。`, `${name} had an error.`),
    signin: say(`${name} 还没有登录，或登录已过期。`, `${name} is not signed in, or the sign-in has expired.`),
    missing: direct ? say(`${name} 没有安装或已停用。`, `${name} is not installed or switched off.`) : say(`这台电脑上找不到 ${name}。`, `${name} was not found on this computer.`),
    timeout: say(`${name} 太久没有回应。`, `${name} did not answer in time.`),
    empty: asked ? say("服务没有返回回答。", "The service returned no answer.") : say("服务没有返回译文。", "The service returned no translation."),
  }[kind];
  // A Chinese name needs no space around it, "Google" does.
  const words = (why || (asked ? say("没有得到回答。", "There is no answer.") : say("翻译失败。", "The translation failed."))).replace(/(?<=[\u4E00-\u9FFF]) (?=[\u4E00-\u9FFF])/g, "");
  return words + (detail && kind !== "network" ? " " + detail : "");
}

const BATCH = { segments: 10, characters: 2600 };
// A local tool takes seconds to start, so give it more at once.
const TOOL_BATCH = { segments: 20, characters: 7000 };
const wait = (ms) => Zotero.Promise.delay(ms);

// Translates one text on its own, for example an abstract or a selection. What
// was translated once is kept. `way` is another service than the one that is
// chosen for paragraphs. With `own` what other services have translated earlier
// does not count, and with `fresh` the service is asked again.
function createTextTranslator({ services, translators, store, config }) {
  const failure = (e, name, direct) => Object.assign(new Error(explain(e, name, direct)), { kind: e.kind, direct });
  return async (words, { title = "", abstract = "", terms = [], word = false, way, own = false, fresh = false, by, progress, job = {} } = {}) => {
    const service = await config.readTranslator(way);
    if (!service) throw failure({ kind: "setup" });
    by?.(service);
    const language = config.readLanguage();
    const engine = [service.id, service.model, services.PROMPT].join(":");
    // An entry about a word is something else than its translation in a text.
    const hash = await store.hashOf(word ? "word\n" + words : words);
    const known = !fresh && (await store.findTranslations([hash], language, engine)).get(hash);
    if (known && (!own || known.engine === engine)) return known.text;
    const segments = [{ id: "1", text: words, keep: [] }];
    let translation = "";
    const done = (id, text) => (translation = text);
    try {
      if (service.direct) {
        const ask = () => translators.translateSegments(service, { language, segments, terms, word, about: `${title} ${abstract} ${words}` }, done, job);
        // The free services fail now and then and work a moment later.
        await ask().catch(async (e) => {
          if (e.kind !== "server") throw e;
          await wait(600);
          await ask();
        });
      } else {
        const prompt = word ? services.writeWordPrompt(language, { title, abstract, terms }, segments[0]) : services.writePrompt(language, { title, abstract, terms }, segments);
        await services.streamText(service, prompt, services.segmentParser({ progress: (id, part) => progress?.(part), done }), job);
      }
    } catch (e) {
      throw e.kind ? failure(e, service.name, service.direct) : e;
    }
    if (!translation) throw failure({ kind: "empty" }, service.name, service.direct);
    await store.saveTranslation(hash, language, engine, translation);
    return translation;
  };
}

function createTranslator({ plan, updateLayout, pageText, missingSpaces, text, services, translators, popup, store, readService, choices, choose, readLanguage, readLook, openSettings, copy, notice, problem }) {
  const sessions = new Map();
  const toolbars = new Map(); // reader -> the parts of its button
  const wanted = new WeakSet(); // readers that should start once Reading Mode is open

  class Session {
    constructor(reader, view, base) {
      Object.assign(this, { reader, view, base });
      this.root = view._iframeDocument.querySelector("#sdt-content");
      this.window = this.root.ownerDocument.defaultView;
      this.jobs = new Set();
      this.dirty = new Set();
      this.shown = this.active = this.all = this.closed = false;
      this.resumeAt = 0;
      const targets = plan(view._structure);
      this.isReviewCopy = targets.count > 0;
      this.segments = text.buildSegments(view._structure, targets).filter((s) => !s.reference);
      this.segments.forEach((s, i) => Object.assign(s, { number: String(i + 1), status: "new", tries: 0 }));
      this.pages = pageText(base);
      const item = Zotero.Items.get(reader.itemID);
      this.paperID = item.libraryID + "/" + item.key;
      this.item = item.parentItem;
      this.onHover = (e) => this.showTools(e.target.closest?.("." + blockClass));
      this.onUnfold = (e) => {
        const block = e.target.closest?.(".folded");
        if (block) this.fold(this.segmentOf(block), false);
      };
      let queued = false;
      this.onScroll = async () => {
        if (queued) return;
        queued = true;
        await wait(250);
        queued = false;
        this.pump();
      };
    }

    // ---- page ----
    attach() {
      const doc = this.root.ownerDocument;
      this.attached = true;
      this.style = doc.createElement("style");
      this.style.textContent = translateCss(readLook);
      doc.head.append(this.style);
      this.window.addEventListener("scroll", this.onScroll);
      this.root.addEventListener("mouseover", this.onHover);
      this.root.addEventListener("click", this.onUnfold);
      this.draw(this.segments);
    }

    get isOpen() {
      return this.attached && !this.closed && !this.view._destroyed && !Cu.isDeadWrapper(this.root) && this.root.isConnected;
    }

    detach() {
      const wasOpen = this.isOpen;
      this.attached = false;
      if (!wasOpen) return;
      this.window.removeEventListener("scroll", this.onScroll);
      this.root.removeEventListener("mouseover", this.onHover);
      this.root.removeEventListener("click", this.onUnfold);
      this.tools?.remove();
      this.tools = null;
      updateLayout(this.view, this.root, () => {
        for (const block of this.root.querySelectorAll("." + blockClass)) block.remove();
        this.root.classList.remove(offClass);
        this.style.remove();
      });
      for (const s of this.segments) s.block = null;
    }

    close() {
      this.closed = true;
      this.active = false;
      for (const job of this.jobs) job.cancel?.();
    }

    // The paragraph that a segment ends with, or null if the page holds other
    // text there. A translation never goes beside text it does not belong to.
    place(segment) {
      if (segment.place?.isConnected) return segment.place;
      const find = (path) => this.root.querySelector(`[data-ref-path="${path}"]`);
      for (const { block } of segment.parts) {
        const el = find(block.path);
        if (!el) return null;
        const own = Array.from(el.querySelectorAll("[data-text-index]"))
          .filter((s) => s.closest("[data-ref-path]") === el)
          .map((s) => s.textContent)
          .join("");
        if (own !== block.raw && own !== block.raw.replace(/-$/, "")) return null;
      }
      const last = find(segment.paths.at(-1));
      return (segment.place = last.localName === "span" ? last.parentElement.closest("[data-ref-path]") : last);
    }

    draw(segments) {
      for (const s of segments) this.dirty.add(s);
      if (this.drawing) return;
      this.drawing = true;
      wait(60).then(() => {
        this.drawing = false;
        const list = [...this.dirty];
        this.dirty.clear();
        if (!this.isOpen) return;
        try {
          updateLayout(this.view, this.root, () => {
            this.root.classList.toggle(offClass, !this.shown);
            for (const s of list) this.drawOne(s);
          });
        } catch (e) {
          problem(e);
        }
      });
    }

    drawOne(segment) {
      const { status } = segment;
      const visible = status === "done" || status === "failed" || status === "running";
      if (!visible) {
        segment.block?.remove();
        segment.block = null;
        return;
      }
      if (!segment.block?.isConnected) {
        const place = this.place(segment);
        if (!place) return;
        segment.block = this.root.ownerDocument.createElement("div");
        segment.block.dataset.number = segment.number;
        if (place.localName === "li") place.append(segment.block);
        else place.after(segment.block);
      }
      const block = segment.block;
      block.className = blockClass + (status === "done" ? "" : status === "failed" ? " failed" : " waiting");
      block.lang = this.language;
      if (status === "failed") {
        const retry = this.root.ownerDocument.createElement("button");
        retry.textContent = say("重试", "Retry");
        retry.addEventListener("click", () => this.retry([segment]));
        block.replaceChildren(segment.error, retry);
      } else if (status === "done") this.fill(segment);
      else block.textContent = segment.partial?.replace(/<\/?(su[bp]?)?>?$|<\/?su[bp]>/g, "") || "…";
      block.classList.toggle("folded", !!segment.folded && status === "done");
    }

    // The translation with its superscripts, and citations that work as in the original.
    fill(segment) {
      const doc = this.root.ownerDocument;
      const { block } = segment;
      block.replaceChildren();
      let into = block;
      for (const part of segment.translation.split(/(<\/?su[bp]>)/)) {
        const tag = part.match(/^<(\/?)(su[bp])>$/);
        if (!tag) into.append(part);
        else if (tag[1]) into = block;
        else block.append((into = doc.createElement(tag[2])));
      }
      for (const link of this.linksOf(segment)) this.link(block, link);
      const lost = text.lostNumbers(segment.source || segment.text, segment.translation);
      if (!lost.length) return;
      const mark = Object.assign(doc.createElement("span"), { className: "check", textContent: "123?" });
      mark.title = say(`译文里没找到原文的 ${lost.join("、")}，请核对。`, `The translation does not seem to contain ${lost.join(", ")}. Please check.`);
      block.append(mark);
    }

    linksOf(segment) {
      const links = segment.paths.flatMap((path) => {
        const el = this.root.querySelector(`[data-ref-path="${path}"]`);
        return Array.from(el?.querySelectorAll("a.sdt-ref") || []).filter((a) => !a.closest("." + blockClass));
      });
      return links.filter((a) => /[\p{L}\d]/u.test(a.textContent));
    }

    // Makes the first free mention of a citation in the translation a link.
    link(block, original) {
      const doc = block.ownerDocument;
      const words = original.textContent.trim();
      const isNumber = /^\d{1,3}$/.test(words);
      if (!isNumber && words.length < 4) return;
      const quoted = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const find = isNumber ? new RegExp(`(?<=\\[[\\d,;，、\\s\u2013-]*)(?<!\\d)${quoted}(?!\\d)(?=[\\d,;，、\\s\u2013-]*\\])`) : new RegExp(`(?<![\\p{Script=Latin}\\d])${quoted}(?![\\p{Script=Latin}\\d])`, "u");
      const walker = doc.createTreeWalker(block, 4);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement.closest("a,.check")) continue;
        const at = isNumber && node.parentElement.localName === "sup" ? node.data.match(new RegExp(`(?<!\\d)${quoted}(?!\\d)`)) : node.data.match(find);
        if (!at) continue;
        const target = node.splitText(at.index);
        target.splitText(words.length);
        const a = original.cloneNode(false);
        target.replaceWith(a);
        a.append(target);
        return;
      }
    }

    // ---- one paragraph ----
    segmentOf(block) {
      return this.segments[Number(block.dataset.number) - 1];
    }

    showTools(block) {
      const segment = block && this.segmentOf(block);
      if (!segment || segment.status !== "done") return void (this.tools && !block && (this.tools.style.display = "none"));
      const doc = this.root.ownerDocument;
      if (!this.tools) {
        this.tools = Object.assign(doc.createElement("div"), { className: toolsClass });
        const add = (sign, title, action) => {
          const button = Object.assign(doc.createElement("button"), { textContent: sign, title });
          button.addEventListener("click", () => run(() => action(this.toolsFor)));
          this.tools.append(button);
        };
        add("⧉", say("复制译文", "Copy translation"), (s) => copy(text.plainText(s.translation)));
        add("↻", say("重新翻译这一段", "Translate this paragraph again"), (s) => this.redo([s]));
        add("⌃", say("收起或展开", "Fold or unfold"), (s) => this.fold(s, !s.folded));
        doc.body.append(this.tools);
      }
      this.toolsFor = segment;
      const { top, right } = segment.block.getBoundingClientRect();
      this.tools.style.display = "";
      this.tools.style.left = right + this.window.scrollX - this.tools.offsetWidth + "px";
      this.tools.style.top = Math.max(top - 14, 6) + this.window.scrollY + "px";
    }

    fold(segment, on) {
      if (!segment?.block) return;
      segment.folded = on;
      updateLayout(this.view, this.root, () => segment.block.classList.toggle("folded", on));
      this.showTools(on ? null : segment.block);
    }

    // Forgets translations and asks for new ones.
    async redo(segments) {
      const list = segments.filter((s) => s.hash && s.status !== "running");
      if (!list.length) return;
      await store.forgetTranslations(list.map((s) => s.hash), this.language);
      for (const s of list) Object.assign(s, { status: "new", tries: 0, alone: false, folded: false, translation: "" });
      this.showTools(null);
      this.draw(list);
      return this.start({ only: this.active ? null : list });
    }

    async setTerms(terms, scope) {
      const before = new Map(this.terms || (await this.readTerms()));
      await store.saveTerms(scope, terms);
      this.terms = await this.readTerms();
      const after = new Map(this.terms);
      const changed = [...new Set([...before.keys(), ...after.keys()])].filter((t) => before.get(t) !== after.get(t)).map((t) => t.toLowerCase());
      const hit = this.segments.filter((s) => s.status === "done" && changed.some((t) => s.text.toLowerCase().includes(t)));
      if (hit.length) await this.redo(hit);
      return hit.length;
    }

    // The terms of this paper come before those for all papers.
    async readTerms() {
      return [...new Map([...(await store.readTerms("")), ...(await store.readTerms(this.paperID))])];
    }

    // ---- text ----
    async prepare(segments) {
      const fresh = segments.filter((s) => s.text === undefined);
      for (const s of fresh) {
        const pages = await Promise.all(s.pages.map((i) => this.pages?.get(i)));
        const gapsOf = (block) =>
          block.pages.flatMap((page) => {
            const ref = pages[s.pages.indexOf(page)];
            return ref?.out.size ? missingSpaces(block.raw, ref) : [];
          });
        s.text = text.segmentText(s, gapsOf);
        s.source = text.segmentText(s, gapsOf, true);
        if (!text.needsTranslation(s, s.text, this.language)) s.status = "skip";
        else s.hash = await store.hashOf(s.source);
      }
      const open = fresh.filter((s) => s.status === "new");
      if (!open.length) return;
      const found = await store.findTranslations(open.map((s) => s.hash), this.language, this.engine);
      for (const s of open) {
        const hit = found.get(s.hash);
        if (!hit) continue;
        s.translation = hit.text;
        s.status = text.problemWith(s.text, hit.text, this.language) ? "skip" : "done";
      }
      this.draw(open);
    }

    context(section) {
      if (!this.about) {
        const short = (s) => (s.length > 900 ? s.slice(0, 900) + "…" : s);
        const heading = this.segments.find((s) => s.type === "heading");
        const at = this.segments.findIndex((s) => /^abstract\b/i.test(text.segmentText(s)));
        const start = at < 0 ? "" : text.segmentText(this.segments[at]);
        const abstract = start.length > 60 ? start : at < 0 ? "" : text.segmentText(this.segments[at + 1] || this.segments[at]);
        this.about = {
          title: this.item?.getField("title") || (heading ? text.segmentText(heading) : ""),
          abstract: short(this.item?.getField("abstractNote") || abstract),
        };
      }
      return { ...this.about, section };
    }

    termsIn(batch) {
      const words = batch.map((s) => s.text.toLowerCase()).join("\n");
      return (this.terms || []).filter(([term]) => words.includes(term.toLowerCase()));
    }

    // For a translator that knows nothing but the paragraphs.
    requestFor(batch) {
      const keepOf = (s) => this.linksOf(s).map((a) => a.textContent.replace(/\s+/g, " ").trim());
      const { title, abstract } = this.context("");
      return { language: this.language, terms: this.termsIn(batch), about: `${title} ${abstract}`, segments: batch.map((s) => ({ id: s.number, text: s.source, keep: keepOf(s) })) };
    }

    promptFor(batch) {
      const terms = this.termsIn(batch);
      return services.writePrompt(this.language, { ...this.context(batch[0].section), terms }, batch.map((s) => ({ id: s.number, text: s.source })));
    }

    // Paragraphs without a translation, those on screen and just below first.
    open() {
      const height = this.window.innerHeight;
      const distance = (s) => {
        const { top, bottom } = s.place.getBoundingClientRect();
        return bottom < -height * 0.3 ? Infinity : top < height * 2.5 ? 0 : 1;
      };
      const list = this.segments.filter((s) => {
        if (s.status !== "new" || (this.only && !this.only.has(s))) return false;
        if (this.place(s)) return true;
        s.status = "skip";
        return false;
      });
      const near = list.filter((s) => distance(s) === 0);
      return near.length || !(this.all || this.only) ? near : list;
    }

    // ---- requests ----
    async start({ all = false, only = null } = {}) {
      const service = await readService();
      if (!service) {
        openSettings("model");
        return tell(this.reader, say("先在设置里选一个翻译服务。", "Choose a translation service in the settings first."));
      }
      let host, isLocal;
      try {
        ({ host, isLocal } = services.destination(service));
      } catch (e) {
        return tell(this.reader, explain(e, service.name, service.direct), true);
      }
      this.use(service);
      this.parallel = service.parallel || (isLocal ? 1 : 2);
      const paper = await store.readPaper(this.paperID);
      if (this.isReviewCopy && !isLocal && !paper.allowed) {
        const go = await ask(
          this.reader,
          say(
            `这篇像是审稿论文，通常有保密要求。翻译会把正文发送到 ${host}。`,
            `This looks like a paper under review, which is usually confidential. Its text will be sent to ${host}.`,
          ),
          say("继续翻译", "Translate"),
        );
        if (!go || this.closed) return;
        paper.allowed = true;
      }
      const sample = this.segments.slice(0, 80).map((s) => text.segmentText(s));
      const share = text.commonWords(sample);
      if (share !== null && share < 0.1)
        return tell(this.reader, say("这个 PDF 里的文字是乱码，无法翻译。", "The text inside this PDF is garbled and cannot be translated."));
      this.shown = this.active = this.announce = true;
      this.all ||= all;
      this.only = only && new Set(only);
      this.terms = await this.readTerms();
      this.failures = this.resumeAt = 0;
      store.savePaper(this.paperID, { ...paper, shown: true }).catch(problem);
      this.draw([]);
      this.pump();
    }

    use(service) {
      const language = readLanguage();
      this.service = service;
      this.engine = [service.id, service.model, services.PROMPT].join(":");
      if (this.language === language) return;
      this.language = language;
      for (const s of this.segments) Object.assign(s, { status: "new", text: undefined, tries: 0 });
      this.draw(this.segments);
    }

    // Shows what was translated earlier. Sends nothing.
    async restore() {
      this.language ||= readLanguage();
      this.engine ||= "";
      if (!(await store.readPaper(this.paperID)).shown || this.closed || this.active) return;
      this.shown = true;
      for (let i = 0; i < this.segments.length && !this.closed; i += 40) {
        await this.prepare(this.segments.slice(i, i + 40));
        await wait(10);
      }
      if (!this.segments.some((s) => s.status === "done") && !this.active) this.shown = false;
      refresh(this.reader);
    }

    async pump() {
      if (!this.active || !this.isOpen) this.settle();
      if (this.pumping || !this.active || !this.isOpen) return refresh(this.reader);
      this.pumping = true;
      try {
        while (this.active && this.isOpen && this.jobs.size < this.parallel && Date.now() >= this.resumeAt) {
          const list = this.open().slice(0, 40);
          if (!list.length) {
            // Only a few paragraphs were wanted, and they are done.
            if (this.only && !this.jobs.size) this.active = !!(this.only = null);
            break;
          }
          await this.prepare(list);
          if (!this.isOpen) break;
          const ready = list.filter((s) => s.status === "new");
          if (!ready.length) continue;
          const batch = [];
          const limit = this.service.batch || (this.service.tool ? TOOL_BATCH : BATCH);
          let size = 0;
          for (const s of ready) {
            if (batch.length && (s.alone || batch[0].alone || batch.length >= limit.segments || size + s.text.length > limit.characters)) break;
            batch.push(s);
            size += s.text.length;
          }
          this.run(batch);
        }
      } catch (e) {
        problem(e);
      } finally {
        this.pumping = false;
        if (Date.now() >= this.resumeAt) this.settle();
        refresh(this.reader);
      }
    }

    // Tells once for each click that the work is done, not again while more
    // follows on scrolling.
    settle() {
      if (!this.noticed || this.jobs.size) return;
      this.noticed = false;
      notice(this.active && this.isOpen && this.announce && this.count.done ? "translated" : "translate-stopped");
      this.announce = false;
    }

    async run(batch) {
      const job = {};
      if (!this.noticed) notice("translate", "translate");
      this.noticed = true;
      this.jobs.add(job);
      const byNumber = new Map(batch.map((s) => [s.number, s]));
      for (const s of batch) Object.assign(s, { status: "running", partial: "" });
      this.draw(batch);
      refresh(this.reader);
      const push = services.segmentParser({
        progress: (id, part) => {
          const s = byNumber.get(id);
          if (s?.status !== "running") return;
          s.partial = part;
          this.draw([s]);
        },
        done: (id, whole) => {
          const s = byNumber.get(id);
          if (s?.status === "running") this.accept(s, whole);
        },
      });
      let error = null;
      try {
        if (this.service.direct) await translators.translateSegments(this.service, this.requestFor(batch), (id, whole) => byNumber.get(id)?.status === "running" && this.accept(byNumber.get(id), whole), job);
        else await services.streamText(this.service, this.promptFor(batch), push, job);
        this.failures = 0;
        this.worked = true;
      } catch (e) {
        if (!(e instanceof services.ServiceError)) problem(e);
        error = e;
      }
      this.jobs.delete(job);
      const missing = batch.filter((s) => s.status === "running");
      if (missing.length) this.recover(missing, error);
      this.pump();
    }

    accept(segment, translation) {
      const bad = text.problemWith(segment.text, translation, this.language);
      if (bad && segment.tries++ < 1) return void Object.assign(segment, { status: "new", alone: true });
      if (bad === "empty") return this.fail([segment], { kind: "empty" });
      // Returned as it was twice: a name, a list of symbols. Nothing to show.
      Object.assign(segment, { status: bad ? "skip" : "done", translation });
      store.saveTranslation(segment.hash, this.language, this.engine, translation).catch(problem);
      this.draw([segment]);
    }

    // Decides what happens to paragraphs that got no translation.
    recover(missing, error) {
      const again = (more = {}) => {
        for (const s of missing) Object.assign(s, { status: "new", ...more });
        this.draw(missing);
      };
      const kind = error?.kind || (error ? "other" : "empty");
      if (kind === "cancelled") return again();
      if (/^(key|credit|model|address|insecure|signin|missing)$/.test(kind)) {
        // The same for every paragraph, so say it once and stop.
        again();
        this.active = this.announce = this.noticed = false;
        notice("translate-failed");
        return tell(this.reader, explain(error, this.service.name, this.service.direct), true);
      }
      if (/^(rate|network|server|timeout)$/.test(kind)) {
        again();
        // Requests that failed side by side count once. All of them wait.
        if (Date.now() < this.resumeAt) return;
        this.failures++;
        // A service that never answered is probably not reachable at all.
        if (this.failures <= (kind === "network" && !this.worked ? 1 : 3)) {
          const delay = Math.min(60, error.retryAfter || 2 ** this.failures * 2) * 1000;
          this.resumeAt = Date.now() + delay;
          return void wait(delay + 50).then(() => this.pump());
        }
        this.active = this.announce = this.noticed = false;
        notice("translate-failed");
        return tell(this.reader, explain(error, this.service.name, this.service.direct), this.service.direct);
      }
      // One paragraph can spoil a whole request. Try each on its own once.
      if (missing.every((s) => s.tries++ < 1)) return again({ alone: true });
      this.fail(missing, error || { kind });
    }

    fail(segments, error) {
      for (const s of segments) Object.assign(s, { status: "failed", error: explain(error, this.service.name, this.service.direct) });
      this.draw(segments);
    }

    retry(segments = this.segments.filter((s) => s.status === "failed")) {
      for (const s of segments) Object.assign(s, { status: "new", tries: 0, alone: false });
      this.draw(segments);
      return this.start();
    }

    stop() {
      this.active = this.all = false;
      for (const job of this.jobs) job.cancel?.();
      refresh(this.reader);
    }

    hide() {
      this.shown = this.active = false;
      store.readPaper(this.paperID).then((p) => store.savePaper(this.paperID, { ...p, shown: false })).catch(problem);
      this.draw([]);
      refresh(this.reader);
    }

    async again() {
      this.stop();
      const service = await readService();
      if (service) this.use(service);
      const old = this.segments.filter((s) => s.hash);
      await store.forgetTranslations(old.map((s) => s.hash), this.language);
      for (const s of this.segments) if (s.status !== "running") Object.assign(s, { status: "new", tries: 0, alone: false, translation: "" });
      for (const s of old) if (!text.needsTranslation(s, s.text, this.language)) s.status = "skip";
      this.draw(this.segments);
      return this.start();
    }

    click() {
      if (!this.isOpen) return;
      if (!this.shown) return this.start();
      if (!this.active && this.open().length) return this.start();
      this.hide();
    }

    get count() {
      const seen = this.segments.filter((s) => /^(done|failed|running)$/.test(s.status));
      return { done: seen.filter((s) => s.status === "done").length, all: seen.length, failed: seen.filter((s) => s.status === "failed").length };
    }
  }

  // ---- toolbar ----
  const sessionOf = (reader) => {
    const r = reader._internalReader;
    const view = (r?._lastViewPrimary === false && r._secondarySDTView) || r?._primarySDTView || r?._secondarySDTView;
    return view && sessions.get(view);
  };

  // The parts of a button, null once its reader is closed.
  function barOf(reader) {
    const bar = toolbars.get(reader);
    if (bar && !Cu.isDeadWrapper(bar.button) && bar.button.isConnected) return bar;
    toolbars.delete(reader);
    return null;
  }

  function refresh(reader) {
    const bar = barOf(reader);
    if (!bar) return;
    const session = sessionOf(reader);
    const { done, all } = session?.count || {};
    const busy = !!session?.jobs.size;
    bar.button.classList.toggle("active", !!session?.shown);
    bar.count.textContent = busy ? `${done}/${all}` : "";
    bar.more.title = say("翻译选项", "Translation options");
    bar.button.title = !session
      ? say("翻译（会打开阅读模式）", "Translate (opens Reading Mode)")
      : !session.shown
        ? say("显示翻译", "Show translation")
        : !session.active && session.open().length
          ? say("继续翻译", "Continue translating")
          : say("隐藏翻译", "Hide translation");
  }

  function addButton({ reader, doc, append }) {
    if (reader.type !== "pdf") return;
    popup.addPopupStyle(doc);
    const make = (name, className) => Object.assign(doc.createElement(name), { className });
    const bar = make("div", "reader-kit-bar");
    const button = make("button", "toolbar-button");
    const more = make("button", "toolbar-button more");
    const count = make("span", "count");
    button.append(popup.lineIcon(doc, "M2.5 5h8M6.5 3v2M9 5c-.6 3-2.7 5.3-5.8 6.5M4.3 7.2c1 1.9 2.7 3.3 4.7 4M10.5 17l3.5-8.5L17.5 17M11.7 14.3h4.6"));
    more.append(popup.lineIcon(doc, "M7 8.5l3 3 3-3"));
    button.addEventListener("click", () => run(() => press(reader)));
    more.addEventListener("click", () => run(() => showMenu(reader)));
    bar.append(button, count, more);
    append(bar);
    toolbars.set(reader, { bar, button, more, count, doc });
    refresh(reader);
  }

  const run = async (action) => {
    try {
      await action();
    } catch (e) {
      problem(e);
    }
  };

  function press(reader) {
    const session = sessionOf(reader);
    if (session) return session.click();
    wanted.add(reader);
    return reader._internalReader._handleReadingModeEnabledChange(true);
  }

  // A small panel below the button. Resolves with the value of the chosen
  // button, or null when it is closed in another way.
  function pop(reader, fill, options) {
    const { bar, more } = barOf(reader) || {};
    return bar ? popup.openPopup(bar, more, fill, options) : Promise.resolve(null);
  }
  const { addChoice } = popup;

  function message(reader, words, buttons) {
    return pop(reader, (panel, close) => {
      const p = panel.ownerDocument.createElement("p");
      p.textContent = words;
      const row = panel.ownerDocument.createElement("div");
      row.className = "row";
      for (const [label, value, main] of buttons) addChoice(row, label, main ? "main" : "", () => close(value));
      panel.append(p, row);
    });
  }

  const ask = async (reader, words, yes) => (await message(reader, words, [[say("取消", "Cancel"), false], [yes, true, true]])) === true;

  async function tell(reader, words, settings = false) {
    refresh(reader);
    const buttons = [[say("好", "OK"), "ok", !settings]];
    if (settings) buttons.push([say("打开设置", "Open Settings"), "settings", true]);
    if ((await message(reader, words, buttons)) === "settings") openSettings("translation");
  }

  // One term per line: "term = translation".
  const writeTerms = (terms) => terms.map(([term, use]) => `${term} = ${use}`).join("\n");
  const parseTerms = (lines) =>
    lines
      .split("\n")
      .map((l) => l.split(/\s*(?:=|＝|\t|→)\s*/))
      .filter((p) => p.length > 1 && p[0].trim() && p[1].trim())
      .map(([term, use]) => [term.trim(), use.trim()]);

  async function editTerms(reader) {
    const session = sessionOf(reader);
    if (!session) return;
    const lists = { [session.paperID]: writeTerms(await store.readTerms(session.paperID)), "": writeTerms(await store.readTerms("")) };
    let scope = session.paperID;
    let field;
    const go = await pop(reader, (panel, close) => {
      const doc = panel.ownerDocument;
      const make = (name, props = {}) => Object.assign(doc.createElement(name), props);
      const title = make("p", { textContent: say("术语表：每行一个，写成“原文 = 译法”。", "Glossary: one term per line, as “term = translation”.") });
      const choice = make("div", { className: "scope" });
      for (const [value, label] of [[session.paperID, say("只用于这篇论文", "This paper only")], ["", say("用于所有论文", "All papers")]]) {
        const button = addChoice(choice, label, value === scope ? "main" : "", () => {
          lists[scope] = field.value;
          scope = value;
          field.value = lists[scope];
          for (const b of choice.children) b.classList.toggle("main", b === button);
        });
      }
      field = make("textarea", { value: lists[scope], rows: 9, spellcheck: false, placeholder: "attention head = 注意力头" });
      const row = make("div", { className: "row" });
      addChoice(row, say("取消", "Cancel"), "", () => close(null));
      addChoice(row, say("保存", "Save"), "main", () => close(true));
      panel.classList.add("terms");
      panel.append(title, choice, field, row);
      Zotero.Promise.delay(50).then(() => field.focus());
    }, { keep: true });
    if (!go) return;
    lists[scope] = field.value;
    let count = 0;
    for (const [key, lines] of Object.entries(lists)) count += await session.setTerms(parseTerms(lines), key);
    if (count) refresh(reader);
  }

  function showMenu(reader) {
    const session = sessionOf(reader);
    return pop(reader, (panel, close) => {
      const add = (label, action) =>
        addChoice(panel, label, "", () => {
          close(null);
          run(action);
        });
      const failed = session?.count.failed;
      if (!session) add(say("打开阅读模式并翻译", "Open Reading Mode and translate"), () => press(reader));
      else {
        if (session.jobs.size) add(say("停止翻译", "Stop translating"), () => session.stop());
        if (!session.all) add(say("翻译全文", "Translate the whole paper"), () => session.start({ all: true }));
        if (failed) add(say(`重试失败的 ${failed} 段`, `Retry ${failed} failed paragraphs`), () => session.retry());
        if (session.count.done) add(say("重新翻译这篇", "Translate this paper again"), () => session.again());
        if (session.shown) add(say("隐藏翻译", "Hide translation"), () => session.hide());
        add(say("术语表…", "Glossary…"), () => editTerms(reader));
      }
      panel.append(panel.ownerDocument.createElement("hr"));
      // Another way to translate, for a paper that needs more care for example.
      for (const { id, name, on } of choices())
        add((on ? "✓ " : "　") + name, async () => {
          if (on) return;
          choose(id);
          if (session?.count.done) await session.again();
        });
      panel.append(panel.ownerDocument.createElement("hr"));
      add(say("翻译设置…", "Translation settings…"), () => openSettings("translation"));
    });
  }

  return {
    sessions,
    addButton,
    parseTerms,
    writeTerms,
    isBusy: () => [...sessions.values()].some((session) => session.jobs.size > 0),
    // The glossary for all papers was changed in the settings.
    async setSharedTerms(terms) {
      await store.saveTerms("", terms);
      for (const session of sessions.values()) await session.setTerms(terms, "");
    },
    // Called for every open view, again after each change in the settings.
    apply(reader, view, base) {
      let session = sessions.get(view);
      const isNew = !session;
      if (isNew) sessions.set(view, (session = new Session(reader, view, base)));
      session.attach();
      if (wanted.delete(reader)) run(() => session.start());
      else if (isNew) run(() => session.restore());
      else session.pump();
      refresh(reader);
      return () => session.detach();
    },
    drop(view) {
      const session = sessions.get(view);
      sessions.delete(view);
      session?.close();
      if (session) refresh(session.reader);
    },
    // Another size or spacing shows at once in open papers.
    restyle() {
      for (const session of sessions.values()) if (session.isOpen) updateLayout(session.view, session.root, () => (session.style.textContent = translateCss(readLook)));
    },
    // The buttons in the toolbars, in another language. What is on the pages is
    // drawn again by apply().
    relabel() {
      popup.closePopup();
      for (const reader of [...toolbars.keys()]) refresh(reader);
    },
    // Stops the sessions of views that no longer show translations.
    prune() {
      for (const [view, session] of sessions) if (!session.attached) this.drop(view);
    },
    showButtons(on) {
      for (const reader of [...toolbars.keys()]) {
        const parts = barOf(reader);
        if (parts) parts.bar.style.display = on ? "" : "none";
      }
    },
    shutdown() {
      popup.closePopup();
      for (const view of [...sessions.keys()]) this.drop(view);
      for (const reader of [...toolbars.keys()]) {
        const parts = barOf(reader);
        if (parts) (parts.bar.closest(".section") || parts.bar).remove();
        parts?.doc.querySelector("style.reader-kit-bar-style")?.remove();
      }
      toolbars.clear();
    },
  };
}
