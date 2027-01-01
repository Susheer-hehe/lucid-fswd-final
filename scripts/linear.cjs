// Independent rehearsal specification. No application imports.
const equal = require("node:util").isDeepStrictEqual,
  fs = require("node:fs");
function verify(file) {
  const { atlas, revision, initial, final } = file;
  const ops = file.operations
    .slice()
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  if (ops.length > 8) throw Error("At most eight invocations");
  const clean = (x) => JSON.parse(JSON.stringify(x));
  function projection(s, actor) {
    const w = atlas.worlds.find((w) => w.id === s.world),
      t = s.trace.length;
    if (!w) return { phase: s.phase, version: s.version, title: atlas.title };
    function signal(role, n) {
      const prefix = w[role].slice(0, n + 1),
        own = s.trace
          .slice(0, n)
          .map((f) => f[role])
          .join("");
      const message =
        n < atlas.sendAfter || role === s.channel || s.channel === "silent"
          ? "_"
          : w.link === "lost"
            ? "?"
            : String(s.trace[atlas.sendAfter - 1][s.channel]);
      return {
        prefix,
        own,
        message,
        key: [role, prefix, own, message].join("/"),
      };
    }
    if (actor !== "keeper" && s.phase !== "Published") {
      const submitted = actor in s.pending;
      return {
        phase: s.phase,
        kind: "rehearsal",
        revision,
        title: atlas.title,
        channel: s.channel,
        table: null,
        prescribed: null,
        beat: t + 1,
        version: 1 + 2 * t + Number(submitted),
        submitted,
        signal: signal(actor, t),
      };
    }
    let total = 0,
      last = false,
      fracture = null;
    const log = s.trace.map((f, j) => {
      const pair = String(f.iris) + f.echo,
        index = parseInt(pair, 2),
        tile = w.tiles[j][index],
        points = tile === "+" ? atlas.weights[j] : 0;
      total += points;
      if (!fracture && (tile === "X" || (last && tile === "-")))
        fracture =
          "Beat " + (j + 1) + (tile === "X" ? ": X" : ": consecutive misses");
      last = tile === "-";
      return {
        beat: j + 1,
        signals: [w.iris[j], w.echo[j]],
        pair,
        index,
        tile,
        points,
        total,
        broken: !!fracture,
        fracture,
      };
    });
    const result = {
      total,
      eligible: t === atlas.weights.length && !fracture ? total : null,
      broken: !!fracture,
      fracture,
      log,
    };
    const response = { ...s, title: atlas.title, result };
    if (s.phase === "Published")
      response.review = {
        verified: true,
        histories: s.trace.map((f, j) =>
          ["iris", "echo"].map((seat) => ({
            ...signal(seat, j),
            seat,
            choice: f[seat],
          })),
        ),
      };
    return clean(response);
  }
  function attempt(s, receipts, o) {
    const c = o.args,
      who = o.actor,
      key = who + ":" + c.key;
    const prior = receipts[key];
    const deny = (status, message) => ({
      status,
      body: {
        statusCode: status,
        message,
        error: status === 403 ? "Forbidden" : "Conflict",
      },
    });
    if (prior)
      return equal(prior.args, c) ? prior.response : deny(409, "Key taken");
    if (who !== (c.action === "choose" ? c.seat : "keeper"))
      return deny(403, "Forbidden");
    if (
      c.action === "choose"
        ? c.beat !== s.trace.length + 1
        : c.version !== s.version
    )
      return deny(409, "Snapshot changed");
    if (c.action === "open" && s.phase === "Asleep")
      Object.assign(s, {
        kind: "rehearsal",
        revision,
        world: c.world,
        channel: c.channel || "silent",
        phase: "Dreaming",
      });
    else if (c.action === "choose" && s.phase === "Dreaming") {
      if (who in s.pending) return deny(409, "Seat unavailable");
      s.pending[who] = c.bit;
      if (Object.keys(s.pending).length === 2) {
        s.trace.push(s.pending);
        s.pending = {};
        if (s.trace.length === atlas.weights.length) s.phase = "Awake";
      }
    } else if (c.action === "publish" && s.phase === "Awake")
      s.phase = "Published";
    else return deny(409, "Unavailable decision");
    s.version++;
    const response = { status: 201, body: projection(s, who) };
    receipts[key] = { args: c, response };
    return response;
  }
  function search(list, checkFinal) {
    const contradictions = [];
    function visit(s, receipts, left, order) {
      if (!left.length) {
        if (!checkFinal || equal(projection(s, "keeper"), final)) return order;
        contradictions.push({ order, reason: "final state" });
        return;
      }
      for (const o of left) {
        if (left.some((p) => p !== o && p.end < o.start)) continue;
        const next = structuredClone(s),
          r = structuredClone(receipts);
        const expected = o.response ?? o.receipt;
        if (expected && !equal(attempt(next, r, o), expected)) {
          contradictions.push({
            order,
            id: o.id,
            version: s.version,
            reason: "response",
          });
          continue;
        }
        const result = visit(
          next,
          r,
          left.filter((x) => x !== o),
          order.concat(o.id),
        );
        if (result) return result;
      }
    }
    const order = visit(structuredClone(initial), {}, list, []);
    return { order, contradictions };
  }
  const full = search(ops, true);
  if (full.order) return { legal: true, order: full.order };
  for (let n = 1; n <= ops.length; n++) {
    const prefix = ops.slice(0, n),
      r = search(prefix, n === ops.length);
    if (!r.order)
      return { legal: false, prefix, contradictions: r.contradictions };
  }
}
module.exports = verify;
if (require.main === module) {
  const result = verify(JSON.parse(fs.readFileSync(process.argv[2])));
  console.log(JSON.stringify(result, null, 2));
  if (!result.legal) process.exitCode = 1;
}
