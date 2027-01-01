const { request, login } = require("./rehearsal.cjs"),
  fs = require("node:fs"),
  verify = require("./linear.cjs"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3000";
const dir = "evidence/distributed/";
fs.mkdirSync(dir, { recursive: true });
const save = (n, x) =>
  fs.writeFileSync(dir + n + ".json", JSON.stringify(x, null, 2));
(async () => {
  const tokens = {};
  for (const role of ["keeper", "iris", "echo"])
    tokens[role] = await login(role);
  const { revision, testDraw, ...atlas } = await request(
    "api/atlas",
    tokens.keeper,
  );
  const open = {
    action: "open",
    key: "open",
    version: 0,
    world: atlas.worlds[0].id,
    channel: "silent",
  };
  const choose = (seat, beat, bit = 0) => ({
    seat,
    beat,
    bit,
    key: seat + beat + bit,
    action: "choose",
    version: beat * 2 - 1,
  });
  const pair = (n) => ["iris", "echo"].map((s) => choose(s, n));
  const last = atlas.weights.length;
  for (const name of ["race", "last"]) {
    const path = "api/dive/" + name + "-" + Date.now(),
      operations = [],
      counts = {};
    let initial = {
      phase: "Asleep",
      version: 0,
      trace: [],
      pending: {},
      world: "",
      channel: "silent",
    };
    if (name === "last") {
      for (const c of [
        open,
        ...Array.from({ length: last - 1 }, (_, i) => pair(i + 1)).flat(),
      ])
        await request(path, tokens[c.seat || "keeper"], c);
      initial = (await request(path + "/events", tokens.keeper)).at(
        -1,
      ).snapshot;
    }
    async function call(args, interrupt = false) {
      const actor = args.seat || "keeper",
        id = "op" + operations.length;
      const o = {
        id,
        actor,
        client: actor,
        localOrder: (counts[actor] = (counts[actor] || 0) + 1),
        key: args.key,
        args,
        start: performance.now(),
      };
      operations.push(o);
      const res = await fetch(url + "/" + path, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + tokens[actor],
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
      });
      if (interrupt) {
        await res.body.cancel();
        o.response = null;
      } else o.response = { status: res.status, body: await res.json() };
      o.end = performance.now();
    }
    if (name === "race") {
      await Promise.all([call(open), call({ ...open, key: "second" })]);
      await Promise.all([
        call(choose("iris", 1)),
        call(choose("iris", 1, 1)),
        call(choose("echo", 1), true),
      ]);
      await call(choose("echo", 1));
      await call({ ...choose("iris", 1), key: "stale" });
    } else
      await Promise.all(
        [
          ...pair(last),
          { action: "publish", key: "pub", version: 2 * last + 1 },
        ].map((x) => call(x)),
      );
    const journal = await request(path + "/events", tokens.keeper);
    for (const o of operations)
      if (!o.response) {
        const row = journal.find(
          (r) => r.actor === o.actor && r.command.key === o.key,
        );
        o.receipt = row ? { status: 201, body: row.receipt } : null;
      }
    const file = {
      initial,
      atlas,
      revision,
      operations,
      final: await request(path, tokens.keeper),
      journal,
    };
    save(name, file);
    const verdict = verify(file);
    save(name + "-verdict", verdict);
    assert(verdict.legal);
    const altered = structuredClone(file);
    altered.operations[0].response.status = 299;
    save(name + "-altered", altered);
    const bad = verify(altered);
    assert(!bad.legal);
    save(name + "-rejection", bad);
    if (name === "race") {
      const impossible = {
        ...file,
        operations: [0, 1].map((i) => ({
          id: "invented" + i,
          actor: "keeper",
          start: 0,
          end: 1,
          args: { ...open, key: "invented" + i },
          response: file.operations.find((o) => o.response?.status === 201)
            .response,
        })),
      };
      save("impossible", impossible);
      save("impossible-verdict", verify(impossible));
    }
  }
})();
