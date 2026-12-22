"use strict";
// The chosen translation service. Everything but the key is in the preferences.
function createConfig({ branch, services, translators, store }) {
  const get = (name) => Zotero.Prefs.get(branch + name, true);
  const set = (name, value) => Zotero.Prefs.set(branch + name, value, true);

  function readAll() {
    try {
      return JSON.parse(get("services") || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  const providerOf = (id) => services.PROVIDERS.find((p) => p.id === id);

  // { id, name, base, format, model, models } of one service, without the key.
  function describe(id) {
    const provider = providerOf(id);
    if (!provider) return null;
    const saved = readAll()[id] || {};
    const base = saved.base || provider.base;
    const name = provider.name || base.replace(/^https?:\/\//, "").split("/")[0];
    return { id, name, base, format: saved.format || provider.format || "openai", model: saved.model || "", models: saved.models || [], effort: saved.effort || "", needsKey: !provider.local && !provider.tool && id !== "custom", tool: provider.tool, prefer: provider.prefer };
  }

  function update(id, changes) {
    const all = readAll();
    all[id] = { ...all[id], ...changes };
    set("services", JSON.stringify(all));
  }

  // The service with its key, or null as long as something is missing.
  async function readService(id = get("service")) {
    const service = describe(id);
    if (service?.tool) return service;
    if (!service?.base || !service.model) return null;
    const key = await store.readKey(service.id);
    return key || !service.needsKey ? { ...service, key } : null;
  }

  // How paragraphs are translated: a translator without a key, or "model" for
  // the service above. Without a choice, a service that was set up is used.
  const readWay = () => get("translateWith") || (get("service") ? "model" : "google");

  async function readTranslator() {
    const way = readWay();
    return way === "model" ? readService() : translators.describeTranslator(way);
  }

  // [{ id, name, on }] for menus.
  function listWays() {
    const way = readWay();
    const service = get("service") && describe(get("service"));
    const model = Zotero.locale.startsWith("zh") ? "大模型" : "A language model";
    const list = [...translators.listTranslators(), { id: "model", name: service ? `${model} (${[service.name, service.model].filter(Boolean).join(" · ")})` : model }];
    if (!list.some((w) => w.id === way)) list.push({ id: way, name: translators.describeTranslator(way).name });
    return list.map((w) => ({ ...w, on: w.id === way }));
  }

  function readLanguage() {
    const language = get("language");
    if (Object.hasOwn(services.LANGUAGES, language)) return language;
    const own = Zotero.locale;
    return Object.keys(services.LANGUAGES).find((l) => l !== "en" && (l === own || l === own.split("-")[0])) || "zh-CN";
  }

  // Size of the translation compared with the text, in percent.
  const readSize = () => Math.min(140, Math.max(70, get("translationSize") || 96)) / 100;

  // Loads the models and translates one sentence. Returns what was found.
  async function check(id) {
    const service = { ...describe(id), key: await store.readKey(id) };
    let models = [];
    let other = [];
    let listError = null;
    try {
      [models, other] = await services.listModels(service);
      update(id, { models });
    } catch (e) {
      // Some services have no list. The key and the address must be right anyway.
      if (/^(address|insecure|key|credit|network|timeout)$/.test(e.kind)) throw e;
      listError = e;
    }
    if (!service.model && !service.tool) {
      service.model = models.find((m) => service.prefer?.test(m)) || models[0] || "";
      if (!service.model) return { models, other, listError, model: "" };
      update(id, { model: service.model });
    }
    const start = Date.now();
    let answer = "";
    const prompt = services.writePrompt(readLanguage(), {}, [{ id: "1", text: "The river runs to the sea." }]);
    await services.streamText(service, prompt, services.segmentParser({ done: (n, t) => (answer = t) }));
    return { models, other, model: service.model, answer, ms: Date.now() - start };
  }

  return { get, set, describe, update, readService, readTranslator, listWays, readLanguage, readSize, check };
}
