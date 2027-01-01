const fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const { readAtlas } = require("../dist/logic"),
  { report, draw } = require("../dist/theatre");
function analyse(file, folder) {
  const bytes = fs.readFileSync(file),
    src = readAtlas(bytes);
  const dir = folder || path.join("evidence", src.revision);
  fs.mkdirSync(dir, { recursive: true });
  const raw = path.join(dir, src.revision + ".json");
  if (!fs.existsSync(raw)) fs.writeFileSync(raw, bytes, { flag: "wx" });
  if (!fs.readFileSync(raw).equals(bytes)) throw Error("Revision collision");
  fs.writeFileSync(path.join(dir, "canonical.json"), src.canonical);
  const { runs, source, ...overview } = report(src);
  const save = (name, data) => {
    const file = path.join(dir, name + ".json");
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    return file;
  };
  const verify = (file, expected) => {
    const result = spawnSync(
      process.execPath,
      [path.join(__dirname, "checker.cjs"), raw, file],
      { encoding: "utf8" },
    );
    const message = (result.stdout || result.stderr).trim();
    console.log(message);
    if (
      result.status !== expected ||
      !message.startsWith(expected ? "REJECT" : "ACCEPT")
    )
      throw Error("Unexpected checker result");
    return message;
  };
  const checks = [];
  for (const run of runs) {
    const name = run.mode + (run.underwater ? "-loss" : "");
    checks.push(verify(save(name, run), 0));
    if (run.underwater && run.mode === "iris" && run.certificate) {
      const altered = structuredClone(run);
      altered.certificate.value = "999";
      checks.push(verify(save("altered", altered), 1));
    }
  }
  save("overview", {
    revision: src.revision,
    ...overview,
    checks,
    metrics: runs.map((r) => ({
      mode: r.mode,
      underwater: r.underwater,
      ...r.stats,
    })),
  });
  console.table(overview.summary.map(({ worst, ...s }) => s));
  console.log(
    "Keeper",
    overview.keeper.floor,
    "Recommended",
    overview.recommended,
    "Folder",
    dir,
  );
}
if (process.argv[2] === "draw") {
  const r = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const i = draw(r.certificate.support);
  console.log(
    JSON.stringify(
      { index: i, policy: r.certificate.support[i].policy },
      null,
      2,
    ),
  );
} else if (process.argv[2]) analyse(process.argv[2], process.argv[3]);
else
  for (const f of ["lantern", "tidal"])
    analyse("data/" + f + ".json", "evidence/" + f);
