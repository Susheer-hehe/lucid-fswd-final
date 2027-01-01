import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import {
  IsInt,
  IsString,
  Matches,
  Min,
  Max,
  Length,
  IsArray,
  ArrayMaxSize,
  IsIn,
} from "class-validator";
import { db, Ledger } from "./store";
import {
  source,
  atlas,
  score,
  cue,
  enumerate,
  canonical,
  Witness,
} from "./logic";
import { lottery } from "./lottery";
import { carrier } from "./trace";
import { randomUUID } from "node:crypto";
export class Correction {
  @Matches(/^[A-Z]$/) world!: string;
  @IsInt() @Min(1) first!: number;
  @IsInt() @Max(4) ending!: number;
  @IsArray()
  @ArrayMaxSize(3)
  @Matches(/^[+X-]{4}$/, { each: true })
  tiles!: string[];
  @IsString() @Length(1, 200) reason!: string;
}
export class Job {
  @IsIn(["iris", "echo", "silent"]) channel!: string;
  @IsInt() @Min(0) sequence!: number;
}
export async function effective(sequence: number) {
  if (!Number.isSafeInteger(sequence) || sequence < 0)
    throw new BadRequestException("Invalid sequence");
  const rows = sequence
    ? await db.query(
        "SELECT * FROM correction WHERE revision=$1 AND seq<=$2 ORDER BY seq",
        [source.revision, sequence],
      )
    : [];
  if (rows.length !== sequence)
    throw new BadRequestException("Unknown archive revision");
  const data = structuredClone(atlas);
  const origins: Record<string, any[]> = {};
  for (const w of data.worlds) {
    origins[w.id] = w.tiles.map((_, i) => ({
      seq: 0,
      first: i + 1,
      ending: i + 2,
      revision: source.revision,
    }));
    for (const row of rows)
      if (row.world === w.id)
        for (let i = row.first - 1; i < row.ending - 1; i++) {
          w.tiles[i] = row.tiles[i + 1 - row.first];
          origins[w.id][i] = row;
        }
  }
  return { data, origins };
}
@Injectable()
export class Archive {
  constructor(private ledger: Ledger) {}
  async published(id: string) {
    const s = await this.ledger.read(id);
    if (s.phase !== "Published") throw new ConflictException("Publish first");
    return s;
  }
  async append(id: string, c: Correction) {
    await this.published(id);
    if (
      !atlas.worlds.some((w) => w.id === c.world) ||
      c.first >= c.ending ||
      c.ending > atlas.weights.length + 1 ||
      c.tiles.length !== c.ending - c.first ||
      !c.reason.trim()
    )
      throw new BadRequestException("Invalid correction");
    return db.transaction(async (m) => {
      await m.query("SELECT pg_advisory_xact_lock(98761)");
      const [row] = await m.query(
        "INSERT INTO correction SELECT $1,coalesce(max(seq),0)+1,$2,$3,$4,$5::jsonb,'keeper',$6 FROM correction WHERE revision=$1 RETURNING *",
        [
          source.revision,
          c.world,
          c.first,
          c.ending,
          JSON.stringify(c.tiles),
          c.reason,
        ],
      );
      await m.query(
        "INSERT INTO dispatch(uid,dive,version,interpretation,context) SELECT d.dive||':'||d.version||':'||$1::text||':score',d.dive,d.version,$1::int,$2 FROM decision d JOIN dive v ON v.id=d.dive WHERE v.state::jsonb->>'phase'='Published' AND v.state::jsonb->>'revision'=$3",
        [row.seq, carrier(), source.revision],
      );
      return row;
    });
  }
  async evidence(id: string, n: number, beat?: number) {
    const s = await this.published(id),
      { data, origins } = await effective(n),
      w = data.worlds.find((w) => w.id === s.world)!;
    const result = score(w, s.trace, data);
    const frames = result.log.map((f, i) => ({
      ...f,
      effectiveTile: w.tiles[i],
      origin: origins[w.id][i],
    }));
    if (beat !== undefined && !frames[beat - 1])
      throw new BadRequestException("Invalid beat");
    return {
      id,
      sequence: n,
      world: s.world,
      eligible: result.eligible,
      frames: beat === undefined ? frames : [frames[beat - 1]],
    };
  }
  async create(id: string, j: Job) {
    const state = await this.ledger.read(id);
    if (state.phase === "Asleep" || (j.sequence && state.phase !== "Published"))
      throw new ConflictException("Unavailable");
    const { data } = await effective(j.sequence);
    const keys = [
      ...new Set(
        data.worlds.map((w) => cue(w, "iris", [], j.channel, data).key),
      ),
    ].sort();
    const ordering = Array.from({ length: 2 ** keys.length }, (_, mask) =>
      Object.fromEntries(keys.map((k, i) => [k, (mask >> i) & 1])),
    );
    return db.transaction(async (m) => {
      await m.query("select pg_advisory_xact_lock(98762)");
      const [{ count }] = await m.query(
        "select count(*) from analysis where status in ('queued','running','paused')",
      );
      if (+count >= 32) throw new ConflictException("Job limit");
      const [row] = await m.query(
        "INSERT INTO analysis(id,dive,revision,channel,interpretation,atlas,ordering) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,status",
        [
          randomUUID(),
          id,
          source.revision,
          j.channel,
          j.sequence,
          JSON.stringify(data),
          JSON.stringify(ordering),
        ],
      );
      return row;
    });
  }
  async control(id: string, key: string, action?: string) {
    if (action) {
      const status =
        action === "pause"
          ? "paused"
          : action === "resume"
            ? "queued"
            : action === "cancel"
              ? "cancelled"
              : null;
      if (!status) throw new BadRequestException("Invalid job action");
      const rows = await db.query(
        "UPDATE analysis SET status=$3,lease=null,fence=fence+1 WHERE dive=$1 AND id::text=$2 AND status=ANY($4) RETURNING id",
        [
          id,
          key,
          status,
          action === "resume"
            ? ["paused"]
            : action === "pause"
              ? ["queued", "running"]
              : ["queued", "running", "paused"],
        ],
      );
      if (!rows[1]) throw new ConflictException("Invalid transition");
    }
    const [r] = await db.query(
      "select id,status,progress,fence,revision,interpretation,ordering,channel,result from analysis where dive=$1 and id::text=$2",
      [id, key],
    );
    if (!r) throw new BadRequestException("Unknown job");
    return r;
  }
}
export async function claim(owner: string) {
  return db.transaction(async (m) => {
    await m.query("select pg_advisory_xact_lock(98762)");
    const [rows] = await m.query(
      "UPDATE analysis SET owner=$1,lease=now()+interval '30 seconds',status='running',fence=fence+1 WHERE id=(SELECT id FROM analysis WHERE (status='queued' OR (status='running' AND lease<now())) AND (SELECT count(*) FROM analysis WHERE status='running' AND lease>=now())<2 ORDER BY progress DESC,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *",
      [owner],
    );
    return rows[0];
  });
}
export async function advance(j: any) {
  const front = new Map<string, Witness>();
  for (const v of [
    ...j.checkpoint,
    ...enumerate(j.atlas, j.channel, j.ordering[j.progress]).vectors,
  ]) {
    const old = front.get(v.pay.join());
    if (!old || canonical(v.policy) < old.table) front.set(v.pay.join(), v);
  }
  const vectors = [...front.values()].sort(
    (a, b) =>
      b.floor - a.floor || b.sum - a.sum || (a.table < b.table ? -1 : 1),
  );
  const done = j.progress + 1 === j.ordering.length;
  const result = done
    ? {
        pure: vectors[0] ?? null,
        count: vectors.length,
        certificate: lottery(
          vectors,
          j.atlas.worlds.map((w: any) => w.id + "/" + w.link),
        ),
      }
    : null;
  const [, count] = await db.query(
    "UPDATE analysis SET progress=progress+1,checkpoint=$1,status=$2,result=$3,lease=null WHERE id=$4 AND owner=$5 AND fence=$6 AND status='running' AND lease>now() AND progress=$7 RETURNING id",
    [
      JSON.stringify(vectors),
      done ? "done" : "queued",
      JSON.stringify(result),
      j.id,
      j.owner,
      j.fence,
      j.progress,
    ],
  );
  return count === 1;
}
