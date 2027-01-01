const assert = require("node:assert/strict"),
  fs = require("node:fs");
process.env.ATLAS_FILE = "data/tidal.json";
process.env.LUCID_TEST_DRAW = "1";
const { opening, decide, project } = require("../dist/dive"),
  { atlas } = require("../dist/logic"),
  contract = require("../data/projections.json");
const root = "evidence/performance/";
for (const file of fs
  .readdirSync(root)
  .filter((x) => /^(canal|tide)-/.test(x))) {
  for (const views of JSON.parse(fs.readFileSync(root + file)).history)
    for (const [role, s] of Object.entries(views)) {
      for (const k in s) assert(contract[role][s.phase].includes(k));
      if (s.phase === "Published")
        for (const k in s) assert(contract.audience.Published.includes(k));
    }
}
const results = [];
for (const channel of ["silent", "iris", "echo"]) {
  const traces = atlas.worlds.map((w) => {
    let state = decide(
      opening(),
      {
        action: "open",
        kind: "official",
        channel,
        world: w.id,
        testTicket: 0,
        version: 0,
      },
      "keeper",
    );
    const rows = [];
    for (let beat = 1; beat <= atlas.weights.length; beat++) {
      const iris = project(state, "iris"),
        echo = project(state, "echo");
      rows.push({ iris, echo });
      for (const seat of ["iris", "echo"])
        state = decide(
          state,
          {
            action: "choose",
            seat,
            beat,
            version: state.version,
            bit: rows.at(-1)[seat].prescribed,
          },
          seat,
        );
    }
    return rows;
  });
  for (const role of ["iris", "echo"]) {
    let eligible = 0;
    const pairs = [];
    for (let i = 0; i < traces.length; i++)
      for (let j = i + 1; j < traces.length; j++) {
        let first = null;
        for (let t = 0; t < atlas.weights.length; t++) {
          const a = traces[i][t][role],
            b = traces[j][t][role];
          const field = ["prefix", "own", "message"].find(
            (k) => a.signal[k] !== b.signal[k],
          );
          if (!field) {
            eligible++;
            assert.deepEqual(a, b);
          } else if (!first)
            first = {
              beat: t + 1,
              field,
              values: [a.signal[field], b.signal[field]],
              prefixes: [a.signal.key, b.signal.key],
            };
        }
        pairs.push({ worlds: [atlas.worlds[i].id, atlas.worlds[j].id], first });
      }
    assert(eligible > 0);
    results.push({
      role,
      channel,
      eligible,
      pairs,
      fields: contract[role].Dreaming,
    });
    console.log(channel, role, eligible);
  }
}
fs.writeFileSync(root + "pairs.json", JSON.stringify(results, null, 2));
