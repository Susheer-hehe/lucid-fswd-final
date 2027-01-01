const test = require("node:test"),
  assert = require("node:assert/strict");
const { decide, opening, project } = require("../dist/dive");
const { review } = require("../dist/register");
const { atlas } = require("../dist/logic");
const { visible } = require("../dist/mail");
const begin = (kind = "rehearsal") =>
  decide(
    opening(),
    { version: 0, action: "open", kind, channel: "silent", world: "D" },
    "keeper",
  );
const choose = (s, seat, beat, bit = 0) =>
  decide(s, { seat, beat, bit, action: "choose", version: 2 * beat - 1 }, seat);
test("audience sees only publication and unknown roles see nothing", () => {
  let s = begin();
  for (let b = 1; b <= 3; b++) {
    assert.throws(() => project(s, "audience"));
    s = choose(choose(s, "iris", b), "echo", b);
  }
  assert.throws(() => project(s, "audience"));
  s = decide(s, { action: "publish", version: 7 }, "keeper");
  assert.deepEqual(project(s, "audience"), project(s, "iris"));
  assert.throws(() => project(s, "unassigned"));
  assert.throws(() =>
    decide(s, { action: "open", world: "A", version: 8 }, "keeper"),
  );
});
test("a stale command cannot seal the next beat", () => {
  const s = choose(choose(begin(), "iris", 1), "echo", 1);
  assert.throws(() => choose(s, "iris", 1));
  assert.equal(project(s, "iris").submitted, false);
});
for (const seat of ["iris", "echo"])
  test(seat + " cannot submit for partner, open or publish", () => {
    const act = (c) => decide(begin(), c, seat);
    assert.throws(() =>
      act({
        action: "choose",
        seat: seat === "iris" ? "echo" : "iris",
        version: 1,
        beat: 1,
        bit: 0,
      }),
    );
    assert.throws(() => act({ action: "publish", version: 1 }));
    assert.throws(() =>
      decide(opening(), { action: "open", version: 0, world: "A" }, seat),
    );
  });
test("recorded ticket requires explicit test mode", () => {
  const old = process.env.LUCID_TEST_DRAW;
  delete process.env.LUCID_TEST_DRAW;
  try {
    assert.throws(() =>
      decide(
        opening(),
        {
          action: "open",
          kind: "official",
          world: "A",
          testTicket: 0,
          version: 0,
        },
        "keeper",
      ),
    );
  } finally {
    if (old !== undefined) process.env.LUCID_TEST_DRAW = old;
  }
});
test("published review rejects altered interval and assignment", () => {
  let s = begin("official");
  for (let b = 1; b <= 3; b++)
    for (const seat of ["iris", "echo"])
      s = choose(s, seat, b, project(s, seat).prescribed);
  const valid = (draw) =>
    review(
      atlas.worlds.find((w) => w.id === s.world),
      s.channel,
      s.trace,
      draw,
    ).verified;
  assert(valid(s.draw));
  assert(!valid({ ...s.draw, intervals: [["0", "999"]] }));
  assert(!valid({ ...s.draw, policy: {} }));
});
test("duplicate addition retains one add tag and removal matches trimmed text", () => {
  const a = { tag: "one", version: 2, text: " Pier ", op: "add", seen: [] };
  assert.equal(visible([a, a]).length, 1);
  assert.equal(
    visible([
      { ...a, tag: "rm", text: "Pier", op: "remove", seen: ["one"] },
      a,
      a,
    ]).length,
    0,
  );
});
