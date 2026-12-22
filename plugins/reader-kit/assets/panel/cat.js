// The cat of the icon as an animated picture, one letter per pixel. Used by the
// chat page and by the pet in the corner of Zotero.
// The coat can be another one, see cat.css.
const CAT_COLORS = { K: "#3a2a33", O: "#f6a44b", W: "#f58fa0", D: "#dd7a2a", P: "#ffffff", L: "#2a2030", B: "#fff4e2", S: "#3b78e7", X: "#a9bedf", R: "#ee5566", G: "#4bb36f", Y: "#f2c43d" };

function pixels(rows, x = 0, y = 0) {
  const runs = {};
  rows.forEach((row, j) => {
    for (const { 0: run, index } of row.matchAll(/([A-Z])\1*/g)) (runs[run[0]] ||= []).push(`M${x + index} ${y + j}h${run.length}v1h-${run.length}z`);
  });
  return Object.entries(runs).map(([letter, d]) => `<path style="fill:var(--cat-${letter},${CAT_COLORS[letter]})" d="${d.join("")}"/>`).join("");
}

// Seen from the front. The head stays the same whatever the cat does.
function catHead() {
  const eye = (x) => `
    <g>${pixels(["LL", "LL"], x, 7)}<g class="glance">${pixels(["P"], x, 7)}</g></g>
    <g class="blink">${pixels(["OO", "LL"], x, 7)}</g>
    <g class="smile">${pixels(["OLLO", "LOOL"], x - 1, 7)}</g>
    <g class="worry">${pixels(["OLO", "LOL"], x - (x > 8 ? 0 : 1), 7)}</g>`;
  return `
    <g class="ear">${pixels([" KK", "KOOK"], 1, 0)}</g>
    <g>${pixels([" KK", "KOOK"], 11, 0)}</g>
    ${pixels([".KOWOK....KOWOK.", ".KOWOOKKKKOOWOK.", ".KOOOODOODOOOOK.", "KOOOOODOODOOOOOK", "KOOOOOOOOOOOOOOK", "KDOOOOOOOOOOOODK", "KOOOOOOWWOOOOOOK", "KDWOOBBKKBBOOWDK", "KKOOOOOOOOOOOOKK"], 0, 2)}
    ${eye(3)}${eye(11)}`;
}

const CAT_POSES = {
  read: () => `
    <g class="head">${catHead()}</g>
    ${pixels(["KKOOKKKKKKKKOOKK", "KSOOPPPXXPPPOOSK", "KSPPPPPXXPPPPPSK", "KSPXXXPXXPXXXPSK", "KSSSSSSSSSSSSSSK", ".KKKKKKKKKKKKKK."], 0, 10)}
    <g class="leaf one">${pixels(["PPPP", "PPPX", "XXPX"], 9, 10)}</g>
    <g class="leaf two">${pixels(["PX", "PX", "PX", "PX"], 7, 9)}</g>
    <g class="leaf three">${pixels(["PPPP", "XPPP", "XPXX"], 3, 10)}</g>`,
  sit: () => `
    <g class="tail up">${pixels(["..KK.", ".KDOK", ".KOOK", ".KOOK", "KOOK.", "KOK.."], 13, 9)}</g>
    <g class="tail down">${pixels(["...KK", "..KDK", ".KOOK", "KOOK.", "OOK.."], 13, 10)}</g>
    ${pixels([".KKOOOBBBBOOOKK.", "..KOOOBBBBOOOK..", "..KOOOBBBBOOOK..", "..KOOOOBBOOOOK..", "..KBBOKOOKOBBK..", "..KKKKKKKKKKKK.."], 0, 10)}
    <g class="head">${catHead()}</g>`,
  // From the side, walking to the left.
  walk: () => {
    const body = ["..KK..KK..........KK", ".KOOKKOOK........KDK", ".KOOOOOOK........KOK", "KOOOOOOOOK.......KOK", "KOLOOOLOOKKKKKKKKKOK", "KOLOOOLOOODOODOODOOK", "KWOOWOOWOODOODOODOK.", ".KOBKBOOOOOOOOOOOOK.", "..KKKKKOOOOOOOOOOOK.", "......KBBBBBBBBBBOK."];
    return `
    <g>${pixels(body, -2, 3)}</g>
    <g class="step a">${pixels([".....KOOKOOKKOOKOOK.", ".....KBKKBBKKBBKKBK.", ".....KK..KK..KK..KK."], -2, 13)}</g>
    <g class="step b">${pixels([".....KKOOOKKKKOOOKK.", "......KBBBK..KBBBK..", "......KKKK...KKKK..."], -2, 13)}</g>`;
  },
  sleep: () => `
    <g class="breath">${pixels(["............KKKKK...", "..KK....KKKKODODOKK.", ".KOOK..KOOKOODODOOOK", ".KOWOKKOWOKOOOOOOOOK"], -2, 6)}</g>
    ${pixels(["KOOOODOOOOKOOOOOOODK", "KOOOOOOOOOKOOOOOODOK", "KOLLOOOLLOKOOOOOOOOK", "KWOOOWOOOWKOOOOOOODK", ".KOOBKBOOKDOODOOOOK.", "..KKKKKKKKKKKKKKKK.."], -2, 10)}`,
};
const YARN = [".KKK.", "KSXSK", "KXSSK", "KSSXK", ".KKK."];

// `poses` names what it can do. CSS shows the one in data-pose.
function drawCat(poses, doc = document) {
  const picture = poses.map((name) => `<g class="pose ${name}">${CAT_POSES[name]()}</g>`).join("");
  const extra = poses.includes("sit") ? `<g class="yarn">${pixels(YARN, -3, 11)}</g><g class="sweat">${pixels(["X", "X", "S"], 17, 3)}</g>` : "";
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" class="pixel-cat" data-pose="${poses[0]}" viewBox="-3 -4 22 20" shape-rendering="crispEdges" aria-hidden="true"><g class="body">${picture}${extra}</g><g class="heart">${pixels([".R.R.", "RRRRR", ".RRR.", "..R.."], 14, -4)}</g></svg>`;
  return doc.importNode(new (doc.defaultView.DOMParser)().parseFromString(markup, "image/svg+xml").documentElement, true);
}
