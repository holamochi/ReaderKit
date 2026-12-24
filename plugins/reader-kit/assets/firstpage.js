"use strict";
// What the first page of a paper says about it, read on this computer: title,
// authors, institution, where it came out, year, DOI and abstract. It is for
// files that Zotero has no entry for. Many of them are anonymous review copies,
// which no service can recognise.
//
// `paragraphs` come from paper.js, `words` from Zotero's own recogniser, each as
// [xMin, yMin, xMax, yMax, size, spaceAfter, baseline, …, text] seen from the top.
const NOTICE = /^(under review|published as|accepted|submitted|to appear|preprint|draft|manuscript|anonymous|paper under|article\b|research( article)?\b|review( article)?\b|original|open access|letters?\b|resource\b|check for updates|contents lists|journal homepage|doi\b|arxiv\b|https?:|www\.|\d+$|vol\.|copyright|©)/i;
const ABSTRACT = /^(?:\d+\s+)?(abstract|a b s t r a c t|summary|摘\s*要|内容提要)(?=[\W\d]|$)\s*\d{0,4}\s*[|.:：—–-]*\s*/i;
const SECTION = /^(?:\d+|[IVX]+)[.\s]\s*[A-Z\u4e00-\u9fff]|^(introduction|引言|keywords?|index terms|关键词)\b/i;
const ORGANISATION = /\b(universit|institut|laborator|labs?\b|college|school|academy|hospital|research|department|dept|faculty|centre|center|polytechnic|corporation|company|inc\b|ltd|group|team|foundation|google|deepmind|microsoft|meta\b|openai|nvidia|amazon|alibaba|tencent|baidu|bytedance|huawei|carnegie|hopkins|stanford|princeton|harvard|cornell|berkeley|tsinghua|peking|csail)|大学|学院|研究|实验室|公司|医院/i;
const PLACES = /\b(USA|China|UK|Germany|France|Canada|Japan|Korea|Singapore|Switzerland|Australia|India|Israel|Hong Kong|Beijing|Shanghai|Shenzhen|Hangzhou|Cambridge|London|New York|Seattle)\b/;
const NOT_A_NAME = /\b(and|the|of|for|with|in|on|at|to|from|by|equal|contribution|corresponding|author|authors|email|student|member|senior|fellow|ieee|abstract|figure|table|version|preprint|license|rights|reserved|conference|proceedings|journal|published|online|received|accepted|available|project|page|code|dataset|model|models|language|learning|network|networks|neural|deep|large|sciences?|engineering|survey|technology|medicine|biology|physics|mathematics|statistics|informatics|programs?|systems?|intelligence|artificial|computer|information|studies|leaderboard|contents|introduction)\b/i;
const PARTICLE = "(?:van|von|de|der|den|del|della|di|da|dos|du|la|le|el|al|bin|ibn|ten|ter|st\\.)";
const NAME = new RegExp(`^(?:\\p{Lu}[\\p{L}\\p{M}'’‐-]*\\.?(?:-\\p{Lu}\\.)?\\s+)(?:(?:\\p{Lu}[\\p{L}\\p{M}'’‐-]*\\.?|${PARTICLE})\\s+){0,4}\\p{Lu}[\\p{L}\\p{M}'’‐-]*\\.?(?:\\s+(?:Jr|Sr|II|III)\\.?)?$`, "u");
const TITLES = /^(ieee|acm|(?:(?:senior|student|life|graduate student) )?(?:member|fellow)|ph\.?\s?d\.?|m\.?d\.?|msc|bsc|jr\.?|professor|dr\.?)$/i;
// The larger body is the one to name: a university before its school.
const RANKS = [/universit|institute of technology|polytechnic|\bETH\b|\bEPFL\b|\bMIT\b|\bUC\b|大学/i, /institut|academy|laborator|\blabs?\b|corporation|company|\binc\b|\bltd\b|google|deepmind|microsoft|\bmeta\b|facebook|openai|nvidia|amazon|\bAWS\b|alibaba|tencent|baidu|bytedance|huawei|\bIBM\b|hospital|foundation|研究|实验室|公司|医院/i, /research|centre|center|college|school|academy|department|faculty|学院/i];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MEETINGS = "NeurIPS|NIPS|ICML|ICLR|CVPR|ICCV|ECCV|WACV|AAAI|IJCAI|ACL|EMNLP|NAACL|EACL|COLING|COLM|KDD|SIGIR|WSDM|CIKM|ICDM|ICDE|SIGMOD|VLDB|INTERSPEECH|ICASSP|ICRA|IROS|CoRL|RSS|AISTATS|UAI|MICCAI|SIGGRAPH|CHI|UIST|CSCW|USENIX|CCS|NDSS|ISMB|RECOMB|MLSys|TMLR";

const withoutTags = (s) => s.replace(/<[^>]+>/g, "");
const tidy = (s) => s.replace(/\s+/g, " ").trim();

// The lines of a page with the spaces that can be seen between the words. What is
// far apart, such as the names of authors beside each other, is a line of its own.
function linesOf(words) {
  const lines = [];
  for (const word of words) {
    const text = word.at(-1);
    if (typeof text !== "string" || !text.trim()) continue;
    const [x, top, right, bottom, size, , baseline, rotation] = word;
    const line = lines.findLast((l) => l.rotation === rotation && Math.abs(l.baseline - baseline) < Math.max(1.5, size * 0.12) && x > l.right - size && x - l.right < size * 1.05);
    const piece = { x, right, size, text };
    if (!line) lines.push({ baseline, rotation, top, bottom, x, right, size, pieces: [piece] });
    else {
      line.pieces.push(piece);
      Object.assign(line, { right: Math.max(line.right, right), top: Math.min(line.top, top), bottom: Math.max(line.bottom, bottom), size: Math.max(line.size, size) });
    }
  }
  for (const line of lines) {
    const small = line.pieces.some((p) => p.size < line.size * 0.86 && p.size > line.size * 0.6 && /^\p{Lu}+[^\p{Ll}]*$/u.test(p.text));
    line.text = "";
    line.pieces.forEach((p, i) => {
      const last = line.pieces[i - 1];
      if (last && p.x - last.right > line.size * 0.14) line.text += " ";
      // Small capitals are lower case letters in another dress.
      line.text += small && p.size < line.size * 0.86 ? p.text.toLowerCase() : p.text;
    });
    line.text = tidy(line.text);
  }
  return lines;
}

const COMMON = new Set("a an the of for and or in on at to by with from as is are be not all you we it its via using towards toward need can do does how what why when which that this into over under more than beyond between without within new based large small deep".split(" "));
// Some files have words in capitals without the spaces between them. The words
// that stand in the text of the paper show where the spaces belong.
function splitWords(text, known) {
  const isWord = (s) => known.has(s) || COMMON.has(s);
  return text.replace(/\p{L}{9,}/gu, (run) => {
    const low = run.toLowerCase();
    if (isWord(low)) return run;
    // The way with the fewest words.
    const best = [[]];
    for (let end = 1; end <= low.length; end++) {
      for (let start = Math.max(0, end - 22); start < end; start++) {
        if (!best[start] || !isWord(low.slice(start, end)) || (best[end] && best[end].length <= best[start].length + 1)) continue;
        best[end] = [...best[start], run.slice(start, end)];
      }
    }
    return best[low.length]?.join(" ") || run;
  });
}

// The largest letters in the upper part of the page.
function titleFromLines(lines, height) {
  const upright = lines.filter((l) => !l.rotation && l.top < height * 0.62 && /\p{L}{2}/u.test(l.text));
  const usable = upright.filter((l) => l.text.length > 3 && !NOTICE.test(l.text));
  const sizes = [...new Set(usable.map((l) => Math.round(l.size * 2) / 2))].sort((a, b) => b - a);
  for (const size of sizes) {
    const mine = usable.filter((l) => Math.abs(l.size - size) <= size * 0.06);
    // Lines that follow each other. A logo or a drop cap has none.
    const block = [];
    for (const line of mine) {
      const last = block.at(-1);
      if (last && line.top - last.bottom > size * 1.6) break;
      block.push(line);
    }
    const text = joinLines(block.map((l) => l.text));
    if (text.length >= 12 && text.split(" ").length >= 2) return { text, bottom: Math.max(...block.map((l) => l.bottom)), top: block[0].top };
  }
  return null;
}
function joinLines(list) {
  let text = "";
  for (const line of list) text = /\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line) ? text.slice(0, -1) + line : text ? text + " " + line : line;
  return tidy(text);
}

function namesIn(text) {
  const marked = text.replace(/<sup>[^<]*<\/sup>/g, "\u0001").replace(/<[^>]+>/g, "");
  const parts = marked
    .replace(/^\s*(by|authors?:)\s+/i, "")
    .replace(/\S+@\S+|\{[^}]*\}/g, "\u0001")
    .split(/[,，、;；|·•\u0001\n]+|\s+(?:and|&)\s+|\s{3,}/)
    .map((s) => tidy(s.replace(/^[\s\d∗*†‡§¶#⋆♠♣♦♥✉\u2709()[\]]+|[\s\d∗*†‡§¶#⋆♠♣♦♥✉\u2709()[\]]+$/g, "").replace(/^(and|&)\s+/i, "")))
    .filter((s) => s.length > 1 && !TITLES.test(s));
  // "UC Berkeley" is a place, "XINYI HOU" is a name.
  const isMixed = (s) => /\p{Lu}{2}/u.test(s) && /\p{Ll}/u.test(s) && s.split(" ").some((w) => /^\p{Lu}{2,}$/u.test(w));
  const names = parts.filter((s) => !isMixed(s)).filter((s) => (/^[\u4e00-\u9fff]{2,4}$/.test(s) && !ORGANISATION.test(s)) || (s.length < 42 && !/^A \p{L}+$/u.test(s) && NAME.test(s) && !ORGANISATION.test(s) && !NOT_A_NAME.test(s) && !PLACES.test(s)));
  // "Ann Gull, University of Coast, Norway" has one name and no other people.
  const people = parts.filter((s) => !ORGANISATION.test(s) && !PLACES.test(s) && !NOT_A_NAME.test(s)).length;
  return names.length && names.length >= people * 0.6 ? names : [];
}

// The institution in a list such as "1 School of Birds, University of Coast, Norway".
function organisationIn(text) {
  const plain = text.replace(/<su[bp]>[^<]*<\/su[bp]>/g, "\n").replace(/<[^>]+>/g, "").replace(/https?:\S+|\S+@\S+|\{[^}]*\}/g, "\n");
  for (const part of plain.split(/[\n;；•∗*†‡§|]+/)) {
    const pieces = part.split(/[,，]\s*|\s{3,}/).map((s) => tidy(s.replace(/^[\d\s()]+/, ""))).filter((s) => s.length > 2 && s.length < 90 && !/^(the )?(university|institute|school|college|department|laborator(y|ies)|research|academy|cent(er|re)|company)$/i.test(s));
    for (const rank of RANKS) {
      const found = pieces.find((s) => rank.test(s) && !/^(abstract|keywords|work done|equal|correspond|project|code|permission|published|proceedings)/i.test(s));
      if (found) return found.replace(/\s*\([A-Z]{2,8}\)$/, "").replace(/[.\s]+$/, "");
    }
  }
  return "";
}

const pad = (n) => String(n).padStart(2, "0");
function dateIn(text) {
  const month = (word) => MONTHS[word.slice(0, 3).toLowerCase()];
  let m = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+((?:19|20)\d\d)\b/i);
  if (m) return `${m[3]}-${pad(month(m[2]))}-${pad(m[1])}`;
  m = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+((?:19|20)\d\d)\b/i);
  return m ? `${m[3]}-${pad(month(m[1]))}-${pad(m[2])}` : "";
}

// -> { title, authors, anonymous, affiliation, venue, review, date, DOI, abstract }
function readFirstPage({ paragraphs, words = [], height = 800, created = "", metaTitle = "", capitalize = (s) => s }) {
  const result = { title: "", authors: [], anonymous: false, affiliation: "", venue: "", review: false, date: "", DOI: "", abstract: "" };
  const page = paragraphs.filter((p) => p.page === 0).map((p) => ({ ...p, plain: tidy(withoutTags(p.text)) }));
  const lines = linesOf(words);
  // The number of arXiv runs up the margin and comes in pieces.
  const raw = words.map((w) => w.at(-1)).join(" ");
  const stamp = raw.match(/arXiv\s*:\s*(\d{4})\s*\.\s*(\d{4,5})\s*(?:v\s*\d+)?(?:\s*\[[^\]]{0,30}\])?\s*(\d{1,2}\s+[A-Z][a-z]{2}\s+\d{4})?/i);
  const whole = lines.map((l) => l.text).join("\n");

  // ---- title ----
  const found = titleFromLines(lines, height);
  const heading = page.find((p) => p.heading && p.plain.length > 11 && !NOTICE.test(p.plain) && !ABSTRACT.test(p.plain) && !SECTION.test(p.plain));
  const squeeze = (s) => s.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  const isLess = heading && found && heading.plain.split(" ").length > 3 && found.text.split(" ").length < 4;
  let title = (isLess ? "" : found?.text) || heading?.plain || "";
  const meta = tidy(metaTitle);
  if (meta.length > 11 && title && squeeze(meta).startsWith(squeeze(title).slice(0, 24)) && !/\.(docx?|tex|pdf)$/i.test(meta)) title = meta;
  if (heading && squeeze(heading.plain) === squeeze(title) && !/\S{24,}/.test(heading.plain) && /\p{Ll}/u.test(heading.plain)) title = heading.plain;
  // The last line may be set in smaller letters.
  if (heading && title && squeeze(heading.plain).startsWith(squeeze(title)) && (squeeze(heading.plain) !== squeeze(title) || (/-/.test(title) && !/-/.test(heading.plain)))) title = heading.plain;
  const known = new Set((paragraphs.filter((p) => !p.heading).map((p) => withoutTags(p.text)).join(" ").toLowerCase().match(/\p{L}+/gu) || []).filter((w) => w.length > 2 && w.length < 20));
  title = splitWords(title.replace(/[\s∗*†‡]+$/, ""), known);
  if (title && (title.match(/\p{Lu}/gu) || []).length > title.replace(/[^\p{L}]/gu, "").length * 0.6) title = capitalize(title);
  result.title = title;

  // ---- what stands between the title and the text ----
  const start = Math.max(0, page.findIndex((p) => title && squeeze(p.plain).includes(squeeze(title).slice(0, 30))));
  let end = page.findIndex((p, i) => i > start && (ABSTRACT.test(p.plain) || SECTION.test(p.plain) || p.plain.length > 700));
  if (end < 0) end = Math.min(page.length, start + 9);
  const between = page.slice(start + 1, end);
  let place = "";
  const written = new Set();
  for (const p of between) for (const n of namesIn(p.text)) written.add(n);
  // The same from the layout, where names may stand beside each other.
  const placed = new Set();
  if (found && !isLess) {
    const body = lines.filter((l) => !l.rotation && l.top > found.bottom - 2);
    const stop = Math.min(height * 0.7, ...body.filter((l) => ABSTRACT.test(l.text) || SECTION.test(l.text) || (l.right - l.x > 230 && l.text.split(" ").length > 11 && !/[,;]/.test(l.text.slice(0, 40)))).map((l) => l.top));
    const cells = body.filter((l) => l.top < stop - 1 && l.size > 7.5 && !squeeze(title).includes(squeeze(l.text))).sort((a, b) => (Math.abs(a.baseline - b.baseline) < 3 ? a.x - b.x : a.baseline - b.baseline));
    for (const { text } of cells) {
      for (const n of namesIn(text)) placed.add(n);
      if (!place && text.length < 60 && !/[,，]|(?:\b(?:of|and|for)|-)$/.test(text)) place = organisationIn(text);
    }
  }
  result.authors = [...(placed.size > written.size ? placed : written)].map((n) => (/\p{Ll}/u.test(n) || /^[\u4e00-\u9fff]/.test(n) ? n : n.replace(/\p{L}+/gu, (w) => w[0] + w.slice(1).toLowerCase())));
  const above = between.map((p) => p.plain).join("\n");
  result.anonymous = !result.authors.length && /\banonymous\b|double-blind|no institute given|匿名/i.test(above + "\n" + whole.slice(0, 1500));
  if (!result.anonymous) {
    // In some layouts the institutions are at the foot of the page.
    const feet = page.slice(end).filter((p) => /^(?:<sup>|\d|[∗*†])/.test(p.text) && p.plain.length < 600);
    const listed = between.filter((p) => !namesIn(p.text).length).map((p) => organisationIn(p.text)).find(Boolean);
    // Names and institutions in columns run into each other in the text.
    const isMixture = (s) => s.split(" ").length > 9 || result.authors.some((a) => s.includes(a)) || (place && s.includes(place));
    const plain = listed && !isMixture(listed) ? listed : "";
    const found = plain || place || between.map((p) => organisationIn(p.text)).find((s) => s && !isMixture(s)) || feet.map((p) => organisationIn(p.text)).find(Boolean) || "";
    result.affiliation = found.replace(/\.\s+[A-Z].*$/, "");
  }

  // ---- where and when ----
  const text = whole || page.map((p) => p.plain).join("\n");
  const number = stamp && `${stamp[1]}.${stamp[2]}`;
  const server = text.match(/\b(bioRxiv|medRxiv|ChemRxiv|PsyArXiv|SSRN)\b/i);
  let m;
  if ((m = text.match(/(under review|submitted|published|accepted) as an? (?:\w+ )?(?:conference|workshop|journal) paper (?:at|in|to) ([A-Z][\w+-]*(?: \d{4})?)/i))) {
    result.venue = m[2];
    result.review = /review|submitted/i.test(m[1]);
  } else if ((m = text.match(/anonymous (\w+)(?: (\d{4}))? submission/i))) {
    result.venue = [m[1], m[2]].filter(Boolean).join(" ");
    result.review = true;
  } else if ((m = text.match(new RegExp(`\\(?\\b(${MEETINGS})\\b\\s*'?\\s*((?:19|20)\\d\\d|\\d\\d)\\b\\)?`)))) result.venue = `${m[1]} ${m[2].length === 2 ? "20" + m[2] : m[2]}`;
  else if (number) result.venue = "arXiv";
  else if (server) result.venue = server[1];
  const doi = text.match(/\b10\.\d{4,9}\/(?![nxX]{4,})[^\s"<>]+/);
  result.DOI = doi ? doi[0].replace(/[;,.)\]]+$/, "") : number ? "10.48550/arXiv." + number : "";
  const posted = text.match(/(?:posted|published(?: online)?|available online|version of record)[^\n]{0,40}/gi)?.map(dateIn).find(Boolean);
  const cited = lines.filter((l) => l.top < height * 0.14).map((l) => l.text.match(/\(((?:19|20)\d\d)\)/)?.[1]).find(Boolean);
  const made = created.match(/^D:(\d{4})(\d\d)?(\d\d)?/);
  result.date = dateIn(stamp?.[3] || "") || posted || result.venue.match(/\d{4}$/)?.[0] || cited || (number ? "20" + number.slice(0, 2) : "") || (made ? made[1] : "");

  // ---- abstract ----
  const at = paragraphs.findIndex((p) => p.page <= 1 && ABSTRACT.test(tidy(withoutTags(p.text))));
  if (at >= 0) {
    const inline = tidy(withoutTags(paragraphs[at].text)).replace(ABSTRACT, "");
    const parts = inline.length > 60 ? [inline] : [];
    for (const p of paragraphs.slice(at + 1, at + 5)) {
      const plain = tidy(withoutTags(p.text));
      if (p.heading || SECTION.test(plain) || parts.join(" ").length > 900 || (parts.length && plain.length < 80)) break;
      if (plain.length > 60) parts.push(plain);
      if (inline.length > 60) break;
    }
    result.abstract = parts.join("\n\n");
  }
  return result;
}
