const fs = require("node:fs");
const [
  file = "data/lantern.json",
  channel = "silent",
  action = "catalogue",
  arg,
] = process.argv.slice(2);
process.env.ATLAS_FILE = file;
const { atlas, search, evaluate, mix } = require("../dist/logic");
function lottery() {
  const { solve } = require("../dist/theatre"),
    { source } = require("../dist/logic");
  return solve(atlas, source.revision, channel, arg === "loss");
}
function run() {
  switch (action) {
    case "catalogue":
      return search(channel);
    case "lottery":
      return lottery();
    case "check": {
      const doc = JSON.parse(fs.readFileSync(arg, "utf8"));
      return {
        summary: mix(doc.entries, channel),
        entries: doc.entries.map((p) => evaluate(p.policy, channel)),
      };
    }
    default:
      throw Error("Use catalogue, lottery or check");
  }
}
console.log(JSON.stringify(run(), null, 2));
