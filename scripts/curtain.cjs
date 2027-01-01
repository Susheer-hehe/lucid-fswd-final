const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  contract = require("../data/projections.json");
function check(role, s) {
  for (const k in s)
    assert(contract[role][s.phase].includes(k), role + " leaked " + k);
  if (s.signal) {
    assert.deepEqual(Object.keys(s.signal).sort(), [...contract.signal].sort());
    for (const k of Object.keys(s.table || {}))
      assert(k.startsWith(role + "/"));
  }
  return s;
}
module.exports = async ({ api, base, tokens, password, save, sleep }) => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const log = [];
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  async function open(role, id, width = 390, prepare) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => console.error(e.message));
    if (prepare) await prepare(p);
    await p.goto(base);
    await p.getByLabel("Seat").selectOption(role);
    await p.getByLabel("Passphrase").fill(password(role));
    await p.getByLabel("Dive", { exact: true }).fill(id);
    await click(p, "Enter theatre");
    await p.locator("header").waitFor();
    return p;
  }
  async function feed(role, id, count) {
    const controller = new AbortController();
    const res = await fetch(base + "/api/dive/" + id + "/feed", {
      headers: { Authorization: "Bearer " + tokens[role] },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
    });
    const stream = res.body.getReader();
    let raw = "";
    while (true) {
      const { value } = await stream.read();
      raw += new TextDecoder().decode(value);
      const list = raw
        .split("\n")
        .filter((x) => x.startsWith("data: "))
        .map((x) => {
          try {
            return JSON.parse(x.slice(6));
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      if (list.at(-1)?.version >= count) {
        controller.abort();
        return list.map((s) => check(role, s));
      }
    }
  }
  const choose = async (role, id, bit, key = crypto.randomUUID()) => {
    const v = await api(role, id);
    return api(role, id, {
      action: "choose",
      seat: role,
      version: v.version,
      beat: v.beat,
      key,
      bit: bit ?? v.prescribed,
    });
  };
  try {
    const gate = "access";
    const denied = [];
    const deny = async (role, cmd, suffix = "", status = 403) => {
      await api(role, gate, cmd, suffix, base, status);
      denied.push({ role, operation: suffix || cmd?.action || "read", status });
    };
    const start = {
      action: "open",
      key: "open",
      version: 0,
      world: "L",
      channel: "echo",
    };
    await deny("anonymous", undefined, "", 401);
    await deny("iris", start);
    await api("keeper", gate, start);
    for (const role of ["iris", "echo"]) {
      for (const suffix of ["/events", "/notes", "/bulletins"])
        await deny(role, undefined, suffix);
      await deny(role, { action: "publish", version: 1, key: "release" });
      await deny(role, {
        action: "choose",
        version: 1,
        beat: 1,
        seat: role === "iris" ? "echo" : "iris",
        bit: 1,
        key: "impersonate",
      });
    }
    const race = {
      action: "choose",
      version: 1,
      beat: 1,
      seat: "iris",
      bit: 0,
      key: "seal",
    };
    const second = base.replace("3971", "3972");
    const results = await Promise.all(
      [base, second].map(async (host, j) => {
        try {
          await api(
            "iris",
            gate,
            { ...race, bit: j, key: "seal" + j },
            "",
            host,
          );
          return 201;
        } catch (err) {
          const code = JSON.parse(err.message).statusCode;
          assert.equal(code, 409);
          return code;
        }
      }),
    );
    assert.deepEqual([...results].sort(), [201, 409]);
    const privateView = await api("echo", gate);
    assert.equal(privateView.version, 1);
    assert.equal(privateView.submitted, false);
    const finish = { ...race, seat: "echo", key: "finish" };
    await Promise.all(
      [base, second].map((host) => api("echo", gate, finish, "", host)),
    );
    const journal = await api("keeper", gate, undefined, "/events");
    assert.equal(journal.length, 3);
    assert.equal(journal.at(-1).snapshot.trace.length, 1);
    save("access", {
      denied,
      competingChoices: results,
      duplicateFinish: true,
      journalVersions: journal.map((x) => x.version),
      partnerView: privateView,
    });
    const id = "balcony";
    const [k, i, e] = await Promise.all(
      ["keeper", "iris", "echo"].map((r) =>
        open(r, id, r === "keeper" ? 1366 : 390),
      ),
    );
    await k.locator("fieldset select").nth(1).selectOption("L");
    await k.getByLabel("Signal source").selectOption("echo");
    await click(k, "Open dive");
    await click(i, "Choose 0");
    await i.getByText("Choice sealed").waitFor();
    await i.context().setOffline(true);
    await click(e, "Choose 0");
    await e.getByText("Beat 2", { exact: true }).waitFor();
    const replica = base.replace("3971", "3972");
    let switched = 0;
    await i.route("**/api/**", async (route) => {
      if (route.request().url().includes("/feed?")) return route.continue();
      switched++;
      const response = await route.fetch({
        url: route.request().url().replace(base, replica),
      });
      await route.fulfill({ response });
    });
    await i.context().setOffline(false);
    await click(i, "Refresh");
    await i.getByText(/Message lost/).waitFor();
    const fresh = check("iris", await api("iris", id));
    assert.deepEqual(fresh, await api("iris", id, undefined, "", replica));
    assert(switched);
    assert((await i.locator("body").innerText()).includes(fresh.signal.key));
    const frozen = await open("iris", id);
    await frozen.getByLabel("Version").selectOption("1");
    await frozen.getByText("Beat 1", { exact: true }).waitFor();
    await i.context().setOffline(true);
    await click(i, "Choose 1");
    await i.getByText(/Drafted · beat/).waitFor();
    assert.equal((await api("iris", id)).submitted, false);
    await i.context().setOffline(false);
    await i.getByText("Choice sealed").waitFor();
    await click(e, "Choose 1");
    await i.getByText("Beat 3", { exact: true }).waitFor();
    await click(i, "Choose 1");
    await click(e, "Choose 0");
    await click(k, "Publish memory");
    await click(i, "Archive");
    await i.getByText(/Published performance/).waitFor();
    await click(i, "Next");
    await click(i, "Play");
    await click(i, "Pause");
    assert(await frozen.getByText("Beat 1", { exact: true }).isVisible());
    const stream = await feed("iris", id, 8);
    const newest = stream.at(-1);
    assert.deepEqual(newest, await api("iris", id));
    const ops = [
      { op: "remove", tag: "rm", seen: ["old"] },
      { op: "add", tag: "new", seen: [] },
      { op: "add", tag: "old", seen: [] },
    ];
    for (const row of [...ops, ...ops])
      await api(
        row.tag === "new" ? "echo" : "iris",
        id,
        { ...row, text: "  Arch ", version: 1 },
        "/notes",
      );
    assert.deepEqual(
      (await api("iris", id, undefined, "/notes")).visible.map((x) => x.tag),
      ["new"],
    );
    for (const page of [i, e]) {
      await click(page, "Journal");
      await click(page, "Refresh");
      await page.getByText(/Beat 1 · Arch/).waitFor();
      await page.context().setOffline(true);
    }
    await click(i, "Remove");
    await e.getByLabel("Note", { exact: true }).fill("Arch");
    await click(e, "Add note");
    for (const page of [e, i]) {
      await page.getByText(/Queued/).waitFor();
      await page.context().setOffline(false);
      await page.getByText(/Queued/).waitFor({ state: "hidden" });
    }
    const merged = await api("iris", id, undefined, "/notes");
    assert.equal(merged.visible.length, 1);
    assert.notEqual(merged.visible[0].tag, "new");
    assert.deepEqual(newest.result, (await api("iris", id)).result);
    save("offline-notes", merged);
    await click(k, "Laboratory");
    await click(k, "silent");
    await k.locator("article select").first().waitFor();
    await k.getByRole("button", { name: /Policy 1 world K/ }).click();
    await k.getByText("World K", { exact: false }).first().waitFor();
    const layout = await k
      .locator("article select")
      .evaluateAll((nodes) =>
        nodes.slice(0, 2).map((n) => n.getBoundingClientRect().x),
      );
    assert.equal(layout.length, 2);
    assert(layout[1] > layout[0]);
    const mobile = await i.evaluate(() => ({
      width: innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    assert(mobile.content <= mobile.width);
    await i.emulateMedia({ reducedMotion: "reduce" });
    await i.getByRole("button", { name: "Archive", exact: true }).focus();
    await i.keyboard.press("Enter");
    await i.getByText(/Published performance/).waitFor();
    await i.screenshot({
      path: "evidence/performance/mobile.png",
      fullPage: true,
    });
    await k.screenshot({
      path: "evidence/performance/desktop.png",
      fullPage: true,
    });
    log.push({
      replica: "3971 to 3972, PostgreSQL",
      next: fresh,
      frozen: await frozen.locator("main").innerText(),
      reordered: stream.map((x) => x.version).reverse(),
      published: newest.review,
      notes: "new survives",
      guideWidth: 390,
      comparisonWidth: 1366,
      mobile,
      layout,
      keyboard: "Enter opened Archive with reduced motion",
    });
    save("recovery", log);
    console.log(
      "PASS mobile, desktop, offline draft, history, replay, OR-set, replica",
    );
    for (const p of [i, e, k, frozen]) await p.close();
    // Start with the real opening projection, then replay real stream payloads
    // in reverse. Disable fallback polling so only the event can cause recovery.
    const replays = await Promise.all(
      ["keeper", "iris", "echo"].map(async (role) => {
        const rows = (await feed(role, id, 8)).reverse();
        const opening = await api(role, id, undefined, "?at=1");
        const latest = await api(role, id);
        let release,
          reads = 0;
        const ready = new Promise((resolve) => (release = resolve));
        const page = await open(role, id, 390, async (p) => {
          await p.addInitScript(() => {
            const interval = window.setInterval;
            window.setInterval = (fn, n, ...rest) =>
              n === 1800 ? 0 : interval(fn, n, ...rest);
          });
          await p.route("**/api/dive/" + id, (route) =>
            ++reads === 1 ? route.fulfill({ json: opening }) : route.continue(),
          );
          await p.route("**/api/dive/" + id + "/feed?**", async (route) => {
            await ready;
            await route.fulfill({
              contentType: "text/event-stream",
              body: rows
                .map(
                  (v) =>
                    "id: " +
                    v.version +
                    "\ndata: " +
                    JSON.stringify(v) +
                    "\n\n",
                )
                .join(""),
            });
          });
        });
        await page.getByText(/Dreaming · v1/).waitFor();
        release();
        await page.getByText(/Published · v8/).waitFor();
        await sleep(200);
        assert.equal(reads, 2);
        if (role !== "keeper") {
          const stored = await page.evaluate(
            () =>
              new Promise((resolve) => {
                const req = indexedDB.open("lucid");
                req.onsuccess = () => {
                  const r = req.result
                    .transaction("pending")
                    .objectStore("pending")
                    .getAll();
                  r.onsuccess = () => resolve(r.result[0].snapshot.s);
                };
              }),
          );
          assert.deepEqual(check(role, stored), latest);
        }
        assert.deepEqual(rows[0], latest);
        await page.close();
        return {
          role,
          delivered: rows.map((v) => v.version),
          reads,
          final: latest.version,
          matched: true,
        };
      }),
    );
    save("reordered", replays);
    const captures = {};
    for (const world of ["L", "R", "K"]) {
      const dive = "pair-" + world.toLowerCase();
      await api("keeper", dive, {
        action: "open",
        world,
        channel: "echo",
        kind: "official",
        key: "start",
        testTicket: 0,
        version: 0,
      });
      await choose("iris", dive);
      await choose("echo", dive);
      captures[world] = {};
      for (const role of ["iris", "echo"]) {
        const http = check(role, await api(role, dive)),
          page = await open(role, dive);
        const downloads = [];
        page.on("download", (d) => downloads.push(d.suggestedFilename()));
        await page.getByText("Beat 2", { exact: true }).waitFor();
        const text = (await page.locator("main").innerText()).replace(
          dive,
          "DIVE",
        );
        const stored = await page.evaluate(async () => {
          const db = await new Promise((resolve) => {
            const req = indexedDB.open("lucid");
            req.onsuccess = () => resolve(req.result);
          });
          const data = await new Promise((resolve) => {
            const r = db.transaction("pending").objectStore("pending").getAll();
            r.onsuccess = () => resolve(r.result);
          });
          const { role, id } = JSON.parse(sessionStorage.seat);
          return {
            role,
            id,
            data,
            local: { ...localStorage },
            sessionKeys: Object.keys(sessionStorage),
          };
        });
        assert.deepEqual(check(role, stored.data[0].snapshot.s), http);
        const validation = await api(
          role,
          dive,
          {
            action: "choose",
            seat: role,
            bit: 1 - http.prescribed,
            key: "wrong",
            beat: 2,
            version: 3,
          },
          "",
          base,
          400,
        );
        const events = await feed(role, dive, 3);
        assert.deepEqual(events.at(-1), http);
        const links = await page.locator("[download]").count();
        captures[world][role] = {
          http,
          events,
          text,
          storage: JSON.parse(JSON.stringify(stored).replaceAll(dive, "DIVE")),
          downloads,
          links,
          validation,
        };
        await page.close();
      }
    }
    for (const role of ["iris", "echo"]) {
      assert.deepEqual(captures.L[role], captures.R[role]);
      assert.equal(captures.L[role].links, 0);
      assert.deepEqual(captures.L[role].downloads, []);
      assert.notEqual(captures.L[role].text, captures.K[role].text);
      assert.notDeepEqual(
        captures.L[role].http.signal,
        captures.K[role].http.signal,
      );
    }
    save("paired-browser", captures);
    const officialId = "pair-l";
    const privatePage = await open("iris", officialId);
    const local = await api("iris", officialId);
    await privatePage
      .getByText("Prescribed action " + local.prescribed)
      .waitFor();
    assert.equal(
      await privatePage.getByRole("button", { name: /^Choose [01]$/ }).count(),
      1,
    );
    await click(privatePage, "Choose " + local.prescribed);
    await privatePage.getByText("Choice sealed").waitFor();
    await choose("echo", officialId);
    await choose("iris", officialId);
    await choose("echo", officialId);
    await api("keeper", officialId, {
      action: "publish",
      key: "publish",
      version: 7,
    });
    await click(privatePage, "Archive");
    await privatePage.getByText(/Test ticket 0/).click();
    const publicView = await api("iris", officialId);
    assert(publicView.review.verified);
    assert(
      (await privatePage.locator("main").innerText()).includes(
        publicView.draw.id,
      ),
    );
    save("official-browser", {
      prescribed: local.prescribed,
      key: local.signal.key,
      review: publicView.review,
      draw: publicView.draw.id,
    });
    await privatePage.close();
    const ack = "acknowledgement";
    await api("keeper", ack, {
      action: "open",
      world: "K",
      channel: "silent",
      key: "open",
      version: 0,
    });
    const client = await open("iris", ack);
    let dropped = false;
    await client.route("**/api/dive/" + ack, async (route) => {
      if (route.request().method() === "POST" && !dropped) {
        await route.fetch();
        dropped = true;
        await route.abort();
      } else await route.continue();
    });
    await click(client, "Choose 1");
    await client.getByText(/Failed to fetch/).waitFor();
    await client.reload();
    await client.getByText(/acknowledgement recovered/).waitFor();
    assert.equal((await api("keeper", ack, undefined, "/events")).length, 2);
    await choose("echo", ack, 0);
    await client.getByText("Beat 2", { exact: true }).waitFor();
    await client.context().setOffline(true);
    await click(client, "Choose 1");
    await client.getByText(/Drafted · beat/).waitFor();
    await choose("iris", ack, 0);
    await client.context().setOffline(false);
    await client.getByText(/Superseded/).waitFor();
    await choose("echo", ack, 0);
    await client.getByText("Beat 3", { exact: true }).waitFor();
    await client.context().setOffline(true);
    await click(client, "Choose 0");
    await client.getByText(/Drafted · beat/).waitFor();
    await client.route(
      "**/api/dive/" + ack,
      (route) => route.fulfill({ status: 401, json: { message: "Expired" } }),
      { times: 1 },
    );
    await client.context().setOffline(false);
    await client.getByText(/Session expired/).waitFor();
    await client.getByLabel("Passphrase").fill(password("iris"));
    await click(client, "Enter theatre");
    await client.getByText(/sign-in changed/).waitFor();
    await click(client, "Sync draft");
    await client.getByText("Choice sealed").waitFor();
    save("acknowledgement", {
      dropped,
      reload: "original command recovered once",
      secondProfile: "superseded",
      expired: "401 then same seat sign-in and manual sync",
      final: await api("iris", ack),
    });
    console.log(
      "PASS lost acknowledgement, superseded choice, expired session recovery",
    );
    console.log(
      "PASS paired browser profiles, both roles, lost line, changed cue",
    );
  } catch (e) {
    for (const ctx of browser.contexts())
      for (const p of ctx.pages())
        console.log((await p.locator("main").innerText()).slice(0, 400));
    throw e;
  } finally {
    await browser.close();
  }
};
