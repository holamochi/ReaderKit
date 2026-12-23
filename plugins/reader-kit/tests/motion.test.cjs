const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs");
const folder = __dirname + "/../assets/";
const read = (name) => fs.readFileSync(folder + name, "utf8");
const load = () => new Function(read("panel/motion.js") + ";return {SPRING,LIVELY,TIME,arrive,leave,reveal,isShown}")();

// The value of a CSS linear() at each of its points.
const points = (curve) => curve.slice(7, -1).split(", ").map((p) => Number(p.split(" ")[0]));

test("springs start at rest and end in place", () => {
  const { SPRING, LIVELY } = load();
  const calm = points(SPRING);
  assert.deepEqual([calm[0], calm.at(-1)], [0, 1]);
  assert.ok(calm.every((v, i) => !i || v > calm[i - 1]), "full damping never goes too far");
  const most = Math.max(...points(LIVELY));
  assert.ok(most > 1 && most < 1.03, "80 % damping goes a little too far");
  assert.ok(read("panel/theme.css").includes(`--spring: ${SPRING};`), "the style sheet has the same spring");
});

// An element that notes its animations. `calm` is the wish for less motion.
function fake(calm) {
  const timers = new Map();
  const log = [];
  const win = {
    matchMedia: () => ({ matches: calm }),
    getComputedStyle: () => ({ opacity: "0.4", transform: "matrix(1, 0, 0, 1, 0, 3)" }),
    setTimeout: (f) => timers.set(timers.size + 1, f) && timers.size,
    clearTimeout: (id) => timers.delete(id),
  };
  const el = {
    hidden: true,
    inert: false,
    ownerDocument: { defaultView: win },
    animate(steps) {
      const entry = { steps, cancelled: false };
      log.push(entry);
      return { cancel: () => (entry.cancelled = true) };
    },
  };
  return { el, log, wait: () => [...timers.values()].forEach((f) => f()) };
}

test("with less motion things only fade", () => {
  const { arrive, leave } = load();
  for (const calm of [false, true]) {
    const { el, log } = fake(calm);
    arrive(el, "translateY(8px)");
    leave(el, "scale(0.9)", () => {});
    const steps = log.flatMap((l) => l.steps);
    assert.ok(steps.some((s) => s.opacity === 0));
    assert.equal(steps.some((s) => "transform" in s), !calm);
  }
});

test("what is on its way out can be called back", () => {
  const { reveal, isShown } = load();
  const { el, log, wait } = fake(false);
  reveal(el, true, "scale(0.9)");
  assert.deepEqual([el.hidden, isShown(el)], [false, true]);
  reveal(el, false, "scale(0.9)");
  assert.deepEqual([el.hidden, el.inert, isShown(el)], [false, true, false], "it is still seen but cannot be used");
  reveal(el, true, "scale(0.9)");
  assert.deepEqual([el.hidden, el.inert, isShown(el)], [false, false, true]);
  assert.equal(log[1].cancelled, true);
  assert.deepEqual(log[2].steps[0], { opacity: "0.4", transform: "matrix(1, 0, 0, 1, 0, 3)" }, "it goes on from where it was");
  wait();
  assert.equal(el.hidden, false, "the old timer does not hide it");
  reveal(el, false);
  wait();
  assert.deepEqual([el.hidden, el.inert], [true, false]);
});
