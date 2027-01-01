import {
  Atlas,
  Frame,
  Policy,
  Seat,
  World,
  enumerate,
  evaluate,
  score,
  seats,
  cue,
  readAtlas,
} from "./logic";
import { compare, lottery } from "./lottery";
import { randomInt } from "node:crypto";
const pairs = ["00", "01", "10", "11"];
const frame = (i: number) => ({ iris: i >> 1, echo: i % 2 });
export function keeper(a: Atlas) {
  const paths = a.worlds.map((w) => {
    let best: Frame[] = [];
    let max: number | null = null;
    for (let i = 0; i < 4 ** a.weights.length; i++) {
      const trace = a.weights.map((_, t) => frame((i >> (2 * t)) & 3));
      const s = score(w, trace, a);
      if (s.eligible !== null && (max === null || s.total > max)) {
        max = s.total;
        best = trace;
      }
    }
    return { world: w.id, max, trace: best, replay: score(w, best, a).log };
  });
  const impossible = paths.filter((p) => p.max === null).map((p) => p.world);
  const conflicts = ["silent", "iris", "echo"].map((mode) => {
    const seen = new Map<string, { world: string; bit: number }>();
    for (const [i, p] of paths.entries())
      for (const [t, f] of p.trace.entries())
        for (const s of seats) {
          const key = cue(a.worlds[i], s, p.trace.slice(0, t), mode, a).key,
            prior = seen.get(key),
            choice = { world: p.world, bit: f[s] };
          if (prior && prior.bit !== f[s]) return { mode, key, prior, choice };
          seen.set(key, choice);
        }
    return { mode, implementable: !impossible.length };
  });
  return {
    paths,
    impossible,
    conflicts,
    floor: impossible.length ? null : Math.min(...paths.map((p) => p.max!)),
  };
}
export function information(a: Atlas, mode: string, p: Policy) {
  const { rows } = evaluate(p, mode, a);
  return a.weights.map((_, t) =>
    a.worlds.map((w, i) => {
      const row = rows[i],
        miss = t > 0 && row.log[t - 1].tile === "-";
      return {
        world: w.id,
        link: w.link,
        iris: row.keys[2 * t],
        echo: row.keys[2 * t + 1],
        allowed: pairs.filter(
          (_, j) => w.tiles[t][j] === "+" || (!miss && w.tiles[t][j] === "-"),
        ),
        chosen: row.log[t].pair,
      };
    }),
  );
}
// Fix every earlier action and the disputed row only. Test subsets by size then ID.
export function dispute(a: Atlas, mode: string, prefix: Policy) {
  const run = (worlds: World[]) =>
    enumerate({ ...a, worlds }, mode, prefix, true).vectors[0];
  const continuation = run(a.worlds);
  if (continuation) return { prefix, continuation };
  function subset(
    start: number,
    n: number,
    chosen: World[],
  ): string[] | undefined {
    if (!n) return run(chosen) ? undefined : chosen.map((w) => w.id);
    for (let j = start; j <= a.worlds.length - n; j++) {
      const result = subset(j + 1, n - 1, [...chosen, a.worlds[j]]);
      if (result) return result;
    }
  }
  for (let n = 1; n <= a.worlds.length; n++) {
    const obstruction = subset(0, n, []);
    if (obstruction) return { prefix, obstruction };
  }
  throw Error("Inconsistent subset search");
}
export function draw(support: { tickets: string; policy: Policy }[]) {
  const total = support.reduce((s, e) => s + BigInt(e.tickets), 0n);
  if (total <= 0n) throw Error("Empty lottery");
  let ticket: bigint;
  const bits = total.toString(2).length;
  do {
    ticket = 0n;
    for (let i = 0; i < bits; i++) ticket = ticket * 2n + BigInt(randomInt(2));
  } while (ticket >= total);
  for (const [i, e] of support.entries()) {
    ticket -= BigInt(e.tickets);
    if (ticket < 0n) return i;
  }
  throw Error("Invalid draw");
}
export function solve(
  data: Atlas,
  revision: string,
  mode: string,
  underwater = false,
) {
  const a = {
    ...data,
    worlds: data.worlds.flatMap((w) =>
      underwater && w.link === "clear" ? [w, { ...w, link: "lost" }] : [w],
    ),
  };
  const cases = a.worlds.map((w) => w.id + "/" + w.link);
  const { vectors, ...stats } = enumerate(a, mode);
  const best = vectors[0],
    certificate = lottery(vectors, cases);
  const pure = best
    ? {
        ...best,
        atFloor: cases.filter((_, i) => best.pay[i] === best.floor),
        replays: evaluate(best.policy, mode, a).rows,
        map: information(a, mode, best.policy),
      }
    : null;
  const key = pure?.map[0][0].iris;
  return {
    revision,
    mode,
    underwater,
    cases,
    stats,
    pure,
    certificate,
    status: best ? "Safe" : "No safe policy",
    dispute: !underwater
      ? dispute(a, mode, key ? { [key]: 1 - best.policy[key] } : {})
      : undefined,
    witnesses: vectors.map((v) => ({ pay: v.pay, policy: v.policy })),
  };
}
export function report(src: ReturnType<typeof readAtlas>) {
  const { data, revision } = src;
  const runs = ["silent", "iris", "echo", "iris", "echo"].map((mode, i) =>
    solve(data, revision, mode, i >= 3),
  );
  const silent = runs[0].certificate?.value;
  let recommended: string | null = null,
    highest: string | undefined;
  const summary = runs.map((r, i) => {
    const value = r.certificate?.value;
    if (i < 3 && value && (!highest || compare(value, highest))) {
      highest = value;
      recommended = r.mode;
    }
    return {
      mode: r.mode,
      underwater: r.underwater,
      count: r.stats.count,
      pure: r.pure?.floor ?? null,
      value: value ?? null,
      gain: value && silent ? compare(value, silent, true) : null,
      worst: r.certificate?.tight,
    };
  });
  return { source: src, keeper: keeper(data), summary, recommended, runs };
}
