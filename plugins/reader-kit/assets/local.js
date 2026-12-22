"use strict";
// Claude Code and Codex, as they are installed and signed in on this computer.
// Finding and starting them follows Zusia by Andrea Porcelli (MIT License, see
// licenses/zusia.txt). They get a prompt and return text. They cannot use tools.
var TOOLS = {
  claude: { name: "Claude Code", company: "Anthropic", command: "claude", signIn: "claude auth login", npm: ["node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"] },
  codex: { name: "Codex", company: "OpenAI", command: "codex", signIn: "codex login", npm: ["node_modules", "@openai", "codex", "bin", "codex.js"] },
};
// Claude Code takes short names for its newest models.
const CLAUDE_MODELS = [
  { id: "", name: "", note: "" },
  { id: "opus", name: "Opus", note: "" },
  { id: "sonnet", name: "Sonnet", note: "" },
  { id: "haiku", name: "Haiku", note: "" },
  { id: "fable", name: "Fable", note: "" },
].map((m) => ({ ...m, efforts: ["low", "medium", "high", "xhigh", "max"], usualEffort: "" }));
const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");

class ToolError extends Error {
  constructor(kind, detail = "") {
    super(detail || kind);
    Object.assign(this, { kind, detail });
  }
}

const join = (...parts) => PathUtils.join(...parts);
const homeOf = (env) => (Zotero.isWin ? env.USERPROFILE || env.HOME : env.HOME || env.USERPROFILE) || "";

// An app started from the Dock knows neither the folders of the shell nor its proxy.
async function environment() {
  const env = Subprocess.getEnvironment();
  const home = homeOf(env);
  const folders = Zotero.isWin
    ? [join(home, ".local", "bin"), join(home, "AppData", "Local", "Programs", "OpenAI", "Codex", "bin"), join(home, "AppData", "Roaming", "npm")]
    : ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", ...[[".local", "bin"], [".claude", "local"], [".npm-global", "bin"], [".bun", "bin"], [".volta", "bin"], ["bin"]].map((p) => join(home, ...p))];
  if (!Zotero.isWin) {
    const nvm = join(home, ".nvm", "versions", "node");
    for (const dir of await IOUtils.getChildren(nvm).catch(() => [])) folders.push(join(dir, "bin"));
  }
  const name = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  const own = env[name] || "";
  delete env[name];
  const separator = Zotero.isWin ? ";" : ":";
  env.PATH = [...folders, ...own.split(separator)].filter(Boolean).join(separator);
  if (!Object.keys(env).some((k) => /^https?_proxy$/i.test(k))) {
    const proxy = await systemProxy().catch(() => null);
    if (proxy) Object.assign(env, { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, NO_PROXY: "localhost,127.0.0.1,::1" });
  }
  // Set by a Claude Code that started Zotero. They would confuse a new one.
  for (const key of Object.keys(env)) if (/^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_)/.test(key)) delete env[key];
  return env;
}

function systemProxy() {
  const service = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService);
  const channel = Services.io.newChannelFromURI(Services.io.newURI("https://api.openai.com/"), null, Services.scriptSecurityManager.getSystemPrincipal(), null, Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL, Ci.nsIContentPolicy.TYPE_OTHER);
  return new Promise((resolve) =>
    service.asyncResolve(channel, 0, {
      QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyCallback"]),
      onProxyAvailable: (request, c, info) => resolve(info && /^https?$/.test(info.type) ? `http://${info.host}:${info.port}` : null),
    }),
  );
}

// npm installs Codex as a script that starts the real program. Started from here,
// that program can also be stopped, which the script does not pass on in time.
async function nativeCodex(path) {
  const file = Zotero.File.pathToFile(path);
  file.normalize(); // follows the link in the bin folder
  let root = PathUtils.parent(PathUtils.parent(file.path));
  if (/\.cmd$/i.test(path)) root = join(PathUtils.parent(path), "node_modules", "@openai", "codex");
  const children = (dir) => IOUtils.getChildren(dir).catch(() => []);
  const packages = [root, ...(await children(join(root, "node_modules", "@openai"))), ...(await children(PathUtils.parent(root)))];
  for (const dir of packages)
    for (const target of await children(join(dir, "vendor")))
      for (const folder of ["bin", "codex"]) {
        const program = join(target, folder, Zotero.isWin ? "codex.exe" : "codex");
        if (await IOUtils.exists(program)) return program;
      }
  return null;
}

// Where a tool is, or a ToolError "missing".
async function findTool(id, env) {
  const tool = TOOLS[id];
  const names = Zotero.isWin ? [tool.command + ".exe", tool.command + ".cmd"] : [tool.command];
  for (const name of names) {
    const path = await Subprocess.pathSearch(name, env).catch(() => null);
    if (!path) continue;
    if (id === "codex") {
      const program = await nativeCodex(path).catch(() => null);
      if (program) return program;
    }
    if (!/\.cmd$/i.test(path)) return path;
    // cmd.exe would read the arguments again, so start what the npm file starts.
    const target = join(PathUtils.parent(path), ...tool.npm);
    if (await IOUtils.exists(target)) return target;
  }
  throw new ToolError("missing");
}

// The start script of Codex is killed as a direct child of Zotero on macOS, but
// not as a child of a shell. The shell passes a stop on to it.
const GUARD = 'exec 3<&0; "$0" "$@" <&3 & pid=$!; trap "kill $pid" TERM INT; wait $pid; code=$?; trap - TERM INT; wait $pid 2>/dev/null; exit $code';

// What to start for a file: a program itself, a script with its interpreter.
async function interpreterOf(path, env) {
  const head = await IOUtils.read(path, { maxBytes: 200 }).then((b) => new TextDecoder("latin1").decode(b), () => "");
  const line = head.startsWith("#!") ? head.slice(2).split("\n")[0].trim().split(/\s+/) : [];
  if (/\.m?js$/i.test(path) && !line.length) line.push("env", "node");
  if (!line.length) return [path];
  if (!/(^|\/)env$/.test(line[0])) return [...line, path];
  const [name, ...rest] = line.slice(1).filter((w) => w !== "-S");
  const program = await Subprocess.pathSearch(Zotero.isWin ? name + ".exe" : name, { ...env, PATH: PathUtils.parent(path) + (Zotero.isWin ? ";" : ":") + env.PATH }).catch(() => {
    throw new ToolError("missing", name);
  });
  return [program, ...rest, path];
}

// Runs a command and returns { stdout, stderr, exitCode }. `job` gets a cancel function.
async function runCommand(path, args, env, { input = "", onLine, job = {}, limit = 0 } = {}) {
  let [command, ...before] = await interpreterOf(path, env);
  args = [...before, ...args];
  if (before.length && !Zotero.isWin) {
    args = ["-c", GUARD, command, ...args];
    command = "/bin/sh";
  }
  // An npm tool starts with "env node", and its node is in the same folder.
  const child = { ...env, PATH: PathUtils.parent(path) + (Zotero.isWin ? ";" : ":") + env.PATH };
  const proc = await Subprocess.call({ command, arguments: args, environment: child, workdir: PathUtils.tempDir, stderr: "pipe" });
  let stopped = "";
  const stop = (why) => {
    stopped ||= why;
    proc.kill(500);
  };
  job.cancel = () => stop("cancelled");
  let timer;
  const alive = () => {
    clearTimeout(timer);
    if (limit) timer = setTimeout(() => stop("timeout"), limit);
  };
  alive();
  const read = async (pipe, onText) => {
    let all = "";
    for (let text = await pipe.readString(); text; text = await pipe.readString()) {
      all += text;
      alive();
      onText?.(text);
    }
    return all;
  };
  let rest = "";
  const lines = (text) => {
    const list = (rest + text).split("\n");
    rest = list.pop();
    for (const line of list) onLine?.(line);
  };
  const write = async () => {
    if (input) await proc.stdin.write(input);
    await proc.stdin.close();
  };
  try {
    // A tool that ends early closes the pipe. Its exit code says more than that error.
    const [stdout, stderr] = await Promise.all([read(proc.stdout, onLine && lines), read(proc.stderr), write().catch(() => {})]);
    if (rest) onLine?.(rest);
    const { exitCode } = await proc.wait();
    if (stopped) throw new ToolError(stopped);
    return { stdout, stderr, exitCode };
  } finally {
    clearTimeout(timer);
  }
}

// [{ id, name, note, efforts, usualEffort }] of a tool, the user's own choice first.
async function toolModels(id) {
  if (id === "claude") return CLAUDE_MODELS;
  const env = await environment();
  const path = await findTool(id, env);
  const { stdout } = await runCommand(path, ["debug", "models"], env, { limit: 10000 });
  const { model } = await codexSettings(env);
  return readCodexModels(stdout, model);
}

function readCodexModels(json, own) {
  let list = [];
  try {
    list = JSON.parse(json).models || [];
  } catch (e) {}
  const models = list
    .filter((m) => m.slug && (m.visibility === "list" || m.slug === own))
    .sort((a, b) => (b.slug === own) - (a.slug === own) || (a.priority ?? 99) - (b.priority ?? 99))
    .map((m) => ({ id: m.slug, name: m.display_name || m.slug, note: m.description || "", efforts: (m.supported_reasoning_levels || []).map((l) => l.effort).filter((e) => /^(low|medium|high|xhigh|max)$/.test(e)), usualEffort: m.default_reasoning_level || "", own: m.slug === own }));
  // An older Codex cannot list its models. It still has a usual one.
  return models.length ? models : [{ id: own, name: own, note: "", efforts: ["low", "medium", "high"], usualEffort: "", own: true }];
}

// inspectTool() and toolModels() together, remembered for a minute.
const known = new Map();
function toolState(id) {
  const old = known.get(id);
  if (old && Date.now() - old.at < 60000) return old.state;
  const state = Promise.all([inspectTool(id), toolModels(id)]).then(
    ([{ version, signedIn, path }, models]) => ({ installed: true, version, signedIn, path, models }),
    () => ({ installed: false, version: "", signedIn: false, path: "", models: [] }),
  );
  known.set(id, { at: Date.now(), state });
  return state;
}

// { path, version, signedIn } of an installed tool. Throws a ToolError "missing".
// After signing in, for example.
function forgetTools() {
  known.clear();
}

async function inspectTool(id) {
  const env = await environment();
  const path = await findTool(id, env);
  const run = (args) => runCommand(path, args, env, { limit: 15000 }).catch(() => ({ stdout: "", stderr: "", exitCode: 1 }));
  const [version, status] = await Promise.all([run(["--version"]), run(id === "claude" ? ["auth", "status"] : ["login", "status"])]);
  let signedIn = null; // unknown
  if (id === "claude") {
    try {
      signedIn = !!JSON.parse(status.stdout).loggedIn;
    } catch (e) {}
  } else if (/logged in/i.test(status.stdout + status.stderr)) signedIn = status.exitCode === 0 && !/not logged in/i.test(status.stdout + status.stderr);
  return { path, version: version.stdout.match(/\d+(?:\.\d+)+/)?.[0] || "", signedIn };
}

// Everything about the paper goes in through standard input. Arguments can be
// seen by other users of the computer, and their length is limited.
function claudeArguments(model, effort) {
  return [
    "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    // No tools, servers or saved sessions: the text of a paper must not start anything.
    "--tools=", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands",
    // The user's settings stay, because the proxy or another provider can be in there.
    "--setting-sources=user", "--settings", JSON.stringify({ disableAllHooks: true }),
    ...(model ? ["--model", model] : []),
    ...(effort ? ["--effort", effort] : []),
    "--system-prompt", "Follow the instructions at the beginning of the message. Answer directly. You have no tools.",
  ];
}

// One message with the images in it, as Claude Code reads it.
function claudeInput(text, images) {
  const pictures = images.map((url) => ({ type: "image", source: { type: "base64", media_type: url.slice(5, url.indexOf(";")), data: url.split(",")[1] } }));
  return JSON.stringify({ type: "user", message: { role: "user", content: [...pictures, { type: "text", text }] } }) + "\n";
}

// Codex can run commands and read files even in its read-only sandbox, and the
// text of a paper could ask it to. Without these parts every such call fails.
const CODEX_OFF = ["shell_tool", "unified_exec", "code_mode_host", "apps", "plugins", "browser_use", "browser_use_external", "computer_use", "multi_agent", "image_generation", "hooks", "tool_suggest"];

function codexArguments(model, images, { model: usual, provider }, effort) {
  return [
    "exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral",
    // The user's settings bring servers with tools of their own. They are only
    // needed when they name another provider.
    ...(provider ? ["-c", "notify=[]"] : ["--ignore-user-config", "--ignore-rules"]),
    ...CODEX_OFF.flatMap((name) => ["--disable", name]),
    "-c", 'approval_policy="never"', "-c", 'web_search="disabled"', "-c", `model_reasoning_effort="${effort || "low"}"`,
    ...(model || usual ? ["-m", model || usual] : []),
    ...images.map((path) => "--image=" + path),
    "-",
  ];
}

// The model and the provider that the user has set for Codex.
function readCodexSettings(toml) {
  const top = toml.split(/^\s*\[/m)[0];
  const read = (name) => top.match(new RegExp(`^\\s*${name}\\s*=\\s*["']([^"']+)["']`, "m"))?.[1] || "";
  const provider = read("model_provider");
  return { model: read("model"), provider: provider === "openai" ? "" : provider };
}

// The text in one line of output, or an error message of the tool.
function readToolLine(id, line) {
  let e;
  try {
    e = JSON.parse(line);
  } catch (x) {
    return {};
  }
  if (id === "claude") {
    const delta = e?.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta;
    if (delta?.type === "text_delta") return { text: delta.text };
    if (e?.type === "result" && e.is_error) return { error: String(e.result || (e.errors || []).join(" ") || "error") };
    if (e?.type === "stream_event" && e.event?.delta?.stop_reason === "refusal") return { error: "refusal" };
    if (e?.type === "system" && e.model) return { info: { model: e.model } };
    if (e?.type === "result" && e.usage) return { info: usageOf(e.usage) };
    return {};
  }
  if (e?.type === "item.completed" && e.item?.type === "agent_message") return { text: e.item.text };
  if (e?.type === "turn.failed") return { error: String(e.error?.message || "failed") };
  if (e?.type === "error") return { error: String(e.message || "error") };
  if (e?.type === "turn.completed" && e.usage) return { info: usageOf(e.usage) };
  return {};
}

const usageOf = (u) => ({ input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0 });

const codexSettings = async (env) => readCodexSettings(await IOUtils.readUTF8(join(env.CODEX_HOME || join(homeOf(env), ".codex"), "config.toml")).catch(() => ""));

function toolProblem(message) {
  if (/not logged in|\/login|auth login|failed to authenticate|log ?in again|invalid api key|unauthori[sz]ed|401|authentication/i.test(message)) return "signin";
  if (/usage limit|rate.?limit|quota|limit reached|429/i.test(message)) return "rate";
  if (/refusal/.test(message)) return "refused";
  if (/model.*(not (found|exist|supported)|invalid)|unknown model/i.test(message)) return "model";
  if (/network|connect|ENOTFOUND|ECONN|timed? ?out|stream disconnected/i.test(message)) return "network";
  return "other";
}

// Sends a prompt and reports the answer as it arrives. `images` are data URLs.
async function askTool({ tool: id, model, effort }, { system, user, images = [] }, onText, job = {}) {
  const env = await environment();
  const path = await findTool(id, env);
  const files = [];
  try {
    // Codex wants files.
    for (const url of id === "codex" ? images : []) {
      const file = await IOUtils.createUniqueFile(PathUtils.tempDir, "reader-kit.png", 0o600);
      await IOUtils.write(file, Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0)));
      files.push(file);
    }
    let error = "";
    let answered = false;
    const onLine = (line) => {
      const found = readToolLine(id, line);
      if (found.error) error = found.error;
      if (found.info) job.info = { ...job.info, ...found.info };
      if (!found.text) return;
      answered = true;
      onText(found.text);
    };
    const args = id === "claude" ? claudeArguments(model, effort) : codexArguments(model, files, await codexSettings(env), effort);
    const words = system + "\n\nAnswer directly. Do not run commands and do not read files.\n\n---\n\n" + user;
    const input = id === "claude" ? claudeInput(words, images) : words;
    const { stderr, exitCode } = await runCommand(path, args, env, { input, onLine, job, limit: 180000 });
    if (error || (exitCode !== 0 && !answered)) {
      const message = (error || stderr.trim().split("\n").at(-1) || "exit code " + exitCode).slice(0, 240);
      throw new ToolError(toolProblem(message), message);
    }
  } finally {
    for (const file of files) await IOUtils.remove(file).catch(() => {});
  }
}
