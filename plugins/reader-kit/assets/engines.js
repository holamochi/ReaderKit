"use strict";
// Small marks that say who has made a translation. The marks of Google,
// Microsoft and Volcengine belong to these companies and only name their
// service. Everything else has a plain icon in the colour of the text.
const MARKS = {
  microsoft: [["M2 2h9.5v9.5H2z", "#f25022"], ["M12.5 2H22v9.5h-9.5z", "#7fba00"], ["M2 12.5h9.5V22H2z", "#00a4ef"], ["M12.5 12.5H22V22h-9.5z", "#ffb900"]],
  google: [
    ["M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z", "#4285f4"],
    ["M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z", "#34a853"],
    ["M5.84 14.1a6.6 6.6 0 0 1 0-4.19V7.07H2.18a11 11 0 0 0 0 9.87z", "#fbbc05"],
    ["M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z", "#ea4335"],
  ],
  volcengine: [["M1 21l2.2-9 2.2 9z", "#00c8d8"], ["M5.2 21L8.3 6.5 11.4 21z", "#006eff"], ["M9 21l3-9.5 3 9.5z", "#00c8d8"], ["M12.6 21l3.1-18 3.1 18z", "#006eff"], ["M18.6 21l2.2-9 2.2 9z", "#00c8d8"]],
};
const PLAIN = {
  dictionary: "M12 6.5C10.2 5 7.6 4.5 3.5 4.7v13.8c4.1-.2 6.7.3 8.5 1.8 1.8-1.5 4.4-2 8.5-1.8V4.7c-4.1-.2-6.7.3-8.5 1.8zM12 6.5v13.8",
  "zotero-translate": "M3 6h11M8.5 3.5V6M12 6c-1 4-4 7.5-8.5 9.5M5.5 6c1 3.5 3.5 6 7 7.5M12 20.5l4.5-10 4.5 10M13.6 17h5.8",
  model: "M12 3c.7 5.5 3.5 8.3 9 9-5.5.7-8.3 3.5-9 9-.7-5.5-3.5-8.3-9-9 5.5-.7 8.3-3.5 9-9z",
};

// `id` is that of a service. One without a mark of its own is a language model.
function drawEngine(doc, id) {
  const NS = "http://www.w3.org/2000/svg";
  const make = (name, values) => {
    const el = doc.createElementNS(NS, name);
    for (const [k, v] of Object.entries(values)) el.setAttribute(k, v);
    return el;
  };
  const svg = make("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", "data-engine": id });
  if (Object.hasOwn(MARKS, id)) svg.append(...MARKS[id].map(([d, fill]) => make("path", { d, fill })));
  else svg.append(make("path", { d: PLAIN[Object.hasOwn(PLAIN, id) ? id : "model"], fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  return svg;
}
