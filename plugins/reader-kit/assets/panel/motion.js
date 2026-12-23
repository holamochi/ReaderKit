// How things move, for the pages and for what the plugin adds to Zotero.
// The rules follow Apple's "Designing Fluid Interfaces" and the Human Interface
// Guidelines: react at once, leave the way it came, go on from where it is when
// the reader changes their mind, and only fade if less motion is wanted.
//
// A spring with full damping: it comes to rest without going too far. Half of the
// way is done after a fifth of the time. theme.css has the same as --spring.
var SPRING = "linear(0, 0.015 2.3%, 0.068 5.3%, 0.196 10.1%, 0.466 19.6%, 0.607 25.5%, 0.717 31.4%, 0.805 37.6%, 0.879 45.2%, 0.933 54.2%, 0.972 66.6%, 0.995 86.7%, 1)";
// With 80 % damping, for something that was thrown or jumps by itself.
var LIVELY = "linear(0, 0.015 2.3%, 0.066 5.1%, 0.175 9%, 0.538 20.1%, 0.688 25.5%, 0.797 30.6%, 0.883 36.1%, 0.945 41.9%, 0.987 49%, 1.01 58.6%, 1.008 80.1%, 1)";
// Milliseconds. What is large takes longer than what is small, and leaving is
// quicker than arriving.
var TIME = { slide: 460, arrive: 320, leave: 150 };

var isCalm = (el) => el.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;

// element.animate(), also for a page without the rights of Zotero, which may not
// look into the objects of the plugin.
function animate(el, steps, options) {
  const own = (object) => (typeof Cu === "undefined" ? object : Cu.cloneInto(object, el.ownerDocument.defaultView));
  return el.animate(own(steps), own(options));
}

// `from` is what it comes from: a transform such as "translateY(8px)", or an
// opacity and a transform.
function arrive(el, from = "none", time = TIME.arrive) {
  const start = typeof from === "string" ? { opacity: 0, transform: from } : { ...from };
  if (isCalm(el) || start.transform === "none") delete start.transform;
  return animate(el, [start, {}], { duration: time, easing: SPRING });
}

// Fades out from whatever it looks like now, then runs `done`. It cannot be used
// meanwhile. A timer ends it, because a covered window draws no frames.
function leave(el, to = "none", done = () => el.remove(), time = TIME.leave) {
  const win = el.ownerDocument.defaultView;
  const end = { opacity: 0 };
  if (to !== "none" && !isCalm(el)) end.transform = to;
  const animation = animate(el, [{}, end], { duration: time, easing: "ease-out", fill: "forwards" });
  el.inert = true;
  const stop = () => {
    win.clearTimeout(timer);
    animation.cancel();
    el.inert = false;
  };
  const timer = win.setTimeout(() => {
    done();
    stop();
  }, time);
  return stop;
}

// Shows or hides something that stays in the page. If it is still on its way
// out, it turns around from there.
const leaving = new WeakMap(); // element -> stops it
const isShown = (el) => !el.hidden && !leaving.has(el);
function reveal(el, on, from = "none") {
  if (on === isShown(el)) return;
  if (!on) {
    const done = () => {
      el.hidden = true;
      leaving.delete(el);
    };
    leaving.set(el, leave(el, from, done));
    return;
  }
  const { opacity, transform } = el.ownerDocument.defaultView.getComputedStyle(el);
  const stop = leaving.get(el);
  leaving.delete(el);
  stop?.();
  el.hidden = false;
  arrive(el, stop ? { opacity, transform } : from);
}

// Lets a box grow or shrink to the size it has after `change`.
const resizing = new WeakMap(); // element -> its animation
function resizeWith(el, change) {
  const before = el.getBoundingClientRect().height;
  resizing.get(el)?.cancel();
  change();
  const after = el.getBoundingClientRect().height;
  if (Math.abs(after - before) < 1 || isCalm(el)) return;
  const at = (height) => ({ height: height + "px", overflow: "clip" });
  resizing.set(el, animate(el, [at(before), at(after)], { duration: TIME.arrive, easing: SPRING }));
}

// The light part of a row of choices glides from the old choice to the new one.
// It is the ::before of the chosen button.
function glide(from, to) {
  if (!from || !to || from === to || isCalm(to)) return;
  const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
  if (!a.width || !b.width) return;
  const start = { transform: `translateX(${a.left - b.left}px)`, width: a.width + "px" };
  animate(to, [start, { transform: "none", width: b.width + "px" }], { duration: TIME.arrive, easing: SPRING, pseudoElement: "::before" });
}
