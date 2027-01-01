const fs = require("node:fs"),
  { score, cue, seats, validate } = require("../dist/logic"),
  { dispute, information } = require("../dist/theatre");
function generate(seed, impossible = false) {
  let x = seed >>> 0;
  const bit = () =>
    String((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) >>> 31);
  const iris = bit() + bit(),
    echo = bit() + bit();
  return {
    title: "Seed " + seed,
    weights: [1 + Number(bit()), 5],
    sendAfter: 1,
    worlds: ["A", "B", "C"].map((id, i) => ({
      id,
      place: "Pier " + id,
      iris: i === 2 ? iris[0] + (1 - Number(iris[1])) : iris,
      echo,
      link: i === 1 ? "lost" : "clear",
      tiles: [
        i === 2 && impossible
          ? "XXXX"
          : "+" + bit().replace("1", "X").replace("0", "-") + "-+",
        "+--+",
      ],
    })),
  };
}
module.exports = { generate };
if (require.main === module) {
  const seed = Number(process.argv[2] || 301);
  const write = (file, data) =>
    fs.writeFileSync(file + ".json", JSON.stringify(data, null, 2));
  if (process.argv[2]) {
    console.log(
      JSON.stringify(
        generate(seed, process.argv.includes("--impossible")),
        null,
        2,
      ),
    );
    return;
  }
  fs.mkdirSync("evidence", { recursive: true });
  write("data/seed301", generate(seed));
  write("data/impossible", generate(seed, true));
  const world = {
    id: "A",
    place: "Landing",
    iris: "01",
    echo: "10",
    link: "clear",
    tiles: ["+--+", "-++X"],
  };
  const a = validate({
    title: "First rehearsal",
    weights: [2, 5],
    sendAfter: 1,
    worlds: [
      world,
      { ...world, id: "B", place: "Vault", tiles: ["+--+", "--+X"] },
    ],
  });
  write("data/rehearsal", a);
  const base = [
    { iris: 1, echo: 0 },
    { iris: 0, echo: 1 },
  ];
  function record(a, w, trace) {
    return {
      world: w.id,
      trace,
      local: Object.fromEntries(
        seats.map((s) => [
          s,
          trace.map((f, i) => ({
            key: cue(w, s, trace.slice(0, i), "silent", a).key,
            choice: f[s],
          })),
        ]),
      ),
      ...score(w, trace, a),
    };
  }
  write("evidence/rehearsal", [
    record(a, world, base),
    record(a, world, [base[0], { iris: 1, echo: 1 }]),
    record(a, a.worlds[1], base),
  ]);
  const b = validate({
    ...a,
    title: "One shared vertex",
    worlds: [
      { ...world, tiles: ["+X-X", "-XXX"] },
      { ...world, id: "B", place: "Arch", echo: "00", tiles: ["-X+X", "+XXX"] },
    ],
  });
  write("data/vertex", b);
  const good = dispute(b, "silent", { "iris/0//_": 0 });
  write("evidence/vertex", {
    keeper: b.worlds.map((w, i) =>
      record(b, w, [
        { iris: i, echo: 0 },
        { iris: 0, echo: 0 },
      ]),
    ),
    good,
    bad: dispute(b, "silent", { "iris/0//_": 1 }),
    map: information(b, "silent", good.continuation.policy),
  });
}
