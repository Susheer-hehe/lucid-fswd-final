const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { spawn } = require("node:child_process"),
  os = require("node:os"),
  path = require("node:path");
const roles = ["keeper", "iris", "echo"],
  dir = "evidence/performance/";
fs.mkdirSync(dir, { recursive: true });
const save = (name, data) =>
  fs.writeFileSync(dir + name + ".json", JSON.stringify(data, null, 2));
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const base = "http://127.0.0.1:3971";
const secret = () => crypto.randomUUID().replaceAll("-", "");
const env = { ...process.env, JWT_SECRET: secret(), LUCID_TEST_DRAW: "1" };
delete env.DATABASE_URL;
delete env.REDIS_URL;
delete env.INTERNAL_METRICS;
env.HOST = "127.0.0.1";
for (const role of roles) env[role.toUpperCase() + "_PASSWORD"] = secret();
const password = (role) => env[role.toUpperCase() + "_PASSWORD"];
const tokens = {};
async function api(role, id, body, suffix = "", host = base, code) {
  const response = await fetch(
    host + (id ? "/api/dive/" + id + suffix : "/login"),
    {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + tokens[role],
      },
      body: JSON.stringify(body),
    },
  );
  const data = await response.json();
  if (code) assert.equal(response.status, code, JSON.stringify(data));
  else if (!response.ok) throw Error(JSON.stringify(data));
  return data;
}
async function execute(atlas, record) {
  for (const role of roles) {
    const res = await fetch(base + "/metrics", {
      headers: { Authorization: "Bearer " + tokens[role] },
    });
    assert.equal(res.status, role === "keeper" ? 200 : 403);
    await res.text();
  }
  const actions = require("../data/" + record + ".json");
  const logs = [];
  for (const type of ["normal", "reverse", "official", "live"]) {
    const id = record + "-" + type,
      official = type === "official" || type === "live",
      history = [];
    const views = async () =>
      Object.fromEntries(
        await Promise.all(roles.map(async (r) => [r, await api(r, id)])),
      );
    history.push(await views());
    const list = structuredClone(actions);
    if (type === "reverse")
      for (let i = 1; i < list.length - 1; i += 2)
        [list[i], list[i + 1]] = [list[i + 1], list[i]];
    for (const [i, a] of list.entries()) {
      const actor = a.seat || "keeper",
        before = history.at(-1)[actor];
      if (official && i === 0)
        Object.assign(a, {
          kind: "official",
          channel: atlas === "lantern" ? "silent" : "iris",
          ...(type === "official" ? { testTicket: 0 } : {}),
        });
      if (a.seat) {
        a.beat = before.beat;
        if (official) a.bit = before.prescribed;
      }
      const cmd = { ...a, key: "step-" + i, version: before.version };
      if (official && i === 1)
        await api(
          actor,
          id,
          { ...cmd, key: "invalid", bit: 1 - cmd.bit },
          "",
          base,
          400,
        );
      const next = await api(actor, id, cmd);
      if (i === 0 && official) {
        const proof = require(
          "../evidence/" + atlas + "/" + a.channel + ".json",
        );
        assert.equal(next.draw.test, type === "official");
        assert.deepEqual(next.draw.certificate, proof.certificate);
        require("./checker.cjs").check(
          fs.readFileSync("data/" + atlas + ".json"),
          proof,
        );
        assert.deepEqual((await api(actor, id, cmd)).draw, next.draw);
        assert.deepEqual((await api(actor, id)).draw, next.draw);
        await api(actor, id, { ...cmd, key: "redraw" }, "", base, 409);
      }
      const after = await views();
      if (i % 2 === 1 && a.seat) {
        const partner = a.seat === "iris" ? "echo" : "iris";
        assert.deepEqual(after[partner], history.at(-1)[partner]);
      }
      history.push(after);
    }
    const events = await api("keeper", id, undefined, "/events");
    assert.equal(events.length, 8);
    assert(history.at(-1).iris.review.verified);
    assert.deepEqual(
      await api("iris", id, undefined, "?at=1"),
      history[1].iris,
    );
    logs.push(history);
    save(id, {
      history,
      journal: events.map(({ version, actor, command }) => ({
        version,
        actor,
        command,
      })),
    });
  }
  assert.deepEqual(logs[0].at(-1), logs[1].at(-1));
  const comparison = [];
  for (let v = 1; v <= 8; v++) {
    const [normal, reverse] = logs.slice(0, 2).map((h) => h[v].keeper);
    assert.deepEqual(normal.trace, reverse.trace);
    if ([2, 4, 6].includes(v))
      assert.notDeepEqual(normal.pending, reverse.pending);
    else assert.deepEqual(normal, reverse);
    comparison.push({
      version: v,
      normal: normal.pending,
      reverse: reverse.pending,
      completed: normal.trace.length,
      phase: normal.phase,
    });
  }
  save("comparison-" + record, comparison);
  console.log(
    "PASS",
    record,
    "normal, reversed, official, retry and projection",
  );
}
async function serve(atlas, replica, task) {
  const children = [];
  const old = { ...env };
  const dbfile = path.join(os.tmpdir(), crypto.randomUUID() + ".sqlite");
  try {
    for (const port of replica ? [3971, 3972] : [3971]) {
      const child = spawn(process.execPath, ["dist/main.js"], {
        env: {
          ...old,
          ATLAS_FILE: "data/" + atlas + ".json",
          DB_FILE: dbfile,
          PORT: String(port),
        },
        windowsHide: true,
        stdio: ["ignore", "ignore", "inherit"],
      });
      children.push(child);
      for (let n = 0; n < 100; n++) {
        if (
          await fetch("http://127.0.0.1:" + port + "/health")
            .then((r) => r.ok)
            .catch(() => false)
        )
          break;
        await sleep(100);
      }
    }
    for (const name of roles)
      tokens[name] = (
        await api(name, null, { name, password: password(name) })
      ).token;
    await task();
  } finally {
    for (const c of children) c.kill();
    await sleep(400);
  }
}
async function run() {
  if (!process.argv.includes("--browser")) {
    await serve("lantern", false, () => execute("lantern", "canal"));
    await serve("tidal", false, () => execute("tidal", "tide"));
  }
  if (process.argv.includes("--records")) return;
  const Postgres = require("embedded-postgres").default,
    pw = secret();
  const cluster = new Postgres({
    databaseDir: path.join(os.tmpdir(), crypto.randomUUID()),
    user: "postgres",
    password: pw,
    port: 56487,
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await cluster.initialise();
  await cluster.start();
  try {
    const client = cluster.getPgClient();
    await client.connect();
    await client.query(fs.readFileSync("ops/schema.sql", "utf8"));
    await client.end();
    env.DATABASE_URL =
      "postgres://postgres:" + pw + "@127.0.0.1:56487/postgres";
    await serve("tidal", true, () =>
      require("./curtain.cjs")({ api, base, tokens, password, save, sleep }),
    );
  } finally {
    await cluster.stop();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
