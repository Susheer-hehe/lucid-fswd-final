const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const {
  validate,
  readAtlas,
  enumerate,
  cue,
  score,
  canonical,
  mix,
} = require("../dist/logic");
const { solve, dispute, keeper, draw } = require("../dist/theatre");
const { compare, lottery } = require("../dist/lottery");
const { generate } = require("../scripts/fixtures.cjs"),
  { check, space } = require("../scripts/checker.cjs");
for (const [key, change] of Object.entries({
  title: (a) => (a.title = ""),
  extra: (a) => (a.revision = 4),
  missing: (a) => delete a.worlds[0].iris,
  weights: (a) => (a.weights = [1, 10]),
  type: (a) => (a.weights = ["1", 2]),
  fraction: (a) => (a.weights = [1.5, 2]),
  short: (a) => (a.weights = [1]),
  early: (a) => (a.sendAfter = 0),
  late: (a) => (a.sendAfter = 2),
  duplicate: (a) => (a.worlds[1].id = "A"),
  lower: (a) => (a.worlds[1].id = "b"),
  place: (a) => (a.worlds[0].place = " "),
  link: (a) => (a.worlds[0].link = true),
  unknown: (a) => (a.worlds[0].cue = 1),
  iris: (a) => (a.worlds[0].iris = "12"),
  echo: (a) => (a.worlds[1].echo = 11),
  tiles: (a) => (a.worlds[0].tiles = ["abcd", "++++"]),
  length: (a) => a.worlds[0].tiles.pop(),
  few: (a) => a.worlds.pop() && a.worlds.pop(),
  many: (a) => (a.worlds = Array(9).fill(a.worlds[0])),
}))
  test("reject " + key, () => {
    const a = generate(1);
    change(a);
    assert.throws(() => validate(a));
  });
test("revision retains bytes", () => {
  const data = generate(1),
    a = readAtlas(Buffer.from(JSON.stringify(data))),
    b = readAtlas(Buffer.from(JSON.stringify(data, null, 2)));
  assert.equal(a.canonical, b.canonical);
  assert.notEqual(a.revision, b.revision);
  assert.equal(
    Buffer.from(a.original, "base64").toString(),
    JSON.stringify(data),
  );
});
test("persistent delivery and no acknowledgement", () => {
  const a = validate(require("../data/tidal.json")),
    trace = [
      { iris: 1, echo: 0 },
      { iris: 0, echo: 1 },
    ];
  for (const [i, msg] of [
    [0, "1"],
    [1, "?"],
  ]) {
    const w = a.worlds[i];
    assert.equal(cue(w, "echo", [], "iris", a).message, "_");
    for (const t of [1, 2]) {
      assert.equal(cue(w, "echo", trace.slice(0, t), "iris", a).message, msg);
      assert.equal(cue(w, "iris", trace.slice(0, t), "iris", a).message, "_");
    }
  }
});
test("fracture stays, last beat counts for diagnosis", () => {
  const a = validate(require("../data/tidal.json")),
    w = { ...a.worlds[0], tiles: ["----", "----", "++++"] };
  const s = score(w, Array(3).fill({ iris: 1, echo: 1 }), a);
  assert.equal(s.eligible, null);
  assert.equal(s.total, 3);
  assert.equal(s.log.length, 3);
  assert.match(s.fracture, /consecutive/);
});
test("manual rehearsal", () => {
  const a = require("../data/rehearsal.json"),
    [one, two, three] = require("../evidence/rehearsal.json");
  assert.deepEqual(
    [one, two, three].map(
      (x) =>
        score(
          a.worlds.find((w) => w.id === x.world),
          x.trace,
          a,
        ).eligible,
    ),
    [5, null, null],
  );
  assert.deepEqual(one.local, three.local);
});
test("unsafe mix", () =>
  assert.throws(() => mix([{ weight: 1, policy: {} }], "silent")));
test("dispute and keeper", () => {
  const a = require("../data/vertex.json");
  assert.deepEqual(dispute(a, "silent", { "iris/0//_": 1 }).obstruction, ["A"]);
  assert.equal(keeper(a).conflicts[0].key, "iris/0//_");
});
test("exact comparison beyond floating point", () =>
  assert.equal(
    compare("9007199254740993/9007199254740992", "1", true),
    "1/9007199254740992",
  ));
test("zero payoff differs from infeasible", () => {
  assert.equal(lottery([{ pay: [0], policy: {} }], ["A"]).value, "0");
  assert.equal(lottery([], []), null);
});
for (const seed of [1, 17, 301, 799])
  for (const mode of ["silent", "iris", "echo"])
    test(seed + " " + mode, () => {
      const a = validate(generate(seed)),
        r = enumerate(a, mode);
      assert.deepEqual(
        new Set(r.vectors.map((v) => v.pay.join())),
        space(a, a.worlds, mode),
      );
      const full = enumerate(a, mode, { unreached: 0 });
      assert.deepEqual(
        r.vectors.map((v) => canonical(v.policy)),
        full.vectors.map((v) => v.table),
      );
    });
for (const f of ["lantern", "tidal"])
  test("independent " + f, () => {
    const raw = fs.readFileSync("data/" + f + ".json");
    for (const mode of ["silent", "iris", "echo", "iris-loss", "echo-loss"]) {
      const r = require("../evidence/" + f + "/" + mode + ".json");
      check(raw, r);
      assert.equal(typeof draw(r.certificate.support), "number");
    }
    assert.throws(
      () => check(raw, require("../evidence/" + f + "/altered.json")),
      /Lower bound fails/,
    );
  });
test("independently verify generated impossibility", () => {
  const raw = Buffer.from(JSON.stringify(generate(29, true))),
    a = readAtlas(raw),
    r = solve(a.data, a.revision, "iris");
  assert.equal(r.status, "No safe policy");
  check(raw, r);
});
