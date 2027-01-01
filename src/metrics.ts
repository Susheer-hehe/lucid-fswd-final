import { Gauge } from "prom-client";
import { db } from "./store";
export function installMetrics() {
  if (!process.env.DATABASE_URL) return;
  const defs: Record<string, string> = {
    backlog:
      "select count(*) n from dispatch d left join bulletin b using(uid) where b.uid is null",
    pending_seconds:
      "select coalesce(extract(epoch from now()-min(created)),0) n from dispatch d left join bulletin b using(uid) where b.uid is null",
    stalled_pairs:
      "select count(*) n from dive v join decision d on d.dive=v.id and d.version=(v.state::jsonb->>'version')::int where v.state::jsonb->'pending'<>'{}'::jsonb and d.at::timestamptz<now()-interval '30 seconds'",
    interpretation_lag:
      "select count(*) n from dispatch d left join bulletin b using(uid) where d.interpretation>0 and b.uid is null",
    publication_delay:
      "select count(*) n from dispatch d join decision e using(dive,version) left join bulletin b using(uid) where e.command::jsonb->>'action'='publish' and b.uid is null",
  };
  for (const [key, q] of Object.entries(defs))
    new Gauge({
      name: "lucid_" + key,
      help: key,
      async collect() {
        this.set(Number((await db.query(q))[0].n));
      },
    });
}
