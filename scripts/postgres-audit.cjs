const { default: Postgres } = require("embedded-postgres"),
  { spawn } = require("node:child_process"),
  { Client } = require("pg"),
  os = require("node:os"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const password = crypto.randomUUID(),
  port = 56491,
  dir = path.join(os.tmpdir(), "pg-" + crypto.randomUUID());
const pg = new Postgres({
  databaseDir: dir,
  user: "postgres",
  password,
  port,
  persistent: true,
  autoRehydrateSymlinks: true,
  onLog: () => {},
});
const env = {
  ...process.env,
  DATABASE_URL:
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  HOST: "127.0.0.1",
  JWT_SECRET: crypto.randomUUID(),
  ATLAS_FILE: "data/lantern.json",
  DB_FILE: path.join(dir, "forbidden.sqlite"),
};
delete env.REDIS_URL;
const roles = ["keeper", "iris", "echo"],
  tokens = {},
  sleep = (n) => new Promise((r) => setTimeout(r, n)),
  children = [];
for (const r of roles) env[r.toUpperCase() + "_PASSWORD"] = crypto.randomUUID();
const report = { time: new Date().toISOString(), checks: [], failures: [] };
function save() {
  fs.mkdirSync("evidence/distributed", { recursive: true });
  fs.writeFileSync(
    "evidence/distributed/postgres.json",
    JSON.stringify(report, null, 2),
  );
}
const base = (i) => "http://127.0.0.1:" + (3991 + i);
async function api(i, actor, id, body) {
  const r = await fetch(base(i) + (id ? "/api/dive/" + id : "/login"), {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + tokens[actor],
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  return { status: r.status, data: await r.json() };
}
async function launch(i) {
  const child = spawn(process.execPath, ["dist/main.js"], {
    env: { ...env, PORT: String(3991 + i) },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  children.push(child);
  let log = "";
  for (const pipe of [child.stdout, child.stderr])
    pipe.on("data", (d) => (log = (log + d).slice(-8000)));
  for (let n = 0; n < 120; n++) {
    if (child.exitCode !== null) break;
    if (
      await fetch(base(i) + "/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await sleep(100);
  }
  console.error(log.replaceAll(password, "[hidden]").slice(-1600));
  throw Error("API failed to start");
}
async function stop() {
  for (const c of children.splice(0)) if (c.exitCode === null) c.kill();
  await sleep(300);
}
let client;
async function connect() {
  client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
}
const sql = async (q, params) => (await client.query(q, params)).rows;
async function test(name, fn) {
  try {
    await fn();
    report.checks.push(name);
    console.log("PASS", name);
  } catch (e) {
    report.failures.push({ name, error: e.message.slice(0, 400) });
    console.error("FAIL", name, e.message.slice(0, 400));
    process.exitCode = 1;
  }
  save();
}
async function restart() {
  await stop();
  await client.end();
  await pg.stop();
  await pg.start();
  await connect();
  await launch(0);
}
(async () => {
  await pg.initialise();
  await pg.start();
  try {
    await connect();
    report.server = (
      await sql("select version(),current_database(),inet_server_port()")
    )[0];
    console.log(report.server);
    await Promise.all([launch(0), launch(1)]);
    report.migrations = await sql("select * from migrations");
    console.log(report.migrations);
    save();
    for (const role of roles) {
      const r = await api(0, role, null, {
        name: role,
        password: env[role.toUpperCase() + "_PASSWORD"],
      });
      assert.equal(r.status, 201);
      tokens[role] = r.data.token;
    }
    for (let i = 0; i < 120 && !fs.existsSync("scripts/pg-cases.cjs"); i++)
      await sleep(1000);
    await require("./pg-cases.cjs")({
      api,
      test,
      sql,
      report,
      restart,
      env,
      sleep,
    });
  } finally {
    await stop();
    if (client && !client.ended) await client.end().catch(() => {});
    await pg.stop();
    save();
  }
})().catch((e) => {
  console.error(e.message.replaceAll(password, "[hidden]"));
  process.exitCode = 1;
});
