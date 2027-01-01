const assert = require("node:assert/strict"),
  fs = require("node:fs");
module.exports = async ({ api, test, sql, report, restart, env, sleep }) => {
  const keeper = (id, body, i = 0) => api(i, "keeper", id, body);
  const open = {
    action: "open",
    key: "start",
    world: "D",
    version: 0,
    channel: "silent",
  };
  const choose = (seat, beat, bit = 0, key = seat + beat) => ({
    action: "choose",
    seat,
    beat,
    bit,
    key,
    version: beat * 2 - 1,
  });
  const counts = async (id) =>
    (
      await sql(
        "select count(*)::int decisions,count(receipt)::int receipts,(select count(*)::int from dispatch where dive=$1 and interpretation=0) outbox,(select (state::jsonb->>'version')::int from dive where id=$1) version from decision where dive=$1",
        [id],
      )
    )[0];
  const expectCounts = async (id, n) =>
    assert.deepEqual(await counts(id), {
      decisions: n,
      receipts: n,
      outbox: n,
      version: n,
    });
  const reject = async (query, code, constraint) =>
    assert.rejects(sql(query), (e) => {
      report.rejections.push({ code: e.code, constraint: e.constraint });
      return e.code === code && (!constraint || constraint === e.constraint);
    });
  report.rejections = [];
  await test("PostgreSQL migration on empty cluster, two API processes", async () => {
    assert.equal(report.migrations.length, 1);
    assert.equal(report.migrations[0].name, "Performance1800000000000");
    report.constraints = await sql(
      "select conrelid::regclass::text as relation,conname,pg_get_constraintdef(oid) as definition from pg_constraint where connamespace='public'::regnamespace order by conname",
    );
    report.indexes = await sql(
      "select indexname,indexdef from pg_indexes where schemaname='public' order by indexname",
    );
    assert(report.indexes.some((r) => r.indexname === "seat_beat"));
    assert(!fs.existsSync(env.DB_FILE));
  });
  await test("Orphan decision rejected", () =>
    reject(
      "insert into decision(dive,version,actor,key,command,snapshot,at) values('absent',1,'keeper','k','{}','{}','t')",
      "23503",
    ));
  for (const table of ["dispatch", "bulletin"])
    await test("Missing source version rejected by " + table, () =>
      reject(
        "insert into " +
          table +
          "(uid,dive,version" +
          (table === "bulletin" ? ",summary" : "") +
          ") values('bad','absent',1" +
          (table === "bulletin" ? ",'{}'" : "") +
          ")",
        "23503",
      ),
    );
  await test("Invalid dive name rejected in SQL", () =>
    reject("insert into dive values('BAD!','{}')", "23514", "valid_identity"));
  await test("Simultaneous openings serialize for absent row", async () => {
    const results = await Promise.all([
      keeper("audit", open),
      keeper("audit", { ...open, key: "second" }, 1),
    ]);
    report.opens = results.map((r) => r.status);
    assert.deepEqual([...report.opens].sort(), [201, 409]);
    await expectCounts("audit", 1);
  });
  await test("Invalid actor, version and duplicate key rejected", async () => {
    await reject(
      "insert into decision(dive,version,actor,key,command,snapshot,at) values('audit',2,'guest','t','{}','{}','t')",
      "23514",
      "valid_actor",
    );
    await reject(
      "insert into decision(dive,version,actor,key,command,snapshot,at) values('audit',0,'keeper','t','{}','{}','t')",
      "23514",
      "positive_version",
    );
    await reject(
      "insert into decision(dive,version,actor,key,command,snapshot,at) select dive,9,actor,key,command,snapshot,at from decision where dive='audit'",
      "23505",
    );
  });
  await test("Seat race retains first seal and partner privacy", async () => {
    const prior = await api(1, "echo", "audit");
    const race = await Promise.all(
      [0, 1].map((i) =>
        api(i, "iris", "audit", choose("iris", 1, i, "iris-" + i)),
      ),
    );
    report.seals = race.map((r) => r.status);
    assert.deepEqual([...report.seals].sort(), [201, 409]);
    assert.deepEqual(await api(0, "echo", "audit"), prior);
    await expectCounts("audit", 2);
    await reject(
      "insert into decision(dive,version,actor,key,command,snapshot,at) select dive,3,actor,'other',command,snapshot,at from decision where dive='audit' and version=2",
      "23505",
      "seat_beat",
    );
  });
  await test("Duplicate concurrent second choice resolves once", async () => {
    const responses = await Promise.all(
      [0, 1].map((i) => api(i, "echo", "audit", choose("echo", 1))),
    );
    assert.deepEqual(responses[0], responses[1]);
    assert.equal(responses[0].status, 201);
    await expectCounts("audit", 3);
    assert.equal((await keeper("audit")).data.trace.length, 1);
  });
  await test("Both seats use same beat across replicas", async () => {
    const responses = await Promise.all(
      ["iris", "echo"].map((s, i) => api(i, s, "audit", choose(s, 2))),
    );
    assert.deepEqual(
      responses.map((r) => r.status),
      [201, 201],
    );
    await expectCounts("audit", 5);
  });
  await test("Rollback on injected outbox insert failure", async () => {
    await sql(
      "alter table dispatch add constraint injected check(dive<>'audit' or version<>6)",
    );
    try {
      const prior = await keeper("audit");
      assert.equal(
        (await api(0, "iris", "audit", choose("iris", 3))).status,
        500,
      );
      assert.deepEqual(await keeper("audit", undefined, 1), prior);
      await expectCounts("audit", 5);
    } finally {
      await sql("alter table dispatch drop constraint injected");
    }
  });
  await test("Malformed, forbidden and stale operations leave state intact", async () => {
    assert.equal(
      (await api(1, "echo", "audit", choose("iris", 3))).status,
      403,
    );
    assert.equal(
      (await api(0, "iris", "audit", choose("iris", 3, 9))).status,
      400,
    );
    assert.equal(
      (await api(0, "iris", "audit", choose("iris", 1, 0, "stale"))).status,
      409,
    );
    await expectCounts("audit", 5);
  });
  await test("Advisory lock blocks only matching dive", async () => {
    await sql("begin");
    await sql("select pg_advisory_xact_lock(hashtext('blocked'))");
    const blocked = keeper("blocked", open);
    try {
      await sleep(100);
      assert.equal((await keeper("independent", open, 1)).status, 201);
      report.waiting = await sql(
        "select locktype,granted from pg_locks where locktype='advisory' and not granted",
      );
      assert(report.waiting.length > 0);
    } finally {
      await sql("commit");
    }
    assert.equal((await blocked).status, 201);
  });
  await test("Final pair versus publication and durable response replay", async () => {
    const pub = { action: "publish", key: "publish", version: 7 };
    const responses = await Promise.all([
      api(0, "iris", "audit", choose("iris", 3)),
      api(1, "echo", "audit", choose("echo", 3)),
      keeper("audit", pub),
    ]);
    report.finalRace = responses.map((r) => r.status);
    assert.deepEqual(report.finalRace.slice(0, 2), [201, 201]);
    assert([201, 409].includes(report.finalRace[2]));
    if (report.finalRace[2] === 409)
      assert.equal((await keeper("audit", pub)).status, 201);
    const [row] = await sql(
      "select receipt::jsonb as body,command::jsonb as args from decision where dive='audit' and version=2",
    );
    assert.deepEqual((await api(1, "iris", "audit", row.args)).data, row.body);
    await expectCounts("audit", 8);
    report.published = (await keeper("audit")).data;
    report.journal = await sql(
      "select version,actor,key,command::jsonb as args,receipt::jsonb as receipt from decision where dive='audit' order by version",
    );
  });
  await test("Existing dive row lock blocks concurrent update", async () => {
    await sql("begin");
    await sql("select * from dive where id='independent' for update");
    const pending = api(1, "iris", "independent", choose("iris", 1));
    try {
      for (let i = 0; i < 20; i++) {
        await sleep(50);
        report.rowWait = await sql(
          "select wait_event_type,wait_event from pg_stat_activity where wait_event_type='Lock' and query ilike '%FOR UPDATE%'",
        );
        if (report.rowWait.length) break;
      }
      assert(report.rowWait.length > 0);
    } finally {
      await sql("rollback");
    }
    assert.equal((await pending).status, 201);
  });
  await test("Archive overlap and immutable correction history", async () => {
    const first = {
      world: "D",
      first: 1,
      ending: 3,
      tiles: ["----", "----"],
      reason: "Synthetic audit",
    };
    assert.equal(
      (await api(0, "echo", "audit/corrections", first)).status,
      403,
    );
    assert.equal((await keeper("audit/corrections", first)).status, 201);
    const prior = await keeper("audit/evidence?sequence=1");
    assert.equal(prior.data.frames[1].broken, true);
    assert.equal(
      (
        await keeper(
          "audit/corrections",
          { ...first, first: 2, ending: 4, tiles: ["++++", "++++"] },
          1,
        )
      ).status,
      201,
    );
    assert.deepEqual(await keeper("audit/evidence?sequence=1"), prior);
    const later = await keeper("audit/evidence?sequence=2");
    assert.equal(later.data.frames[1].broken, false);
    assert.deepEqual(
      later.data.frames.map((f) => f.origin.seq),
      [1, 2, 2],
    );
    assert.deepEqual((await keeper("audit")).data, report.published);
    await reject("delete from correction where seq=1", "P0001");
    report.appeal = [prior.data, later.data];
  });
  await test("PostgreSQL and API restart preserve session, publication and journal", async () => {
    const old = (await sql("select pg_postmaster_start_time() as t"))[0].t;
    await restart();
    const fresh = (await sql("select pg_postmaster_start_time() as t"))[0].t;
    report.serverStarts = [old, fresh];
    report.effects = await sql(
      "select interpretation,count(*)::int n from dispatch where dive=$1 group by interpretation order by interpretation",
      ["audit"],
    );
    assert.deepEqual(
      report.effects.map((r) => r.n),
      [8, 8, 8],
    );
    assert(fresh > old);
    assert(report.published?.phase === "Published");
    assert.deepEqual((await keeper("audit")).data, report.published);
    await expectCounts("audit", 8);
    assert.deepEqual(await sql("select * from migrations"), report.migrations);
    assert(!fs.existsSync(env.DB_FILE));
  });
};
