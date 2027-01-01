import { QueryRunner, MigrationInterface } from "typeorm";
import { readFileSync } from "node:fs";
export class Performance1800000000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    for (const name of ["schema", "upgrade"])
      await q.query(
        readFileSync("ops/" + name + ".sql", "utf8").replace(/^\uFEFF/, ""),
      );
  }
  async down() {
    throw Error("Retain audit data. Roll back application code only.");
  }
}
