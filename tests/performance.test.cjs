const test = require("node:test"),
  assert = require("node:assert/strict"),
  { opening, decide, project } = require("../dist/dive"),
  { visible } = require("../dist/mail"),
  { atlas } = require("../dist/logic");
const start = (world = "A", kind = "rehearsal") =>
  decide(
    opening(),
    { action: "open", version: 0, world, kind, channel: "iris" },
    "keeper",
  );
const bit = (s, seat, b = 0) =>
  decide(
    s,
    { action: "choose", version: 1, beat: s.trace.length + 1, seat, bit: b },
    seat,
  );
for (const role of ["iris", "echo"])
  test(role + " sealed partner is invisible", () => {
    const s = start(),
      other = role === "iris" ? "echo" : "iris",
      half = bit(s, other);
    assert.deepEqual(project(s, role), project(half, role));
    assert.equal(half.trace.length, 0);
    assert.throws(() => bit(half, other));
    assert.equal(bit(half, role).trace.length, 1);
  });
test("official action is local", () => {
  const s = start("A", "official");
  for (const seat of ["iris", "echo"]) {
    const v = project(s, seat);
    assert(Object.keys(v.table).every((k) => k.startsWith(seat + "/")));
    assert.throws(() => bit(s, seat, 1 - v.prescribed));
    assert(!("draw" in v));
    assert(!("world" in v));
  }
});
test("fracture completes and publication is terminal", () => {
  let s = start();
  for (const _ of atlas.weights) s = bit(bit(s, "iris", 1), "echo");
  assert.equal(s.phase, "Awake");
  assert.equal(project(s, "keeper").result.eligible, null);
  const published = decide(
    s,
    { action: "publish", version: s.version },
    "keeper",
  );
  assert.throws(() => bit(published, "iris"));
  assert.equal(project(published, "echo").review.histories.length, 3);
});
test("observed remove commutes across frames and tags", () => {
  const add = { version: 1, tag: "x", text: "Name", op: "add", seen: [] },
    rm = { ...add, op: "remove", tag: "r", seen: ["x"] },
    newer = { ...add, tag: "y" };
  for (const rows of [
    [rm, add, newer],
    [add, newer, rm, rm, add],
  ])
    assert.deepEqual(visible(rows), [newer]);
  assert.deepEqual(
    visible([add, { ...rm, version: 2 }, { ...rm, text: "name" }]),
    [add],
  );
});
test("wrong revision", () =>
  assert.throws(() =>
    decide(
      opening(),
      { action: "open", world: "A", revision: "unknown", version: 0 },
      "keeper",
    ),
  ));
