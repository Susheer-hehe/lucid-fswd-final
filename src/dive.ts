import { register, review } from "./register";
import { source } from "./logic";
import { readFileSync } from "node:fs";
const permissions = JSON.parse(readFileSync("data/projections.json", "utf8"));
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  IsInt,
  IsString,
  IsIn,
  Matches,
  IsOptional,
  Length,
  Min,
} from "class-validator";
import { atlas, Seat, Frame, score, cue } from "./logic";
export class Login {
  @IsIn(["iris", "echo", "keeper"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
export class Command {
  @IsOptional() @Matches(/^[a-z0-9-]{1,40}$/) parent?: string;
  @IsOptional() @IsIn(["official", "rehearsal"]) kind?: string;
  @IsOptional() @IsString() revision?: string;
  @IsOptional() @IsInt() @Min(0) testTicket?: number;
  @IsOptional() @IsInt() @Min(1) beat?: number;
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) version!: number;
  @IsIn(["open", "choose", "publish"]) action!: string;
  @IsOptional() @IsString() world?: string;
  @IsOptional() @IsIn(["silent", "iris", "echo"]) channel?: string;
  @IsOptional() @IsIn(["iris", "echo"]) seat?: Seat;
  @IsOptional() @IsIn([0, 1]) bit?: number;
}
export type State = {
  parent?: string;
  kind?: string;
  revision?: string;
  draw?: ReturnType<typeof register>;
  phase: string;
  version: number;
  world: string;
  channel: string;
  trace: Frame[];
  pending: Partial<Frame>;
};
export function opening(): State {
  return {
    phase: "Asleep",
    version: 0,
    world: "",
    channel: "silent",
    trace: [],
    pending: {},
  };
}
export function decide(before: State, c: Command, actor: string) {
  if (actor !== (c.action === "choose" ? c.seat : "keeper"))
    throw new ForbiddenException();
  if (
    c.action === "choose"
      ? c.beat !== undefined
        ? c.beat !== before.trace.length + 1
        : c.version !== 1 + before.trace.length * 2
      : c.version !== before.version
  )
    throw new ConflictException("Snapshot changed");
  const s = structuredClone(before);
  if (c.action === "open" && s.phase === "Asleep") {
    if (!atlas.worlds.some((w) => w.id === c.world))
      throw new BadRequestException("Unknown world");
    if (c.parent) s.parent = c.parent;
    s.world = c.world!;
    s.channel = c.channel ?? "silent";
    if (c.revision !== undefined && c.revision !== source.revision)
      throw new BadRequestException("Revision mismatch");
    s.revision = source.revision;
    s.kind = c.kind ?? "rehearsal";
    if (s.kind === "official") s.draw = register(s.channel, c.testTicket);
    s.phase = "Dreaming";
  } else if (s.phase === "Dreaming" && c.action === "choose") {
    if (!c.seat || ![0, 1].includes(c.bit!) || s.pending[c.seat] !== undefined)
      throw new ConflictException("Seat unavailable");
    if (s.draw) {
      const key = cue(
        atlas.worlds.find((w) => w.id === s.world)!,
        c.seat,
        s.trace,
        s.channel,
      ).key;
      if (s.draw.policy[key] !== c.bit)
        throw new BadRequestException("Follow your assigned instruction");
    }
    s.pending[c.seat] = c.bit;
    if (s.pending.iris !== undefined && s.pending.echo !== undefined) {
      s.trace.push(s.pending as Frame);
      s.pending = {};
      if (s.trace.length === atlas.weights.length) s.phase = "Awake";
    }
  } else if (c.action === "publish" && s.phase === "Awake")
    s.phase = "Published";
  else throw new ConflictException("Unavailable decision");
  s.version++;
  return s;
}
export function view(s: State) {
  return { ...s, title: atlas.title };
}
export function project(s: State, actor: string) {
  if (
    !["iris", "echo", "keeper", "audience"].includes(actor) ||
    (actor === "audience" && s.phase !== "Published")
  )
    throw new ForbiddenException();
  const result = projection(s, actor);
  const allowed = permissions[actor][s.phase];
  if (!allowed || Object.keys(result).some((k) => !allowed.includes(k)))
    throw new ForbiddenException();
  if (
    "signal" in result &&
    result.signal &&
    Object.keys(result.signal).some((k) => !permissions.signal.includes(k))
  )
    throw new ForbiddenException();
  return result;
}
function projection(s: State, actor: string) {
  const w = atlas.worlds.find((x) => x.id === s.world);
  if (!w) return { phase: s.phase, version: s.version, title: atlas.title };
  if (actor === "keeper" || s.phase === "Published")
    return {
      ...view(s),
      result: score(w, s.trace),
      ...(s.phase === "Published"
        ? { review: review(w, s.channel, s.trace, s.draw) }
        : {}),
    };
  const seat = actor as Seat;
  const signal = cue(w, seat, s.trace, s.channel);
  const table = s.draw
    ? Object.fromEntries(
        Object.entries(s.draw.policy).filter(([k]) => k.startsWith(seat + "/")),
      )
    : null;
  return {
    version: 1 + 2 * s.trace.length + Number(s.pending[seat] !== undefined),
    kind: s.kind,
    revision: s.revision,
    table,
    prescribed: table?.[signal.key] ?? null,
    phase: s.phase,
    channel: s.channel,
    title: atlas.title,
    beat: s.trace.length + 1,
    submitted: s.pending[seat] !== undefined,
    signal,
  };
}

export function validateCommand(c: Command) {
  const keys =
    c.action === "open"
      ? ["world", "channel", "revision", "testTicket", "kind", "parent"]
      : c.action === "choose"
        ? ["seat", "bit", "beat"]
        : [];
  if (
    Object.entries(c).some(
      ([k, v]) =>
        v === null ||
        (v !== undefined && !["action", "version", "key", ...keys].includes(k)),
    ) ||
    (c.action === "open" &&
      (!c.world || (c.testTicket !== undefined && c.kind !== "official"))) ||
    (c.action === "choose" && (!c.seat || c.bit === undefined))
  )
    throw new BadRequestException("Invalid action payload");
  if (c.action === "choose" && c.beat !== undefined) c.version = 2 * c.beat - 1;
  if (c.action === "open") {
    c.kind ??= "rehearsal";
    c.channel ??= "silent";
    c.revision ??= source.revision;
  }
}
