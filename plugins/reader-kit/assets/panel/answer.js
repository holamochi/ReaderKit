// A drawing is shown as an image. There it can neither run scripts nor load anything.
function drawingHTML(svg, complete) {
  if (!complete) return '<figure class="drawing waiting"></figure>';
  const named = /^\s*<svg[^>]*\sxmlns=/i.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return `<figure class="drawing"><img alt="" src="data:image/svg+xml,${encodeURIComponent(named.trim()).replace(/'/g, "%27")}"></figure>`;
}

// The Markdown of an answer to HTML. Everything is escaped first, only what is
// recognised here becomes a tag again.
function renderAnswer(markdown) {
  const text = String(markdown)
    .replace(/\r\n?/g, "\n")
    .replace(/\\\[([^]*?)\\\]/g, (m, tex) => `$$${tex.trim()}$$`)
    .replace(/\\\((.+?)\\\)/g, (m, tex) => `$${tex.trim()}$`)
    // A formula over several lines is one unit.
    .replace(/\$\$([^$]+)\$\$/g, (m, tex) => `$$${tex.replace(/\s*\n\s*/g, " ").trim()}$$`);
  const lines = text.split("\n");
  const html = [];
  let i = 0;
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, "|")));
  const inline = (s) =>
    inlineHTML(s).replace(/\[p\.\s?(\d+)(?:\s?[-–]\s?\d+)?\]|\[第\s?(\d+)\s?页\]/g, (m, a, b) => `<a href="#page=${a || b}">${m.slice(1, -1)}</a>`);
  const item = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/;

  function list() {
    const [, indent, , number] = lines[i].match(item);
    const out = [];
    while (i < lines.length) {
      const m = lines[i].match(item);
      if (m && m[1].length < indent.length) break;
      if (m && m[1].length > indent.length + 1) {
        out.push(out.pop().replace(/<\/li>$/, "") + list() + "</li>");
        continue;
      }
      if (m && !!m[3] !== !!number) break;
      if (m) {
        out.push(`<li>${inline(m[4])}</li>`);
        i++;
      } else if (/^\s{2,}\S/.test(lines[i])) {
        out.push(out.pop().replace(/<\/li>$/, "") + "<br>" + inline(lines[i++].trim()) + "</li>");
      } else if (!lines[i].trim() && item.test(lines[i + 1] || "")) i++;
      else break;
    }
    const tag = number ? "ol" : "ul";
    return `<${tag}${number && number !== "1" ? ` start="${Number(number)}"` : ""}>${out.join("")}</${tag}>`;
  }

  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)/);
    if (fence) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) code.push(lines[i]);
      const complete = i++ < lines.length;
      if (/^\s*<svg[\s>]/i.test(code.join("\n"))) {
        html.push(drawingHTML(code.join("\n"), complete));
        continue;
      }
      html.push(`<pre><code>${escapeHTML(code.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (!line.trim()) i++;
    else if (heading) {
      html.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      html.push("<hr>");
      i++;
    } else if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "") && lines[i + 1].includes("-")) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].includes("|"); i++) rows.push(cells(lines[i]));
      const row = (r, tag) => `<tr>${r.map((c) => `<${tag}>${c}</${tag}>`).join("")}</tr>`;
      html.push(`<table>${row(head, "th")}${rows.map((r) => row(r, "td")).join("")}</table>`);
    } else if (/^\s*\$\$[^$]+\$\$\s*$/.test(line)) html.push(inline(lines[i++].trim()));
    else if (item.test(line)) html.push(list());
    else if (/^\s*>/.test(line)) {
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ""));
      html.push(`<blockquote>${renderAnswer(quote.join("\n"))}</blockquote>`);
    } else {
      const paragraph = [];
      do paragraph.push(inline(lines[i++].trim()));
      while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|```|~~~|>|\$\$)/.test(lines[i]) && !item.test(lines[i]));
      html.push(`<p>${paragraph.join("<br>")}</p>`);
    }
  }
  return html.join("");
}
