const { login, request } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict");
(async () => {
  const name = "gate-" + Date.now(),
    path = "api/dive/" + name;
  const k = await login("keeper"),
    a = await login("iris"),
    b = await login("echo");
  const atlas = await request("api/atlas", k);
  await request(path, k, {
    action: "open",
    version: 0,
    key: "opening",
    world: atlas.worlds[0].id,
    channel: "silent",
  });
  const v = await request(path, a);
  assert.equal(v.world, undefined);
  assert.equal(v.pending, undefined);
  assert.equal(v.beat, 1);
  await Promise.all(
    [a, b].map((token, i) =>
      request(path, token, {
        action: "choose",
        seat: i ? "echo" : "iris",
        beat: 1,
        version: 1,
        bit: 0,
        key: "seat" + i,
      }),
    ),
  );
  const state = await request(path, k);
  assert.equal(state.trace.length, 1);
  assert.equal(state.version, 3);
  for (let i = 0; i < 60; i++) {
    if ((await request(path + "/bulletins", k)).length === 3) {
      console.log(JSON.stringify({ name, version: 3, verified: true }));
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw Error("Projection deadline missed");
})();
