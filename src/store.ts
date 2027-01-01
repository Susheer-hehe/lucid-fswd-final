import { Performance1800000000000 } from "./migration";
import { carrier, traced } from "./trace";
import { Histogram } from "prom-client";
import { project } from "./dive";
const waits = new Histogram({
  name: "lucid_lock_seconds",
  help: "Time to acquire dive lock",
});
import { source } from "./logic";
import { isDeepStrictEqual } from "node:util";
import { MarginNote, Dispatch, Bulletin } from "./mail";
import {
  DataSource,
  Entity,
  Column,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import {
  Injectable,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { createClient } from "redis";
import { Command, State, decide, opening, view } from "./dive";
import { Counter } from "prom-client";
@Entity()
export class Dive {
  @PrimaryColumn() id!: string;
  @Column("simple-json") state!: State;
}
@Entity()
@Index(["dive", "version"], { unique: true })
@Index(["dive", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column() dive!: string;
  @Column() version!: number;
  @Column() actor!: string;
  @Column() key!: string;
  @Column("simple-json") command!: Command;
  @Column("simple-json") snapshot!: State;
  @Column() at!: string;
  @Column("simple-json", { nullable: true }) receipt?: object;
}
const url = process.env.DATABASE_URL;
if (process.env.REQUIRE_POSTGRES === "1" && !url)
  throw new Error("PostgreSQL configuration required");
const common = {
  entities: [Dive, Decision, MarginNote, Dispatch, Bulletin],
  synchronize: !url,
};
export const db = new DataSource(
  url
    ? {
        type: "postgres",
        url,
        migrations: [Performance1800000000000],
        ...common,
      }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "lucid.sqlite",
        autoSave: true,
        ...common,
      },
);
const hits = new Counter({
  name: "lucid_cache_reads_total",
  help: "Read paths",
  labelNames: ["result"],
});
const commits = new Counter({
  name: "lucid_decisions_total",
  help: "Decisions",
  labelNames: ["action"],
});
export const cache = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true })
  : null;
cache?.on("error", () => console.warn("Cache offline"));
export async function init() {
  await db.initialize();
  if (url) {
    const q = db.createQueryRunner();
    await q.connect();
    await q.query("select pg_advisory_lock(818181)");
    try {
      await db.runMigrations();
    } finally {
      await q.query("select pg_advisory_unlock(818181)");
      await q.release();
    }
  }
  if (cache)
    void cache.connect().catch(() => console.warn("Cache unavailable"));
}
@Injectable()
export class Ledger {
  private tail = Promise.resolve();
  async events(id: string) {
    return db
      .getRepository(Decision)
      .find({ where: { dive: id }, order: { version: "ASC" } });
  }
  async read(id: string, cut?: number) {
    let state =
      (await db.getRepository(Dive).findOneBy({ id }))?.state ?? opening();
    if (cut !== undefined) {
      if (!Number.isInteger(cut) || cut < 0 || cut > state.version)
        throw new BadRequestException("Unknown version");
      state =
        (await db.getRepository(Decision).findOneBy({ dive: id, version: cut }))
          ?.snapshot ?? opening();
    }
    if (state.revision && state.revision !== source.revision)
      throw new ConflictException("Use the original atlas");
    return view(state);
  }
  async authorized(id: string, actor: string, cut?: number) {
    const state = await this.read(id, cut);
    const k = [
      "lucid",
      source.revision,
      id,
      actor,
      cut ?? "live",
      state.version,
      0,
    ].join(":");
    const stored = cache?.isReady ? await cache.get(k).catch(() => null) : null;
    hits.inc({ result: stored ? "hit" : "miss" });
    if (stored) return JSON.parse(stored);
    const data = project(state, actor);
    if (cache?.isReady)
      await cache.set(k, JSON.stringify(data), { EX: 20 }).catch(() => null);
    return data;
  }
  async apply(id: string, c: Command, actor: string) {
    const run = () =>
      traced("decision.transaction", () =>
        db.transaction(async (manager) => {
          const repo = manager.getRepository(Dive);
          const stop = waits.startTimer();
          if (url)
            await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
              id,
            ]);
          stop();
          let dive = await repo.findOne({
            where: { id },
            ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
          });
          if (!dive) dive = repo.create({ id, state: opening() });
          if (dive.state.revision && dive.state.revision !== source.revision)
            throw new ConflictException("Use the original atlas");
          const journal = manager.getRepository(Decision);
          const key = actor + ":" + c.key;
          const prev = await journal.findOneBy({ dive: id, key });
          if (prev) {
            if (
              prev.actor !== actor ||
              !isDeepStrictEqual(prev.command, JSON.parse(JSON.stringify(c)))
            )
              throw new ConflictException("Key taken");
            return prev.receipt ?? project(prev.snapshot, actor);
          }
          if (c.parent) {
            const parent = await repo.findOneBy({ id: c.parent });
            if (
              !parent ||
              parent.state.phase !== "Published" ||
              c.parent === id
            )
              throw new BadRequestException("Invalid published parent");
          }
          dive.state = decide(dive.state, c, actor);
          await repo.save(dive);
          const receipt = project(dive.state, actor);
          await journal.insert({
            receipt,
            dive: id,
            version: dive.state.version,
            key,
            actor,
            command: c,
            snapshot: dive.state,
            at: new Date().toISOString(),
          });
          await manager.insert(Dispatch, {
            uid: id + ":" + dive.state.version + ":0:score",
            context: carrier(),
            dive: id,
            version: dive.state.version,
            sent: false,
          });
          return receipt;
        }),
      );
    const op = url ? run() : this.tail.then(run);
    if (!url)
      this.tail = op.then(
        () => {},
        () => {},
      );
    const state = await op;
    commits.inc({ action: c.action });

    return state;
  }
}
