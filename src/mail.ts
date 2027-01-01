import { Entity, PrimaryColumn, Column } from "typeorm";
import {
  IsIn,
  IsString,
  Min,
  IsInt,
  Length,
  Matches,
  IsArray,
  ArrayMaxSize,
} from "class-validator";
export class Note {
  @Matches(/^[a-zA-Z0-9_-]{1,64}$/) tag!: string;
  @IsInt() @Min(0) version!: number;
  @IsString() @Length(1, 90) text!: string;
  @IsIn(["add", "remove"]) op!: string;
  @IsArray() @ArrayMaxSize(256) @IsString({ each: true }) seen!: string[];
}
@Entity()
export class MarginNote {
  @PrimaryColumn() uid!: string;
  @Column() dive!: string;
  @Column() actor!: string;
  @Column("simple-json") payload!: Note;
}
@Entity()
export class Dispatch {
  @Column({ default: 0 }) interpretation!: number;
  @Column({ default: "score" }) kind!: string;
  @Column({ default: "" }) context!: string;
  @PrimaryColumn() uid!: string;
  @Column() dive!: string;
  @Column() version!: number;
  @Column({ default: false }) sent!: boolean;
}
@Entity()
export class Bulletin {
  @Column({ default: 0 }) interpretation!: number;
  @Column({ default: "score" }) kind!: string;
  @PrimaryColumn() uid!: string;
  @Column() dive!: string;
  @Column() version!: number;
  @Column("simple-json") summary!: object;
}
export function visible(notes: Note[]) {
  const removed = new Set(
    notes
      .filter((n) => n.op === "remove")
      .flatMap((n) =>
        n.seen.map((tag) => JSON.stringify([n.version, n.text.trim(), tag])),
      ),
  );
  const adds = new Map(
    notes
      .filter(
        (n) =>
          n.op === "add" &&
          !removed.has(JSON.stringify([n.version, n.text.trim(), n.tag])),
      )
      .map((n) => [n.tag, n]),
  );
  return [...adds.values()];
}
