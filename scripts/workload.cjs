const { login, request } = require("./rehearsal.cjs"),
  fs = require("node:fs"),
  os = require("node:os"),
  { execFileSync } = require("node:child_process");
const url = process.env.BASE_URL || "http://127.0.0.1:3000",
  fault = process.argv.includes("--fault");
const dir = "evidence/distributed/";
fs.mkdirSync(dir, { recursive: true });
const label = fault ? "fault" : "healthy",
  seed = 301;
let x = seed;
const random = () => (x = (1664525 * x + 1013904223) >>> 0) / 2 ** 32;
const pause = (n) => new Promise((r) => setTimeout(r, n));
async function pool(list, count, work) {
  let index = 0;
  await Promise.all(
    Array.from({ length: count }, async (_, client) => {
      while (index < list.length) await work(list[index++], client);
    }),
  );
}
(async () => {
  const tokens = {};
  for (const r of ["keeper", "iris", "echo"]) tokens[r] = await login(r);
  const atlas = await request("api/atlas", tokens.keeper),
    id = label + "-" + Date.now() + "-",
    paths = Array.from({ length: 150 }, (_, i) => "api/dive/" + id + i);
  await pool(paths, 15, (p) =>
    request(p, tokens.keeper, {
      action: "open",
      key: "open",
      version: 0,
      world: atlas.worlds[0].id,
      channel: "silent",
    }),
  );
  const samples = [],
    timeline = [],
    start = performance.now(),
    clock = () => performance.now() - start;
  const event = (e, more = {}) =>
    timeline.push({ at: clock(), event: e, ...more });
  function compose(...args) {
    execFileSync("docker", ["compose", ...args], { stdio: "inherit" });
    event(args.join(" "));
  }
  const cmds = paths.map(() =>
    ["iris", "echo"].map((seat) => ({
      action: "choose",
      version: 1,
      beat: 1,
      key: seat,
      seat,
      bit: Math.floor(random() * 2),
    })),
  );
  async function send(type, client, i, body, suffix = "") {
    const role =
        body?.seat || (type === "live" || type === "warm" ? "iris" : "keeper"),
      path = paths[i] + suffix;
    const row = { type, client, path, role, body, at: clock(), status: 0 };
    try {
      const res = await fetch(url + "/" + path, {
        method: body ? "POST" : "GET",
        signal: AbortSignal.timeout(6000),
        headers: {
          Authorization: "Bearer " + tokens[role],
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      row.status = res.status;
      if (type === "job") row.job = data.id;
    } catch (e) {
      row.error = e.name;
    }
    row.ms = clock() - row.at;
    if (type !== "warm") samples.push(row);
  }
  const list = (n) => Array.from({ length: n }, (_, i) => i);
  await pool(list(100), 30, (i, c) => send("warm", c, i));
  event("warm reads finished");
  try {
    if (fault) {
      compose("stop", "west");
      compose("pause", "loom", "loom2");
    }
    await pool(list(150), 15, (i, c) =>
      Promise.all(cmds[i].map((cmd, j) => send("choice", 2 * c + j, i, cmd))),
    );
    if (fault) {
      await sendAlert();
      compose("start", "west");
    }
    const mix = [
      ...list(100).map((i) => ["retry", i, cmds[i][0]]),
      ...list(100).map((i) => ["history", i, null, "?at=1"]),
      ...list(20).map((i) => [
        "job",
        i,
        { sequence: 0, channel: "silent" },
        "/jobs",
      ]),
      ...list(20).map((i) => ["conflict", i, { ...cmds[i][0], key: "late" }]),
      ...list(940).map((i) => ["live", i % 150]),
    ];
    for (let j = mix.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [mix[j], mix[k]] = [mix[k], mix[j]];
    }
    await pool(mix, 30, ([type, i, body, suffix], c) =>
      send(type, c, i, body, suffix),
    );
  } finally {
    if (fault) {
      compose("unpause", "loom", "loom2");
      compose("start", "west");
    }
  }
  async function sendAlert() {
    const p = paths[0];
    for (let beat = 2; beat <= atlas.weights.length; beat++)
      for (const seat of ["iris", "echo"])
        await request(p, tokens[seat], {
          action: "choose",
          seat,
          beat,
          version: 2 * beat - 1,
          key: seat + beat,
          bit: 0,
        });
    await request(p, tokens.keeper, {
      action: "publish",
      key: "release",
      version: 2 * atlas.weights.length + 1,
    });
    await pause(35000);
    const text = execFileSync(
      "docker",
      [
        "compose",
        "exec",
        "-T",
        "prometheus",
        "wget",
        "-qO-",
        "http://localhost:9090/api/v1/alerts",
      ],
      { encoding: "utf8" },
    );
    event("alert snapshot", { alerts: JSON.parse(text).data.alerts });
  }
  const ok = (r) => r.status >= 200 && r.status < 300,
    live = samples
      .filter((r) => r.type === "live" && ok(r))
      .map((r) => r.ms)
      .sort((a, b) => a - b);
  const conflicts = samples.filter(
    (r) => r.type === "conflict" && r.status === 409,
  ).length;
  const report = {
    seed,
    label,
    id,
    dataset: atlas.revision,
    cpu: os.cpus()[0].model,
    cores: os.cpus().length,
    ram: os.totalmem(),
    platform: os.platform(),
    node: process.version,
    warm: 100,
    clients: 30,
    count: samples.length,
    conflicts,
    timeouts: samples.filter((r) => r.error === "TimeoutError").length,
    unexpectedRate:
      (samples.filter((r) => !ok(r)).length - conflicts) / samples.length,
    p95: live[Math.ceil(0.95 * live.length) - 1],
    timeline,
    samples,
  };
  const save = () =>
    fs.writeFileSync(dir + label + ".json", JSON.stringify(report, null, 2));
  save();
  await pool(paths, 10, async (p) => {
    const journal = await request(p + "/events", tokens.keeper);
    let projected = 0;
    for (let n = 0; n < 60; n++) {
      projected = (await request(p + "/bulletins", tokens.keeper)).length;
      if (projected === journal.length) break;
      await pause(500);
    }
    event("reconcile", {
      p,
      unique: new Set(journal.map((r) => r.key)).size,
      decisions: journal.length,
      receipts: journal.filter((r) => r.receipt).length,
      pairs: journal.at(-1).snapshot.trace.length,
      projected,
    });
  });
  save();
  console.log({
    count: report.count,
    p95: report.p95,
    unexpectedRate: report.unexpectedRate,
  });
})();
