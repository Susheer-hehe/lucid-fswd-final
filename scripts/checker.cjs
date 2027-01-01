// Stand-alone verifier. Only node built-ins, atlas bytes and untrusted proof JSON.
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const eq = (x, y, label) => assert.deepEqual(x, y, label);
const seats = ["iris", "echo"];
function space(a, ws, mode) {
  // A prefix and delivered symbol uniquely determine earlier own choices
  // within one deterministic policy. Enumerate all assignments to those classes.
  let states = [ws.map(() => [0, false, "_"])];
  for (let t = 0; t < a.weights.length; t++) {
    const next = new Map();
    for (const state of states) {
      const keys = new Map();
      const ids = ws.map((w, i) =>
        seats.map((s) => {
          const key =
            s + w[s].slice(0, t + 1) + (s === mode ? "_" : state[i][2]);
          if (!keys.has(key)) keys.set(key, keys.size);
          return keys.get(key);
        }),
      );
      outer: for (let mask = 0; mask < 2 ** keys.size; mask++) {
        const result = [];
        for (let i = 0; i < ws.length; i++) {
          const w = ws[i],
            [score, miss, msg] = state[i],
            bits = ids[i].map((k) => (mask >> k) & 1);
          const tile = w.tiles[t][bits[0] * 2 + bits[1]];
          if (tile === "X" || (miss && tile === "-")) continue outer;
          const signal =
            t + 1 === a.sendAfter && mode !== "silent"
              ? w.link === "lost"
                ? "?"
                : String(bits[seats.indexOf(mode)])
              : msg;
          result.push([
            score + (tile === "+" ? a.weights[t] : 0),
            tile === "-",
            signal,
          ]);
        }
        next.set(JSON.stringify(result), result);
      }
    }
    states = [...next.values()];
  }
  return new Set(states.map((state) => state.map((r) => r[0]).join()));
}
function replay(a, ws, mode, policy) {
  const used = new Set();
  const pay = ws.map((w) => {
    const own = ["", ""];
    let total = 0,
      miss = false;
    for (let t = 0; t < a.weights.length; t++) {
      const bits = seats.map((s, i) => {
        const msg =
          t < a.sendAfter || mode === "silent" || mode === s
            ? "_"
            : w.link === "lost"
              ? "?"
              : own[1 - i][a.sendAfter - 1];
        const key = [s, w[s].substring(0, t + 1), own[i], msg].join("/");
        used.add(key);
        assert([0, 1].includes(policy[key]), "Missing or invalid " + key);
        return policy[key];
      });
      bits.forEach((b, i) => (own[i] += b));
      const tile = w.tiles[t][parseInt(bits.join(""), 2)];
      assert(
        tile !== "X" && !(tile === "-" && miss),
        "Unsafe policy in " + w.id,
      );
      miss = tile === "-";
      if (!miss) total += a.weights[t];
    }
    return total;
  });
  eq(Object.keys(policy).sort(), [...used].sort(), "Unreachable rows");
  return pay;
}
function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}
function fraction(n, d) {
  const g = gcd(n, d);
  return d === g ? String(n / g) : n / g + "/" + d / g;
}
function parse(x) {
  assert(typeof x === "string" && /^\d+(\/\d+)?$/.test(x), "Invalid rational");
  const [n, d = 1n] = x.split("/").map(BigInt);
  assert(d > 0n && x === fraction(n, d), "Unreduced rational");
  return [n, d];
}
function check(bytes, r) {
  eq(
    r.revision,
    crypto.createHash("sha256").update(bytes).digest("hex"),
    "Revision mismatch",
  );
  const a = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
  const { mode, underwater, certificate: c } = r;
  assert(
    ["iris", "echo", "silent"].includes(mode) &&
      typeof underwater === "boolean" &&
      !(underwater && mode === "silent"),
    "Invalid experiment",
  );
  const ws = a.worlds
    .sort((x, y) => (x.id < y.id ? -1 : 1))
    .flatMap((w) =>
      underwater && w.link === "clear" ? [w, { ...w, link: "lost" }] : [w],
    );
  eq(
    r.cases,
    ws.map((w) => w.id + "/" + w.link),
    "Incorrect cases",
  );
  const all = space(a, ws, mode);
  eq(r.stats.count, all.size, "Incorrect coverage count");
  eq(r.witnesses.length, all.size, "Wrong witness count");
  const seen = new Set();
  for (const v of r.witnesses) {
    eq(replay(a, ws, mode, v.policy), v.pay, "False witness");
    seen.add(v.pay.join());
  }
  eq(seen, all, "Incomplete coverage");
  if (!all.size) {
    eq(c, null, "No lottery possible");
    eq(r.pure, null, "Unsafe pure claim");
    return;
  }
  const pure = r.pure;
  eq(replay(a, ws, mode, pure.policy), pure.pay, "False pure vector");
  eq(pure.floor, Math.min(...pure.pay), "Wrong pure floor");
  eq(
    pure.sum,
    pure.pay.reduce((x, y) => x + y),
    "Wrong pure sum",
  );
  for (const { pay } of r.witnesses)
    assert(
      Math.min(...pay) < pure.floor ||
        (Math.min(...pay) === pure.floor &&
          pay.reduce((x, y) => x + y) <= pure.sum),
      "Better pure vector",
    );
  const [n, d] = parse(c.value);
  const tickets = c.support.map((v) => {
    assert(
      typeof v.tickets === "string" && /^[1-9]\d*$/.test(v.tickets),
      "Invalid tickets",
    );
    return BigInt(v.tickets);
  });
  const sum = tickets.reduce((x, y) => x + y, 0n);
  assert(sum > 0n, "Empty support");
  const scores = ws.map(() => 0n);
  c.support.forEach((v, i) => {
    eq(v.probability, fraction(tickets[i], sum), "Ticket probability mismatch");
    eq(replay(a, ws, mode, v.policy), v.pay, "False support scores");
    v.pay.forEach((x, j) => (scores[j] += BigInt(x) * tickets[i]));
  });
  eq(
    c.expected,
    scores.map((x) => fraction(x, sum)),
    "Wrong expectations",
  );
  scores.forEach((x, i) =>
    assert(x * d >= n * sum, "Lower bound fails in " + r.cases[i]),
  );
  eq(
    c.tight,
    r.cases.filter((_, i) => scores[i] * d === n * sum),
    "Wrong tight cases",
  );
  eq(c.worldWeights.length, ws.length, "Wrong q length");
  const q = c.worldWeights.map(parse),
    den = q.reduce((s, [, b]) => s * b, 1n),
    weights = q.map(([x, y]) => x * (den / y));
  eq(
    weights.reduce((x, y) => x + y),
    den,
    "q must sum to one",
  );
  const avg = (v) => v.pay.reduce((s, x, i) => s + BigInt(x) * weights[i], 0n);
  eq(c.upper.length, all.size, "Missing upper bounds");
  r.witnesses.forEach((v, i) => {
    const x = avg(v);
    assert(x * d <= n * den, "Upper bound exceeded by " + v.pay);
    eq(c.upper[i], fraction(x, den), "Wrong average " + i);
  });
  for (const v of c.support) eq(avg(v) * d, n * den, "Support is not tight");
}
module.exports = { check, space, replay };
if (require.main === module) {
  try {
    const r = JSON.parse(
      fs.readFileSync(process.argv[3], "utf8").replace(/^\uFEFF/, ""),
    );
    check(fs.readFileSync(process.argv[2]), r);
    console.log(
      "ACCEPT",
      r.mode,
      r.underwater,
      r.stats.count,
      r.certificate?.value ?? "No safe policy",
    );
  } catch (e) {
    console.error("REJECT", e.message.split("\n")[0]);
    process.exitCode = 1;
  }
}
