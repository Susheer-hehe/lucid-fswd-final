const { execFileSync } = require("node:child_process"),
  assert = require("node:assert/strict"),
  { login, request } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:8080";
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
const sql = (q) =>
  compose(
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "logic",
    "-d",
    "logic",
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    q,
  );
const wait = (n) => new Promise((r) => setTimeout(r, n));
async function nodes() {
  const ids = new Set();
  for (let n = 0; n < 10; n++) {
    const r = await fetch(base + "/ready");
    assert(r.ok);
    ids.add(r.headers.get("x-node"));
  }
  return [...ids].sort();
}
(async () => {
  const id = "docker-" + Date.now(),
    p = "api/dive/" + id;
  const healthy = compose("ps", "--services", "--filter", "status=running")
    .split("\n")
    .sort();
  console.log("Running", healthy);
  assert.equal(healthy.length, 10);
  assert((await (await fetch(base)).text()).includes("/assets/"));
  assert.equal((await fetch(base + "/metrics")).status, 404);
  const migration = sql("SELECT name FROM migrations");
  assert(migration.includes("Performance1800000000000"));
  console.log("PostgreSQL", sql("SHOW server_version"), migration);
  const both = await nodes();
  assert.equal(both.length, 2);
  console.log("Balanced", both);
  const keeper = await login("keeper"),
    iris = await login("iris"),
    echo = await login("echo");
  await request(p, keeper, {
    action: "open",
    version: 0,
    world: "A",
    channel: "silent",
    key: "open",
  });
  const before = await request(p, echo);
  assert(!("world" in before));
  await request(p, iris, {
    action: "choose",
    key: "one",
    seat: "iris",
    version: 1,
    beat: 1,
    bit: 0,
  });
  assert.deepEqual(await request(p, echo), before);
  assert.equal(
    sql(
      "select count(*) from decision where dive='" +
        id +
        "' and receipt is not null",
    ),
    "2",
  );
  console.log("Sealed with private projection", id);
  compose("stop", "-t", "2", "west");
  try {
    await wait(1000);
    const single = await nodes();
    assert.equal(single.length, 1);
    console.log("Survivor", single);
    const response = await request(p, echo, {
      action: "choose",
      key: "two",
      seat: "echo",
      version: 1,
      beat: 1,
      bit: 1,
    });
    assert.equal(response.beat, 2);
  } finally {
    compose("start", "west");
  }
  await wait(8000);
  const returned = await nodes();
  assert.equal(returned.length, 2);
  console.log("Recovered", returned);
  assert.deepEqual((await request(p, keeper)).trace, [{ iris: 0, echo: 1 }]);
  const abort = new AbortController(),
    r = await fetch(base + "/" + p + "/feed?after=1", {
      headers: { Authorization: "Bearer " + echo },
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
    });
  assert.match(r.headers.get("content-type"), /text\/event-stream/);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  while (!buf.includes("data: ") || !buf.split("data: ")[1].includes("\n")) {
    const z = await reader.read();
    assert(!z.done);
    buf += z.value;
  }
  const view = JSON.parse(buf.split("data: ")[1].split("\n")[0]);
  abort.abort();
  assert.equal(view.version, 3);
  assert(!("world" in view));
  console.log("SSE resumed", view.version);
  for (let i = 0; i < 50; i++) {
    if ((await request(p + "/bulletins", keeper)).length === 3) break;
    await wait(400);
  }
  for (const table of ["decision", "dispatch", "bulletin"])
    assert.equal(
      sql("select count(*) from " + table + " where dive='" + id + "'"),
      "3",
    );
  const group = compose(
    "exec",
    "-T",
    "cache",
    "redis-cli",
    "--json",
    "XINFO",
    "CONSUMERS",
    "lucid:dispatch",
    "loom",
  );
  assert(JSON.parse(group).length >= 2);
  console.log(
    "PASS three durable effects, two Redis consumers, authenticated failover",
  );
})();
