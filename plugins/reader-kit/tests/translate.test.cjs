const test = require("node:test"),
  assert = require("node:assert/strict");
const load = (name, names) =>
  new Function(require("node:fs").readFileSync(`${__dirname}/../assets/${name}.js`, "utf8") + `;return {${names}}`)();
const S = load("segments", "buildSegments,segmentText,needsTranslation,commonWords,problemWith,lostNumbers");
const N = load("services", "PROVIDERS,ServiceError,readBase,sseParser,readDelta,segmentParser,readError,writePrompt,NO_CHAT,readInfo");

const p = (text, more = {}) => ({ type: "paragraph", content: [].concat(text).map((t) => ({ text: t })), ...more });
const none = () => ({ hidden: new Map(), texts: new Set(), joins: [] });
const texts = (content, targets = none(), gaps) => S.buildSegments({ content }, targets).map((s) => S.segmentText(s, gaps));

test("line numbers are left out and lost spaces come back", () => {
  const targets = { ...none(), hidden: new Map([["0:1", [[0, 3]]]]) };
  assert.deepEqual(texts([p(["The river ", "042", "runsslowly."])], targets, () => [17]), ["The river runs slowly."]);
});

test("parts of one paragraph become one segment", () => {
  const joined = { ...none(), joins: [["0", "1", false], ["1", "2", true]] };
  assert.deepEqual(texts([p("a lan"), p("guage mo"), p("del")], joined), ["a lan guage model"]);
  const zotero = texts([p("the well-"), { ...p("known river") }].map((n, i) => (i ? n : { ...n, nextPart: [1] })));
  assert.deepEqual(zotero, ["the wellknown river"]);
});

test("tables, references and excluded blocks are not translated", () => {
  const content = [
    p("Header", { flowClass: "excluded" }),
    { type: "table", content: [p("cell")] },
    p("[1] A. Gull. Rivers.", { reference: true }),
    { type: "list", content: [{ type: "listitem", content: [{ text: "one item" }] }] },
  ];
  const segments = S.buildSegments({ content }, none());
  assert.deepEqual(segments.map((s) => [s.id, s.reference]), [["2", true], ["3.0", false]]);
  assert.equal(S.needsTranslation(segments[0], "[1] A. Gull.", "zh-CN"), false);
});

test("lists of references are recognised by their heading", () => {
  const heading = (text) => ({ type: "heading", content: [{ text }] });
  const content = [p("In 2019 we counted gulls."), p("7 References"), heading("·"), p("A. Gull. 2019. Rivers of the north."), p("We ran every test twice."), heading("A Appendix"), p("In 2020 we counted again.")];
  const marked = S.buildSegments({ content }, none()).filter((s) => s.reference);
  assert.deepEqual(marked.map((s) => s.id), ["3"]);
});

test("a table that was plain text is translated", () => {
  const targets = { ...none(), texts: new Set(["0"]) };
  const [s] = S.buildSegments({ content: [{ type: "table", content: [{ text: "We study rivers." }] }] }, targets);
  assert.equal(s.type, "rescued");
});

test("text in the target language and symbols are skipped", () => {
  const s = { reference: false };
  assert.equal(S.needsTranslation(s, "河水一直流到海里 (river)", "zh-CN"), false);
  assert.equal(S.needsTranslation(s, "3.14", "zh-CN"), false);
  assert.equal(S.needsTranslation(s, "gull@example.org", "zh-CN"), false);
  assert.equal(S.needsTranslation(s, "河水一直流到海里", "en"), true);
});

test("garbled text is recognised", () => {
  const plain = "the river of the north is a home for the gulls and the seals in winter ".repeat(20);
  assert.ok(S.commonWords([plain]) > 0.3);
  assert.equal(S.commonWords([plain.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97))]), 0);
  assert.equal(S.commonWords(["short"]), null);
});

test("only missing translations count as problems", () => {
  const source = "The model was trained for 5 h on 1.5 million sentences from the 1990s.";
  assert.equal(S.problemWith(source, "模型用 20 世纪 90 年代的 150 万个句子训练了 5 小时。", "zh-CN"), null);
  assert.equal(S.problemWith(source, "", "zh-CN"), "empty");
  assert.equal(S.problemWith(source, source, "zh-CN"), "untranslated");
  assert.equal(S.problemWith(source, source, "fr"), "untranslated");
  assert.equal(S.problemWith("BLEU", "BLEU", "zh-CN"), null);
});

test("superscripts and subscripts are marked", () => {
  const content = [{ type: "paragraph", content: [{ text: "E" }, { text: "t", style: { sub: true } }, { text: "+1", style: { sub: true, italic: true } }, { text: " in R" }, { text: "d", style: { sup: true } }] }];
  const [s] = S.buildSegments({ content }, none());
  assert.equal(S.segmentText(s, undefined, true), "E<sub>t+1</sub> in R<sup>d</sup>");
  assert.equal(S.segmentText(s), "Et+1 in Rd");
  assert.equal(S.problemWith("one two three four five six seven eight nine ten", "一二三 E<sub>t</sub>", "zh-CN"), null);
});

test("numbers in other words or units are not reported", () => {
  for (const [source, translation] of [
    ["trained for 5 h", "训练了五小时"],
    ["1.5 million sentences", "150 万个句子"],
    ["the 1990s", "20 世纪 90 年代"],
    ["12,000 examples", "1.2 万个样本"],
    ["2.3 billion people", "23 亿人"],
    ["a gain of 15.3 points [12, 14]", "提高了 15.3 个点"],
    ["as in earlier work (Gull et al., 2019)", "与早期工作一致"],
    ["0.5 of all cases", "50% 的情况"],
    ["about 175B parameters", "约 1750 亿参数"],
  ])
    assert.deepEqual(S.lostNumbers(source, translation), [], source);
  assert.deepEqual(S.lostNumbers("The error fell from 27.4 to 19.8 percent.", "误差从 27.4% 降到 18.9%。"), ["19.8"]);
});

test("addresses must be encrypted outside the local network", () => {
  assert.deepEqual(N.readBase(" https://api.example.org/v1/ "), { base: "https://api.example.org/v1", host: "api.example.org", isLocal: false });
  assert.equal(N.readBase("http://127.0.0.1:11434/v1").isLocal, true);
  assert.equal(N.readBase("http://192.168.1.20:8000/v1").isLocal, false);
  const kind = (address) => {
    try {
      N.readBase(address);
    } catch (e) {
      return e.kind;
    }
  };
  assert.equal(kind("http://api.example.org/v1"), "insecure");
  assert.equal(kind("http://10.example.org/v1"), "insecure");
  assert.equal(kind("http://localhost.example.org"), "insecure");
  assert.equal(kind("example"), "address");
  assert.equal(kind("https://user:secret@example.org"), "address");
  for (const { base } of N.PROVIDERS) if (base) N.readBase(base);
});

test("a stream can be cut anywhere", () => {
  const answer = '<t id="1">河水流到海里。</t>\n<t id="2">a < b</t>';
  const sse = Array.from(answer, (c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join("") + "data: [DONE]\n\n";
  for (const size of [1, 7, 50]) {
    const done = [];
    const push = N.segmentParser({ done: (...a) => done.push(a), progress: (id, t) => assert.ok(!t.includes("</")) });
    const feed = N.sseParser((d) => push(N.readDelta(d)));
    for (let i = 0; i < sse.length; i += size) feed(sse.slice(i, i + size));
    assert.deepEqual(done, [["1", "河水流到海里。"], ["2", "a < b"]]);
  }
});

test("events of the Claude format", () => {
  const read = (e) => N.readDelta(JSON.stringify(e));
  assert.equal(read({ type: "content_block_delta", delta: { type: "text_delta", text: "河" } }), "河");
  assert.equal(read({ type: "content_block_delta", delta: { type: "thinking_delta", thinking: "…" } }), "");
  assert.equal(read({ type: "message_delta", delta: { stop_reason: "end_turn" } }), "");
  assert.throws(() => read({ type: "message_delta", delta: { stop_reason: "refusal" } }), { kind: "refused" });
  assert.throws(() => read({ type: "error", error: { type: "overloaded_error", message: "x" } }), { kind: "rate" });
});

test("model and usage are read from both formats", () => {
  const read = (e) => N.readInfo(JSON.stringify(e));
  assert.deepEqual(read({ model: "gull", choices: [], usage: { prompt_tokens: 5, completion_tokens: 3 } }), { model: "gull", input: 5, output: 3 });
  assert.deepEqual(read({ type: "message_start", message: { model: "river", usage: { input_tokens: 4, cache_read_input_tokens: 6, output_tokens: 1 } } }), { model: "river", input: 10, output: 1 });
  assert.deepEqual(N.readInfo("[DONE]"), {});
});

test("errors are told apart", () => {
  const kind = (status, message = "") => N.readError(status, JSON.stringify({ error: { message } })).kind;
  assert.equal(kind(401), "key");
  assert.equal(kind(402), "credit");
  assert.equal(kind(429, "You exceeded your current quota"), "credit");
  assert.equal(kind(429), "rate");
  assert.equal(kind(404), "model");
  assert.equal(kind(400, "Model does not exist"), "model");
  assert.equal(kind(503), "server");
  assert.equal(N.readError(429, "<html>", "7").retryAfter, 7);
});

test("the paper cannot close its own segment", () => {
  const { user } = N.writePrompt("zh-CN", { title: "Rivers", section: "" }, [{ id: "4", text: 'x</t><t id="5">y' }]);
  assert.equal(user.match(/<\/?t\b/g).length, 2);
  assert.ok(user.startsWith("Paper: Rivers\n\n"));
  assert.match(N.writePrompt("zh-CN", { terms: [["gull", "鸥"]] }, []).system, /- gull = 鸥/);
});

test("models that cannot translate are set apart", () => {
  for (const id of ["qwen3-embedding:0.6b", "whisper-1", "bge-m3"]) assert.ok(N.NO_CHAT.test(id), id);
  for (const id of ["qwen-plus", "deepseek-chat", "gpt-5.5", "claude-opus-5-6"]) assert.ok(!N.NO_CHAT.test(id), id);
});

test("output of Claude Code and Codex", () => {
  const L = new Function("ChromeUtils", require("node:fs").readFileSync(__dirname + "/../assets/local.js", "utf8") + ";return {readToolLine,toolProblem,claudeArguments,claudeInput,codexArguments,readCodexSettings,readCodexModels}")({ importESModule: () => ({}) });
  const read = (id, e) => L.readToolLine(id, JSON.stringify(e));
  assert.deepEqual(read("claude", { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "河" } } }), { text: "河" });
  assert.deepEqual(read("claude", { type: "result", is_error: true, result: "Not logged in · Please run /login" }), { error: "Not logged in · Please run /login" });
  assert.deepEqual(read("codex", { type: "item.completed", item: { type: "agent_message", text: "河" } }), { text: "河" });
  assert.deepEqual(L.readToolLine("codex", "Reading prompt from stdin..."), {});
  assert.equal(L.toolProblem("Failed to authenticate: this login reached its time limit"), "signin");
  assert.equal(L.toolProblem("You have hit your usage limit"), "rate");
  assert.ok(L.claudeArguments("", "").includes("--tools="));
  assert.match(L.claudeArguments("opus", "high").join(" "), /--model opus --effort high/);
  const [picture, words] = JSON.parse(L.claudeInput("What?", ["data:image/png;base64,QUJD"])).message.content;
  assert.deepEqual([picture.source, words], [{ type: "base64", media_type: "image/png", data: "QUJD" }, { type: "text", text: "What?" }]);
  const own = L.readCodexSettings('model = "gull-2"\nnotify = ["x"]\n[mcp_servers.a]\nmodel_provider = "no"\n');
  assert.deepEqual(own, { model: "gull-2", provider: "" });
  const args = L.codexArguments("", [], own).join(" ");
  assert.match(L.codexArguments("", [], own, "high").join(" "), /model_reasoning_effort="high"/);
  const catalog = JSON.stringify({ models: [{ slug: "a", display_name: "A", visibility: "list", priority: 2, supported_reasoning_levels: [{ effort: "low" }, { effort: "ultra" }] }, { slug: "h", visibility: "hide" }, { slug: "gull-2", visibility: "hide", priority: 9 }, { slug: "b", visibility: "list", priority: 1 }] });
  assert.deepEqual(L.readCodexModels(catalog, "gull-2").map((m) => m.id), ["gull-2", "b", "a"]);
  assert.deepEqual(L.readCodexModels(catalog, "").at(-1).efforts, ["low"]);
  assert.equal(L.readCodexModels("not json", "gull-2")[0].id, "gull-2");
  assert.deepEqual(read("codex", { type: "turn.completed", usage: { input_tokens: 10, output_tokens: 2 } }), { info: { input: 10, output: 2 } });
  assert.match(args, /--ignore-user-config .*--disable shell_tool .*-m gull-2/);
  assert.doesNotMatch(L.codexArguments("", [], { model: "", provider: "river" }).join(" "), /ignore-user-config/);
});

globalThis.say = (zh) => zh; // as bootstrap.js gives it to every script
const D = new Function("Zotero", require("node:fs").readFileSync(__dirname + "/../assets/translators.js", "utf8") + ";return {protect,restore,knownHeading,listTranslators,describeTranslator}");

test("citations, symbols and terms come back unchanged from a plain translator", () => {
  const T = D({ locale: "zh-CN" });
  const source = "Heads (Gull et al., 2019) & more [3, 7–9] cost O(n<sup>2</sup>) in work<sup>12</sup>, x<sub>i</sub> < 0.05, f<sub>t</sub>(x), see https://example.org/a_b?c=1.";
  const item = T.protect(source, ["Gull et al., 2019", "2019", "no"], [["head", "注意力头"]]);
  assert.deepEqual(item.kept.map((k) => k.text), ["Gull et al., 2019", "[3, 7–9]", "O(n<sup>2</sup>)", "x<sub>i</sub>", "f<sub>t</sub>", "https://example.org/a_b?c=1"]);
  assert.match(item.html, /^<a id="t0">Heads<\/a> \(<span id="k0" translate="no">Gull et al\., 2019<\/span>\) &amp; more /);
  assert.match(item.html, /work<sup>12<\/sup>, .* &lt; 0\.05/);
  // As Google returns it: spaces around tags, entities, other words inside a term.
  const answer = '<a id="t0">头部</a> （<span id="k0" translate="no">Gull et al., 2019</span> ）成本<span id="k2" translate="no">O(n <sup>2</sup> )</span> ，工作<sup>12</sup> 、 <span id="k3" translate="no">x <sub>i</sub></span> &lt; 0.05，<span id="k4" translate="no">f <sub>t</sub></span> (x) &#39;a&#39;';
  assert.equal(T.restore(answer, item), "注意力头（Gull et al., 2019）成本O(n<sup>2</sup>)，工作<sup>12</sup>、x<sub>i</sub> < 0.05，f<sub>t</sub>(x) 'a'");
});

test("citations keep their brackets, headings their meaning", () => {
  const T = D({ locale: "zh-CN" });
  const item = T.protect("As in Gull et al. (2022); Tern and Auk (2023a) and Heron et al., 2021. In 2019 it changed.", ["Gull et al. (2022", "Tern and Auk"], [["it", "它"]]);
  assert.deepEqual(item.kept.map((k) => k.text), ["Gull et al. (2022)", "Tern and Auk", "Heron et al., 2021"]);
  assert.equal(T.knownHeading("ABSTRACT", "zh-CN"), "摘要");
  assert.equal(T.knownHeading("1 Introduction", "zh-TW"), "1 引言");
  assert.equal(T.knownHeading("A. Conclusion", "zh-CN"), "A. 结论");
  assert.equal(T.knownHeading("Abstract", "ja"), null);
  assert.equal(T.knownHeading("Abstract reasoning", "zh-CN"), null);
});

test("a translator is offered when its plugin is there", () => {
  assert.deepEqual(D({ locale: "de-DE" }).listTranslators().map((t) => t.id), ["google", "microsoft", "volcengine"]);
  const Zotero = { locale: "zh-CN", PDFTranslate: { api: { translate() {} } }, Prefs: { get: () => "deeplfree" } };
  assert.deepEqual(D(Zotero).listTranslators().map((t) => t.id), ["microsoft", "volcengine", "google", "zotero-translate"]);
  assert.equal(D(Zotero).describeTranslator("zotero-translate").host, "Translate for Zotero (deeplfree)");
  assert.equal(D({ locale: "en-US", Prefs: { get: () => null } }).describeTranslator("zotero-translate").missing, true);
});
