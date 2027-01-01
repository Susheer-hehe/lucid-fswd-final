import { Archive, Correction, Job } from "./archive";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { createSession, active, revoke } from "./auth";
import { begin, within } from "./trace";
import { validateCommand } from "./dive";
import { installMetrics } from "./metrics";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Module,
  Param,
  Query,
  Req,
  Injectable,
  ExecutionContext,
  BadRequestException,
  UnauthorizedException,
  ValidationPipe,
  Header,
} from "@nestjs/common";
import { static as files, Request, Response, NextFunction } from "express";
import { compare, hashSync } from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID, randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { collectDefaultMetrics, register, Histogram } from "prom-client";
import { init, db, Ledger } from "./store";
import { Command, Login, project } from "./dive";
import { atlas, search, evaluate, mix, Policy } from "./logic";
import { readAtlas, source } from "./logic";
import { report } from "./theatre";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { ForbiddenException } from "@nestjs/common";
import { MarginNote, Note, visible, Bulletin } from "./mail";
import { Sse, ConflictException } from "@nestjs/common";
import { timer, concatMap, from, takeUntil } from "rxjs";
const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
if (
  process.env.DATABASE_URL &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
)
  throw new Error("Set a shared signing key");
const credentials = new Map(
  ["iris", "echo", "keeper"].map((role) => {
    const pass = process.env[role.toUpperCase() + "_PASSWORD"];
    if (process.env.DATABASE_URL && !pass)
      throw new Error("Configure role passwords");
    return [role, hashSync(pass || role + "-local", 10)];
  }),
);
const auth = { issuer: "lucid", audience: "console" };
const latency = new Histogram({
  name: "lucid_http_seconds",
  help: "HTTP latency",
  labelNames: ["method", "status"],
  buckets: [0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
});
collectDefaultMetrics();
@Injectable()
class Session {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    try {
      const payload = jwt.verify(
        (req.headers.authorization || "").replace(/^Bearer /, ""),
        secret,
        { ...auth, algorithms: ["HS256"] },
      );
      if (
        typeof payload === "string" ||
        !payload.exp ||
        !["keeper", "iris", "echo"].includes(String(payload.sub))
      )
        throw new UnauthorizedException();
      if (
        payload.use !== "access" ||
        !(await active(payload.sid, payload.sub!))
      )
        throw new UnauthorizedException();
      req.sid = payload.sid;
      req.actor = payload.sub;
      req.expiry = payload.exp * 1000;
      context
        .switchToHttp()
        .getResponse()
        .setHeader("Cache-Control", "private, no-store");
    } catch {
      throw new UnauthorizedException();
    }
    if (req.params.id && !/^[a-z0-9-]{1,40}$/.test(req.params.id))
      throw new BadRequestException("Invalid dive");
    return true;
  }
}
function access(actor: string, sid: string) {
  return jwt.sign({ sid, use: "access" }, secret, {
    ...auth,
    subject: actor,
    expiresIn: "10m",
  });
}
@Controller()
class Public {
  @Get("ready") async ready() {
    await db.query("select 1 from dive limit 1");
    return { ready: true };
  }
  @Post("renew") async renew(@Body() body: { refresh: string }) {
    try {
      const p = jwt.verify(body.refresh, secret, {
        ...auth,
        algorithms: ["HS256"],
      }) as jwt.JwtPayload;
      if (p.use !== "refresh" || !(await active(p.sid, p.sub!))) throw Error();
      return { token: access(p.sub!, p.sid) };
    } catch {
      throw new UnauthorizedException();
    }
  }
  @Get("health") async health() {
    await db.query("SELECT 1");
    return { ok: true, node: hostname() };
  }
  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4")
  async metrics(@Req() req: Request) {
    // Only the isolated Compose network has an unauthenticated scraper.
    // On a directly exposed API, counters could reveal a sealed submission.
    if (process.env.INTERNAL_METRICS !== "1") {
      try {
        const claims = jwt.verify(
          (req.headers.authorization || "").replace(/^Bearer /, ""),
          secret,
          { ...auth, algorithms: ["HS256"] },
        );
        if (
          typeof claims === "string" ||
          claims.sub !== "keeper" ||
          claims.use !== "access" ||
          !(await active(claims.sid, claims.sub))
        )
          throw new ForbiddenException();
      } catch {
        throw new ForbiddenException();
      }
    }
    return register.metrics();
  }
  @Post("login") async login(@Body() input: Login) {
    if (!(await compare(input.password, credentials.get(input.name)!)))
      throw new UnauthorizedException();
    const sid = await createSession(input.name);
    return {
      role: input.name,
      token: access(input.name, sid),
      refresh: jwt.sign({ sid, use: "refresh" }, secret, {
        ...auth,
        subject: input.name,
        expiresIn: "4h",
      }),
    };
  }
}
@Controller("api")
@UseGuards(Session)
class ConsoleApi {
  constructor(
    private readonly ledger: Ledger,
    private readonly archive: Archive,
  ) {}
  @Post("logout") logout(@Req() req: any) {
    return revoke(req.sid);
  }
  @Post("dive/:id/corrections") correct(
    @Param("id") id: string,
    @Req() req: any,
    @Body() c: Correction,
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    return this.archive.append(id, c);
  }
  @Get("dive/:id/evidence") evidence(
    @Param("id") id: string,
    @Query("sequence") n = "0",
    @Query("beat") beat?: string,
  ) {
    return this.archive.evidence(
      id,
      +n,
      beat === undefined ? undefined : +beat,
    );
  }
  @Post("dive/:id/jobs") job(
    @Param("id") id: string,
    @Req() req: any,
    @Body() j: Job,
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    return this.archive.create(id, j);
  }
  @Get("dive/:id/jobs/:job") progress(
    @Param("id") id: string,
    @Param("job") job: string,
    @Req() req: any,
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    return this.archive.control(id, job);
  }
  @Post("dive/:id/jobs/:job/:action") control(
    @Param("id") id: string,
    @Param("job") job: string,
    @Param("action") action: string,
    @Req() req: any,
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    return this.archive.control(id, job, action);
  }
  @Post("theatre") theatre(
    @Req() req: Request & { actor: string },
    @Body() input: { file?: string; example?: string },
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    const src =
      typeof input.file === "string"
        ? readAtlas(Buffer.from(input.file, "base64"))
        : input.example === "tidal" || input.example === "lantern"
          ? readAtlas(readFileSync("data/" + input.example + ".json"))
          : source;
    const dir = "exports/" + src.revision;
    mkdirSync(dir, { recursive: true });
    for (const [name, bytes] of [
      ["original.json", Buffer.from(src.original, "base64")],
      ["canonical.json", Buffer.from(src.canonical)],
    ] as const) {
      const path = dir + "/" + name;
      if (!existsSync(path)) writeFileSync(path, bytes, { flag: "wx" });
      if (!bytes.equals(readFileSync(path)))
        throw new ConflictException("Revision conflict");
    }
    return report(src);
  }
  @Get("atlas") atlas() {
    return {
      ...atlas,
      revision: source.revision,
      testDraw: process.env.LUCID_TEST_DRAW === "1",
    };
  }
  @Get("dive/:id/plan") plan(@Query("channel") channel = "silent") {
    if (!["silent", "iris", "echo"].includes(channel))
      throw new BadRequestException("Unknown channel");
    return search(channel);
  }
  @Post("dive/:id/check") check(
    @Body() input: { channel: string; policy: Policy },
  ) {
    return evaluate(input.policy, input.channel);
  }
  @Post("dive/:id/mix") mixture(
    @Body()
    input: {
      channel: string;
      entries: { weight: number; policy: Policy }[];
    },
  ) {
    return mix(input.entries, input.channel);
  }
  @Get("dive/:id/bulletins") async bulletins(
    @Query("sequence") seq = "0",
    @Param("id") id: string,
    @Req() req: Request & { actor: string },
  ) {
    if (req.actor !== "keeper") throw new ForbiddenException();
    const rows = await db
      .getRepository(Bulletin)
      .find({
        where: { dive: id, interpretation: +seq },
        order: { version: "ASC" },
      });
    const gap = rows.findIndex((r, i) => r.version !== i + 1);
    return gap < 0 ? rows : rows.slice(0, gap);
  }
  @Get("dive/:id/notes") async notes(@Param("id") id: string) {
    if ((await this.ledger.read(id)).phase !== "Published")
      throw new ForbiddenException();
    const rows = await db
      .getRepository(MarginNote)
      .find({ where: { dive: id }, order: { uid: "ASC" } });
    return { rows, visible: visible(rows.map((r) => r.payload)) };
  }
  @Post("dive/:id/notes") async write(
    @Param("id") id: string,
    @Body() note: Note,
    @Req() req: Request & { actor: string },
  ) {
    const state = await this.ledger.read(id);
    if (state.phase !== "Published") throw new ForbiddenException();
    note.text = note.text.trim();
    if (!note.text || note.version < 1 || note.version > state.trace.length)
      throw new BadRequestException("Use a resolved beat and text");
    const repo = db.getRepository(MarginNote),
      uid = id + ":" + note.tag;
    await repo
      .createQueryBuilder()
      .insert()
      .values({ uid, actor: req.actor, dive: id, payload: note })
      .orIgnore()
      .execute();
    const prev = await repo.findOneByOrFail({ uid });
    if (
      prev.actor !== req.actor ||
      JSON.stringify(prev.payload) !== JSON.stringify(note)
    )
      throw new ConflictException("Note tag in use");
    return this.notes(id);
  }
  @Sse("dive/:id/feed") feed(
    @Param("id") id: string,
    @Req() req: Request & { actor: string; expiry: number; sid: string },
    @Query("after") after = "0",
  ) {
    let cursor = Number(after);
    return timer(0, 1500).pipe(
      concatMap(async () =>
        (await active(req.sid, req.actor)) ? this.ledger.events(id) : [],
      ),
      concatMap((rows) =>
        from(
          rows
            .map((e) => project(e.snapshot, req.actor))
            .filter((e) => e.version > cursor && e.version !== undefined)
            .filter((e, i, list) => !i || e.version !== list[i - 1].version)
            .map((e) => {
              cursor = e.version;
              return {
                id: String(cursor),
                data: e,
              };
            }),
        ),
      ),
      takeUntil(timer(Math.max(0, req.expiry - Date.now()))),
    );
  }
  @Get("dive/:id") async state(
    @Param("id") id: string,
    @Req() req: Request & { actor: string },
    @Query("at") at?: string,
  ) {
    if (at !== undefined && req.actor !== "keeper") {
      const n = Number(at);
      if (!n) return project(await this.ledger.read(id, 0), req.actor);
      const found = (await this.ledger.events(id))
        .map((e) => project(e.snapshot, req.actor))
        .find((v) => v.version === n);
      if (!found) throw new BadRequestException("Unknown private step");
      return found;
    }
    return this.ledger.authorized(
      id,
      req.actor,
      at === undefined ? undefined : Number(at),
    );
  }
  @Get("dive/:id/receipt/:key") async receipt(
    @Param("id") id: string,
    @Param("key") key: string,
    @Req() req: Request & { actor: string },
  ) {
    return {
      accepted: (await this.ledger.events(id)).some(
        (e) => e.actor === req.actor && e.command.key === key,
      ),
    };
  }
  @Get("dive/:id/events") async events(
    @Param("id") id: string,
    @Req() req: Request & { actor: string },
  ) {
    if (
      req.actor !== "keeper" &&
      (await this.ledger.read(id)).phase !== "Published"
    )
      throw new ForbiddenException();
    return this.ledger.events(id);
  }
  @Post("dive/:id") command(
    @Param("id") id: string,
    @Body() c: Command,
    @Req() req: Request & { actor: string },
  ) {
    validateCommand(c);
    return this.ledger.apply(id, c, req.actor);
  }
}
@Module({
  controllers: [Public, ConsoleApi],
  providers: [Session, Ledger, Archive],
})
class App {}
async function main() {
  await init();
  installMetrics();
  const app = await NestFactory.create(App);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const span = begin("http.request");
    res.once("close", () => span.end());
    const request = randomUUID(),
      stop = latency.startTimer();
    res.setHeader("X-Request-Id", request);
    res.setHeader("X-Node", hostname());
    res.on("finish", () => {
      const seconds = stop({
        method: req.method,
        status: String(res.statusCode),
      });
      console.log(
        JSON.stringify({
          request,
          node: hostname(),
          method: req.method,
          path: req.path,
          status: res.statusCode,
          seconds,
        }),
      );
    });
    within(span, next);
  });
  SwaggerModule.setup(
    "docs",
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Lucid")
        .setVersion("3")
        .addBearerAuth()
        .addSecurityRequirements("bearer")
        .build(),
    ),
  );
  app.use(files("public"));
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
  );
}
void main();
