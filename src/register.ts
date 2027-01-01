import { randomBytes, randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { atlas, source, Frame, cue, seats, score, play, World } from "./logic";
import { solve } from "./theatre";
import { rational } from "./lottery";
import { isDeepStrictEqual } from "node:util";
const cache = new Map<
  string,
  NonNullable<ReturnType<typeof solve>["certificate"]>
>();
export function register(channel: string, testTicket?: number) {
  let certificate = cache.get(channel);
  if (!certificate) {
    const result = solve(atlas, source.revision, channel);
    if (!result.certificate) throw new BadRequestException("No safe policy");
    certificate = result.certificate;
    cache.set(channel, certificate);
  }
  let total = 0n;
  const intervals = certificate.support.map((v) => {
    const start = total;
    total += BigInt(v.tickets);
    return [String(start), String(total)];
  });
  let ticket: bigint;
  if (testTicket !== undefined) {
    if (
      process.env.LUCID_TEST_DRAW !== "1" ||
      !Number.isSafeInteger(testTicket) ||
      testTicket < 0 ||
      BigInt(testTicket) >= total
    )
      throw new BadRequestException("Test draw unavailable");
    ticket = BigInt(testTicket);
  } else {
    const bits = total.toString(2).length;
    do {
      ticket =
        BigInt("0x" + randomBytes(Math.ceil(bits / 8)).toString("hex")) &
        ((1n << BigInt(bits)) - 1n);
    } while (ticket >= total);
  }
  const index = intervals.findIndex(([, end]) => ticket < BigInt(end));
  return {
    id: randomUUID(),
    test: testTicket !== undefined,
    certificate,
    intervals,
    ticket: String(ticket),
    total: String(total),
    index,
    policy: certificate.support[index].policy,
  };
}
export function review(
  w: World,
  channel: string,
  trace: Frame[],
  draw?: ReturnType<typeof register>,
) {
  const histories = trace.map((f, t) =>
    seats.map((s) => ({
      ...cue(w, s, trace.slice(0, t), channel),
      seat: s,
      choice: f[s],
    })),
  );
  const result = score(w, trace);
  if (!draw)
    return { histories, verified: trace.length === atlas.weights.length };
  const i = atlas.worlds.indexOf(w),
    c = draw.certificate;
  const tickets = c.support.reduce(
    (n, v) => n + (v.pay[i] === result.eligible ? BigInt(v.tickets) : 0n),
    0n,
  );
  const run = play(w, draw.policy, channel);
  let boundary = 0n;
  const intervals = c.support.map((entry) => {
    const low = boundary;
    boundary += BigInt(entry.tickets);
    return [String(low), String(boundary)];
  });
  return {
    histories,
    verified:
      isDeepStrictEqual(intervals, draw.intervals) &&
      isDeepStrictEqual(c.support[draw.index]?.policy, draw.policy) &&
      String(boundary) === draw.total &&
      BigInt(draw.ticket) >= 0n &&
      BigInt(draw.ticket) < boundary &&
      !run.broken &&
      !run.need &&
      run.trace.length === trace.length &&
      trace.every((f, t) => seats.every((s) => f[s] === run.trace[t][s])) &&
      draw.intervals.findIndex(
        ([, end]) => BigInt(draw.ticket) < BigInt(end),
      ) === draw.index,
    expected: c.expected[i],
    probability: rational(tickets, BigInt(draw.total)),
    guarantee: c.value,
  };
}
