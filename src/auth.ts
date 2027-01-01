import { randomUUID } from "node:crypto";
import { db } from "./store";
import { UnauthorizedException } from "@nestjs/common";
const local = new Set<string>();
export async function createSession(actor: string) {
  const id = randomUUID();
  if (process.env.DATABASE_URL)
    await db.query(
      "insert into sessions(id,actor,expires) values($1,$2,now()+interval '4 hours')",
      [id, actor],
    );
  else local.add(id);
  return id;
}
export async function active(id: string, actor: string) {
  if (process.env.DATABASE_URL)
    return !!(
      await db.query(
        "select 1 from sessions where id=$1 and actor=$2 and not revoked and expires>now()",
        [id, actor],
      )
    ).length;
  return local.has(id);
}
export async function revoke(id: string) {
  local.delete(id);
  if (process.env.DATABASE_URL)
    await db.query("update sessions set revoked=true where id=$1", [id]);
  return { revoked: true };
}
