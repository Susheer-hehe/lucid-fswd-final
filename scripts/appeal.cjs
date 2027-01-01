const { login, request } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const token = await login("keeper"),
    atlas = await request("api/atlas", token),
    p = "api/dive/" + process.argv[2];
  const original = await request(p, token);
  assert.equal(original.phase, "Published");
  const world = atlas.worlds.find((w) => w.id === original.world);
  const edits = [],
    answers = [];
  async function query(n) {
    const result = await request(p + "/evidence?sequence=" + n, token);
    let last = false,
      broken = false,
      total = 0;
    for (const [j, f] of original.trace.entries()) {
      const edit = edits
        .slice()
        .reverse()
        .find((e) => e.seq <= n && e.first <= j + 1 && e.ending > j + 1);
      const tile = edit ? edit.tiles[j + 1 - edit.first] : world.tiles[j];
      const c = tile[2 * f.iris + f.echo];
      broken = broken || c === "X" || (last && c === "-");
      last = c === "-";
      if (c === "+") total += atlas.weights[j];
      const r = result.frames[j];
      assert.deepEqual(
        [r.effectiveTile, r.origin.seq, r.broken, r.total],
        [tile, edit?.seq || 0, broken, total],
      );
      assert.deepEqual(
        (
          await request(
            p + "/evidence?sequence=" + n + "&beat=" + (j + 1),
            token,
          )
        ).frames,
        [r],
      );
    }
    if (answers[n]) assert.deepEqual(result, answers[n]);
    answers[n] = result;
  }
  await query(0);
  for (const [first, tiles] of [
    [1, ["----", "----"]],
    [2, ["++++", "XXXX"]],
    [1, ["++++", "XXXX", "++++"]],
    [2, ["----"]],
  ]) {
    const edit = await request(p + "/corrections", token, {
      world: world.id,
      first,
      ending: first + tiles.length,
      tiles,
      reason: "Appeal " + edits.length,
    });
    edits.push(edit);
    await query(edit.seq);
  }
  for (const n of [2, 0, 4, 1, 3]) await query(n);
  assert.deepEqual(await request(p, token), original);
  const job = await request(p + "/jobs", token, {
    sequence: 2,
    channel: "silent",
  });
  fs.mkdirSync("evidence/distributed", { recursive: true });
  fs.writeFileSync(
    "evidence/distributed/appeal.json",
    JSON.stringify({ original, edits, answers, job }, null, 2),
  );
})();
