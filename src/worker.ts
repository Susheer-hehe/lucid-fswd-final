import { writeFileSync } from "node:fs";
import "reflect-metadata";
import { createClient } from "redis";
import { db, Decision, init, cache } from "./store";
import { Dispatch, Bulletin } from "./mail";
import { score, source } from "./logic";
import { effective, claim, advance } from "./archive";
import { carrier, traced } from "./trace";
import { hostname } from "node:os";
const stream = "lucid:dispatch",
  group = "loom",
  name = process.env.WORKER || hostname() + "-" + process.pid;
const client = createClient({ url: process.env.REDIS_URL });
client.on("error", () => console.warn("Redis unavailable"));
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function reconcile() {
  const [, n] = await db.query(
    "UPDATE dispatch d SET sent=false WHERE sent AND NOT quarantine AND NOT EXISTS(SELECT 1 FROM bulletin b WHERE b.uid=d.uid) RETURNING uid",
  );
  return n;
}
async function relay() {
  const jobs = await db.query(
    "SELECT * FROM dispatch WHERE NOT sent AND NOT quarantine ORDER BY interpretation DESC,version DESC LIMIT 60",
  );
  for (const job of jobs)
    await traced(
      "outbox.relay",
      async () => {
        await client.xAdd(stream, "*", { uid: job.uid, context: carrier() });
        if (process.env.CRASH_AT === "send") process.exit(71);
        await db.getRepository(Dispatch).update(job.uid, { sent: true });
      },
      job.context,
    );
}
async function consume(item: any) {
  const uid = item.message.uid;
  try {
    const job = await db.getRepository(Dispatch).findOneByOrFail({ uid });
    await traced(
      "projection.commit",
      async () => {
        const event = await db
          .getRepository(Decision)
          .findOneByOrFail({ dive: job.dive, version: job.version });
        if (event.snapshot.revision !== source.revision)
          throw Error("Atlas mismatch");
        const { data } = await effective(job.interpretation);
        const summary = score(
          data.worlds.find((w) => w.id === event.snapshot.world)!,
          event.snapshot.trace,
          data,
        );
        await db
          .createQueryBuilder()
          .insert()
          .into(Bulletin)
          .values({
            uid,
            dive: job.dive,
            version: job.version,
            interpretation: job.interpretation,
            kind: job.kind,
            summary,
          })
          .orIgnore()
          .execute();
      },
      item.message.context,
    );
    if (process.env.CRASH_AT === "commit") process.exit(72);
  } catch {
    const [rows] = await db.query(
      "UPDATE dispatch SET attempts=attempts+1,quarantine=attempts>=2 WHERE uid=$1 RETURNING quarantine",
      [uid],
    );
    if (rows.length && !rows[0].quarantine) return;
    await db.query(
      "INSERT INTO poison VALUES($1,'invalid projection') ON CONFLICT DO NOTHING",
      [item.id],
    );
  }
  await client.xAck(stream, group, item.id);
}
async function run() {
  await init();
  if (process.argv.includes("--reconcile")) {
    console.log(await reconcile());
    process.exit(0);
  }
  await client.connect();
  let lastPulse = 0;
  for (;;)
    try {
      try {
        await client.xGroupCreate(stream, group, "0", { MKSTREAM: true });
      } catch (e) {
        if (!String(e).includes("BUSYGROUP")) throw e;
      }
      await relay();
      const claimed = await client.xAutoClaim(
        stream,
        group,
        name,
        1500,
        "0-0",
        { COUNT: 50 },
      );
      for (const item of claimed.messages) if (item) await consume(item);
      const batches = (await client.xReadGroup(
        group,
        name,
        { key: stream, id: ">" },
        { COUNT: 60, BLOCK: 100 },
      )) as any;
      for (const batch of batches ?? [])
        for (const msg of batch.messages) await consume(msg);
      const job = await claim(name);
      if (job) await advance(job);
      if (Date.now() - lastPulse > 2000) {
        writeFileSync("/tmp/loom-ready", "ready");
        lastPulse = Date.now();
      }
    } catch (e) {
      console.error("Worker retry", e instanceof Error ? e.name : "failure");
      await delay(300);
    }
}
if (require.main === module)
  run().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
