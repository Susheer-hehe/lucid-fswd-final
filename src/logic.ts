import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
export type Seat = "iris" | "echo";
export type World = {
  id: string;
  place: string;
  iris: string;
  echo: string;
  link: string;
  tiles: string[];
};
export type Atlas = {
  title: string;
  weights: number[];
  sendAfter: number;
  worlds: World[];
};
export type Frame = Record<Seat, number>;
export type Policy = Record<string, number>;
export const seats: Seat[] = ["iris", "echo"];
export function validate(a: Atlas) {
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new BadRequestException(msg);
  };
  const shape = (x: object, keys: string) =>
    check(
      x &&
        typeof x === "object" &&
        !Array.isArray(x) &&
        Object.keys(x).sort().join() === keys,
      "Invalid fields: expected " + keys,
    );
  const name = (x: string) => typeof x === "string" && x.trim().length > 0;
  shape(a, "sendAfter,title,weights,worlds");
  check(
    name(a.title) &&
      Array.isArray(a.weights) &&
      [2, 3].includes(a.weights.length) &&
      a.weights.every((x) => Number.isInteger(x) && x >= 1 && x <= 9),
    "Invalid title or weights",
  );
  const h = a.weights.length;
  check(
    Number.isInteger(a.sendAfter) && a.sendAfter >= 1 && a.sendAfter < h,
    "Invalid sendAfter",
  );
  check(
    Array.isArray(a.worlds) && a.worlds.length >= 2 && a.worlds.length <= 8,
    "Expected 2–8 worlds",
  );
  const ids = new Set();
  for (const w of a.worlds) {
    shape(w, "echo,id,iris,link,place,tiles");
    check(
      typeof w.id === "string" &&
        /^[A-Z]$/.test(w.id) &&
        !ids.has(w.id) &&
        name(w.place),
      "Invalid or duplicate world",
    );
    ids.add(w.id);
    check(
      seats.every(
        (s) =>
          typeof w[s] === "string" && w[s].length === h && /^[01]+$/.test(w[s]),
      ) && ["lost", "clear"].includes(w.link),
      "Invalid signals or link",
    );
    check(
      Array.isArray(w.tiles) &&
        w.tiles.length === h &&
        w.tiles.every((t) => typeof t === "string" && /^[+X-]{4}$/.test(t)),
      "Invalid tiles",
    );
  }
  return { ...a, worlds: [...a.worlds].sort((x, y) => (x.id < y.id ? -1 : 1)) };
}
export function readAtlas(bytes: Buffer) {
  let a: Atlas;
  try {
    a = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
  } catch {
    throw new BadRequestException("Invalid UTF-8 JSON");
  }
  const data = validate(a);
  const canonical = JSON.stringify(data, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
  return {
    data,
    canonical,
    original: bytes.toString("base64"),
    revision: createHash("sha256").update(bytes).digest("hex"),
  };
}
export const source = readAtlas(
  readFileSync(process.env.ATLAS_FILE || "data/lantern.json"),
);
export const atlas = source.data;
export function cue(
  w: World,
  seat: Seat,
  trace: Frame[],
  channel: string,
  a = atlas,
) {
  const t = trace.length;
  const message =
    channel !== "silent" && channel !== seat && t >= a.sendAfter
      ? w.link === "lost"
        ? "?"
        : String(trace[a.sendAfter - 1][channel as Seat])
      : "_";
  const prefix = w[seat].slice(0, t + 1),
    own = trace.map((f) => f[seat]).join("");
  return { prefix, own, message, key: [seat, prefix, own, message].join("/") };
}
export function score(w: World, trace: Frame[], a = atlas) {
  let total = 0,
    lastMiss = false,
    fracture: string | null = null;
  const log = trace.map(({ iris, echo }, i) => {
    if (
      i >= a.weights.length ||
      ![0, 1].includes(iris) ||
      ![0, 1].includes(echo)
    )
      throw new BadRequestException("Invalid trace");
    const index = 2 * iris + echo,
      tile = w.tiles[i][index];
    if (!fracture && (tile === "X" || (tile === "-" && lastMiss)))
      fracture =
        "Beat " + (i + 1) + (tile === "X" ? ": X" : ": consecutive misses");
    lastMiss = tile === "-";
    const points = tile === "+" ? a.weights[i] : 0;
    total += points;
    return {
      beat: i + 1,
      signals: [w.iris[i], w.echo[i]],
      pair: "" + iris + echo,
      index,
      tile,
      points,
      total,
      broken: !!fracture,
      fracture,
    };
  });
  return {
    total,
    eligible: fracture || trace.length !== a.weights.length ? null : total,
    broken: !!fracture,
    fracture,
    log,
  };
}
export function play(w: World, p: Policy, channel: string, a = atlas) {
  const trace: Frame[] = [],
    keys: string[] = [];
  for (const _ of a.weights) {
    const f = { iris: 0, echo: 0 };
    for (const seat of seats) {
      const k = cue(w, seat, trace, channel, a).key;
      keys.push(k);
      if (p[k] !== 0 && p[k] !== 1)
        return { need: k, trace, keys, ...score(w, trace, a) };
      f[seat] = p[k];
    }
    trace.push(f);
  }
  return { need: null, trace, keys, ...score(w, trace, a) };
}
export function evaluate(p: Policy, channel: string, a = atlas) {
  if (!["iris", "echo", "silent"].includes(channel) || !p)
    throw new BadRequestException("Invalid mode or policy");
  const rows = a.worlds.map((w) => ({
    world: w.id,
    link: w.link,
    ...play(w, p, channel, a),
  }));
  const pay = rows.map((r) => r.total),
    safe = rows.every((r) => r.eligible !== null);
  return {
    rows,
    pay,
    safe,
    floor: safe ? Math.min(...pay) : null,
    sum: safe ? pay.reduce((x, y) => x + y, 0) : null,
  };
}
export function canonical(p: Policy) {
  return Object.keys(p)
    .sort()
    .map((k) => k + "=" + p[k])
    .join("\n");
}
export type Witness = {
  pay: number[];
  policy: Policy;
  table: string;
  floor: number;
  sum: number;
};
export function enumerate(
  a: Atlas,
  channel: string,
  fixed: Policy = {},
  first = false,
) {
  const start = performance.now(),
    front = new Map<string, Witness>(),
    p: Policy = {},
    traces: Frame[][] = a.worlds.map(() => []);
  let explored = 0,
    equivalent = 0,
    fractures = 0,
    complete = 0;
  function beat(t: number, pay: number[], miss: boolean[]): boolean {
    if (t === a.weights.length) {
      complete++;
      const id = pay.join(),
        old = front.get(id),
        table = canonical(p);
      if (!old || table < old.table)
        front.set(id, {
          pay,
          policy: { ...p },
          table,
          floor: Math.min(...pay),
          sum: pay.reduce((x, y) => x + y),
        });
      return first;
    }
    const pairs = a.worlds.map((w, i) =>
      seats.map((s) => cue(w, s, traces[i], channel, a).key),
    );
    const keys = [...new Set(pairs.flat())].sort();
    const outcomes = new Set<string>();
    function assign(j: number): boolean {
      explored++;
      if (j < keys.length) {
        const k = keys[j];
        for (const bit of fixed[k] === undefined ? [0, 1] : [fixed[k]]) {
          p[k] = bit;
          if (assign(j + 1)) return true;
        }
        delete p[k];
        return false;
      }
      const frames = pairs.map(([i, e]) => ({ iris: p[i], echo: p[e] }));
      const next: number[] = [],
        lost: boolean[] = [];
      for (const [i, f] of frames.entries()) {
        const c = a.worlds[i].tiles[t][2 * f.iris + f.echo];
        if (c === "X" || (c === "-" && miss[i])) {
          fractures++;
          return false;
        }
        next.push(pay[i] + (c === "+" ? a.weights[t] : 0));
        lost.push(c === "-");
      }
      // A changed own bit only renames descendants of its current key.
      // Keep the earliest assignment for identical misses and delivered bits.
      if (!Object.keys(fixed).length) {
        const messages =
          t + 1 === a.sendAfter && channel !== "silent"
            ? frames
                .map((f, i) =>
                  a.worlds[i].link === "clear" ? f[channel as Seat] : "?",
                )
                .join("")
            : "";
        const outcome = lost.join() + "/" + messages;
        if (outcomes.has(outcome)) {
          equivalent++;
          return false;
        }
        outcomes.add(outcome);
      }
      traces.forEach((tr, i) => tr.push(frames[i]));
      const done = beat(t + 1, next, lost);
      traces.forEach((tr) => tr.pop());
      return done;
    }
    return assign(0);
  }
  beat(
    0,
    a.worlds.map(() => 0),
    [],
  );
  const vectors = [...front.values()].sort(
    (x, y) =>
      y.floor - x.floor || y.sum - x.sum || (x.table < y.table ? -1 : 1),
  );
  return {
    explored,
    equivalent,
    fractures,
    complete,
    count: vectors.length,
    vectors,
    ms: performance.now() - start,
    peakRSSKiB: process.resourceUsage().maxRSS,
  };
}
export function search(channel: string) {
  const { vectors, ...stats } = enumerate(atlas, channel);
  return {
    ...stats,
    leaders: vectors
      .slice(0, 12)
      .map((v) => ({ ...v, ...evaluate(v.policy, channel) })),
  };
}
export function mix(
  entries: { weight: number; policy: Policy }[],
  channel: string,
) {
  if (
    !entries.length ||
    entries.some(
      (e) =>
        !Number.isSafeInteger(e.weight) ||
        e.weight <= 0 ||
        !evaluate(e.policy, channel).safe,
    )
  )
    throw new BadRequestException(
      "Safe complete policies and positive integer shares required",
    );
  const n = entries.reduce((s, e) => s + e.weight, 0);
  const pay = atlas.worlds.map(
    (w) =>
      entries.reduce(
        (v, e) => v + play(w, e.policy, channel).total * e.weight,
        0,
      ) / n,
  );
  return { pay, floor: Math.min(...pay), shares: n };
}
