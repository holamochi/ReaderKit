const test = require("node:test"),
  assert = require("node:assert/strict");
const { fitSize, zoomAt, limitPan, readInset, pageRegion } = new Function(
  require("node:fs").readFileSync(__dirname + "/../assets/zoom.js", "utf8") +
    ";return {fitSize,zoomAt,limitPan,readInset,pageRegion}",
)();

test("an image fills the window but a small formula stays moderate", () => {
  assert.deepEqual(fitSize(400, 300, 400, 1064, 664), { width: 800, height: 600 });
  assert.deepEqual(fitSize(100, 20, 100, 2000, 1000), { width: 400, height: 80 });
  const tall = fitSize(100, 1000, 100, 800, 564);
  assert.equal(tall.height, 500);
});
test("zooming keeps the point under the pointer", () => {
  const next = zoomAt({ zoom: 1, x: 0, y: 0 }, 2, 100, -50);
  assert.deepEqual(next, { zoom: 2, x: -100, y: 50 });
  // The same image point is still at 100, -50.
  assert.equal((100 - next.x) / next.zoom, 100);
  assert.equal(zoomAt({ zoom: 1, x: 0, y: 0 }, 0.5, 10, 10).zoom, 1);
  assert.equal(zoomAt({ zoom: 6, x: 0, y: 0 }, 5, 0, 0).zoom, 8);
});
test("the image cannot be moved out of the window", () => {
  const size = { width: 800, height: 100 };
  assert.deepEqual(limitPan({ zoom: 1, x: 90, y: 90 }, size, 1000, 600), { zoom: 1, x: 0, y: 0 });
  const wide = limitPan({ zoom: 2, x: 9000, y: 50 }, size, 1000, 600);
  assert.deepEqual(wide, { zoom: 2, x: 332, y: 0 });
});
test("parts that another plugin clips stay hidden", () => {
  assert.deepEqual(readInset("none", 400, 200), { top: 0, right: 0, bottom: 0, left: 0 });
  assert.deepEqual(readInset("inset(0px 15% 0px 0px)", 400, 200), { top: 0, right: 0.15, bottom: 0, left: 0 });
  assert.deepEqual(readInset("inset(10px 40px)", 400, 200), { top: 0.05, right: 0.1, bottom: 0.05, left: 0.1 });
});
test("every page of a block has its own region", () => {
  const rects = [
    [4, 50, 100, 200, 300],
    [3, 70, 500, 300, 600],
    [3, 60, 620, 250, 700],
  ];
  assert.deepEqual(pageRegion(rects, 0), { page: 3, rect: [60, 500, 300, 700] });
  assert.deepEqual(pageRegion(rects, 1), { page: 4, rect: [50, 100, 200, 300] });
  assert.equal(pageRegion(rects, 2), null);
  assert.equal(pageRegion([], 0), null);
});
