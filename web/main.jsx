import { Playback, Matrix } from "./Performance";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { follow } from "./feed";
import { Provider, useDispatch, useSelector } from "react-redux";
import { configureStore, createSlice } from "@reduxjs/toolkit";
import { enqueue, remove, pending } from "./queue";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";
import Analysis from "./Theatre";
const slice = createSlice({
  name: "dream",
  initialState: {},
  reducers: { load: (s, a) => ({ ...s, ...a.payload }) },
});
const store = configureStore({ reducer: slice.reducer });
function Download({ name, data }) {
  return (
    <a
      download={name + ".json"}
      href={
        "data:application/json;charset=utf-8," +
        encodeURIComponent(JSON.stringify(data, null, 2))
      }
    >
      Export {name}
    </a>
  );
}
function Wave({ bits, label }) {
  return (
    <div>
      <b>{label}</b>
      <div className="wave">
        {[...bits].map((b, i) => (
          <span key={i} className={b === "1" ? "high" : "low"}>
            {b}
          </span>
        ))}
      </div>
    </div>
  );
}
function Laboratory({ atlas, api, path, task, busy }) {
  const [channel, C] = useState("silent"),
    [plan, P] = useState(),
    [mix, M] = useState([]),
    [result, R] = useState();
  const change = () => {
    P(null);
    M([]);
    R(null);
  };
  return (
    <>
      <section>
        <h2>Atlas</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {["World", "Place", "Iris", "Echo", "Link", "Tiles"].map(
                  (x) => (
                    <th key={x}>{x}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {atlas.worlds.map((w) => (
                <tr key={w.id}>
                  <td>{w.id}</td>
                  <td>{w.place}</td>
                  <td>{w.iris}</td>
                  <td>{w.echo}</td>
                  <td>{w.link}</td>
                  <td>
                    <code>{w.tiles.join(" / ")}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Weights {atlas.weights.join(" · ")} / Signal after beat{" "}
          {atlas.sendAfter}
        </p>
      </section>
      <section>
        <h2>Policy lab</h2>
        <label>
          Channel
          <select
            value={channel}
            onChange={(e) => {
              C(e.target.value);
              change();
            }}
          >
            {["silent", "iris", "echo"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button
          disabled={busy}
          onClick={() =>
            task(async () => P(await api(path + "/plan?channel=" + channel)))
          }
        >
          Search policies
        </button>
        {plan && (
          <>
            <p>
              {plan.explored} branches / {plan.count} classes
            </p>
            {plan.leaders.map((p, i) => (
              <details key={i}>
                <summary>
                  Plan {i + 1} · floor {p.floor} · [{p.pay.join(", ")}]
                </summary>
                <button
                  onClick={() => M([...mix, { weight: 1, policy: p.policy }])}
                >
                  Add to lottery
                </button>
                {p.rows.map((r) => (
                  <p key={r.world}>
                    {r.world} /{" "}
                    {r.trace.map((f) => String(f.iris) + f.echo).join(" → ")} /{" "}
                    {r.total}
                  </p>
                ))}
                <pre>{JSON.stringify(p.policy, null, 2)}</pre>
              </details>
            ))}
            <Download name="policies" data={plan} />
          </>
        )}
      </section>
      {mix.length > 0 && (
        <section>
          <h2>Shared draw</h2>
          {mix.map((x, i) => (
            <label key={i}>
              Shares for entry {i + 1}
              <input
                type="number"
                min="1"
                value={x.weight}
                onChange={(e) =>
                  M(
                    mix.map((r, j) =>
                      i === j ? { ...x, weight: +e.target.value } : r,
                    ),
                  )
                }
              />
            </label>
          ))}
          <button
            onClick={() =>
              task(async () =>
                R(await api(path + "/mix", { entries: mix, channel })),
              )
            }
          >
            Evaluate
          </button>
          <button
            onClick={() => {
              M([]);
              R(null);
            }}
          >
            Clear
          </button>
          {result && (
            <p>
              Floor {result.floor} / {result.pay.join(" · ")}
            </p>
          )}
          <Download name="lottery" data={{ entries: mix, channel }} />
        </section>
      )}
    </>
  );
}
function Theatre() {
  const saved = JSON.parse(sessionStorage.getItem("seat") || "{}");
  const [kind, K] = useState("rehearsal"),
    [ticket, setTicket] = useState(""),
    [frame, F] = useState(1),
    [status, S] = useState(""),
    [last, L] = useState(0);
  const epoch = React.useRef(0);
  const highWater = React.useRef(0);
  const route = () => decodeURIComponent(location.hash.slice(1) || "Dive");
  useEffect(() => {
    const change = () => G(route());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const dispatch = useDispatch(),
    { s, atlas, events, notes, bulletins } = useSelector((x) => x);
  const [role, R] = useState(saved.role || "keeper"),
    [password, P] = useState(""),
    [id, I] = useState(saved.id || "arch"),
    [token, T] = useState(saved.token || ""),
    [at, A] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [page, G] = useState(route),
    [world, W] = useState(""),
    [channel, C] = useState("silent"),
    [note, N] = useState(""),
    [drafts, Q] = useState([]);
  const path = "api/dive/" + id;
  const keeper = role === "keeper";
  async function api(url, data) {
    const res = await fetch("/" + url, {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: data && JSON.stringify(data),
    });
    const json = await res.json();
    if (res.status === 401 && token) {
      sessionStorage.removeItem("seat");
      T("");
      throw Error(
        "Session expired. Sign in to the same seat and dive, then review and sync drafts.",
      );
    }
    if (!res.ok)
      throw Object.assign(Error(json.message || res.status), {
        status: res.status,
      });
    return json;
  }
  async function task(fn) {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const mine = async () =>
    (await pending()).filter((x) => x.role === role && x.id === id);
  async function refresh() {
    const generation = ++epoch.current;
    if (!navigator.onLine) {
      if (highWater.current > 0) return;
      const cached = (await mine()).find((x) => x.snapshot);
      if (generation === epoch.current && cached && at === "") {
        dispatch(slice.actions.load(cached.snapshot));
        Q((await mine()).filter((x) => !x.snapshot));
      }
      return;
    }
    const [s, atlas] = await Promise.all([
      api(path + (at === "" ? "" : "?at=" + at)),
      api("api/atlas"),
    ]);
    const events =
      keeper || s.phase === "Published" ? await api(path + "/events") : [];
    const notes =
      s.phase === "Published" ? await api(path + "/notes") : { visible: [] };
    const bulletins = keeper ? await api(path + "/bulletins") : [];
    if (
      generation !== epoch.current ||
      (at === "" && s.version < highWater.current)
    )
      return;
    const snapshot = { s, atlas, events, notes, bulletins };
    if (at === "") {
      L(s.version);
      highWater.current = s.version;
      if (!keeper)
        await enqueue({
          role,
          id,
          tag: "view:" + role + ":" + id,
          snapshot: { ...snapshot, events: [] },
        });
    }
    if (generation === epoch.current) dispatch(slice.actions.load(snapshot));
    Q((await mine()).filter((x) => !x.snapshot));
  }
  async function sync(manual = false) {
    if (at !== "") return;
    for (const row of await mine()) {
      if (row.snapshot) continue;
      if (row.command) {
        if (row.session !== saved.session && !manual) {
          S("Drafted · sign-in changed, review and sync");
          continue;
        }
        const fresh = await api(path);
        const receipt = await api(path + "/receipt/" + row.tag);
        if (receipt.accepted)
          S(
            fresh.beat === row.command.beat
              ? "Sealed · acknowledgement recovered"
              : "Resolved · acknowledgement recovered",
          );
        else if (
          fresh.phase !== "Dreaming" ||
          fresh.submitted ||
          fresh.beat !== row.command.beat ||
          fresh.revision !== row.revision ||
          row.command.seat !== role
        ) {
          S("Superseded · another submission or beat");
        } else {
          try {
            const next = await api(path, row.command);
            S(next.submitted ? "Sealed" : "Resolved");
          } catch (e) {
            if (![400, 409].includes(e.status)) throw e;
            S(e.status === 409 ? "Superseded" : "Rejected · " + e.message);
          }
        }
      } else await api(path + "/notes", row.payload);
      await remove(row.tag);
    }
    await refresh();
  }
  async function annotate(text, op, beat = frame) {
    text = text.trim();
    const tag = crypto.randomUUID(),
      seen = [
        ...notes.visible,
        ...drafts.filter((x) => x.payload?.op === "add").map((x) => x.payload),
      ]
        .filter((n) => n.text === text && n.version === beat)
        .map((n) => n.tag);
    await enqueue({
      tag,
      id,
      role,
      payload: {
        tag,
        version: beat,
        text,
        op,
        seen: op === "remove" ? seen : [],
      },
    });
    N("");
    Q((await mine()).filter((x) => !x.snapshot));
    if (navigator.onLine) await sync();
  }
  useEffect(() => {
    if (!token) return;
    const renew = setInterval(async () => {
      if (!navigator.onLine || !saved.refresh) return;
      try {
        const result = await api("renew", { refresh: saved.refresh });
        if (
          JSON.parse(sessionStorage.getItem("seat") || "{}").token === token
        ) {
          sessionStorage.setItem(
            "seat",
            JSON.stringify({ ...saved, token: result.token }),
          );
          T(result.token);
        }
      } catch (e) {
        E(e.message);
      }
    }, 420000);
    let stream;
    const watch = () => {
      if (at !== "" || !navigator.onLine) return;
      stream?.abort();
      stream = new AbortController();
      follow(path, token, highWater.current, stream.signal, refresh).catch(
        () => {},
      ); // polling remains available
    };
    const connect = () => {
      watch();
      task(() => sync());
    };
    watch();
    task(async () => {
      await refresh();
      if (
        at === "" &&
        navigator.onLine &&
        (await mine()).some((x) => x.command)
      )
        await sync();
    });
    const timer = setInterval(() => {
      if (at === "" && navigator.onLine) refresh().catch((e) => E(e.message));
    }, 1800);
    window.addEventListener("online", connect);
    return () => {
      epoch.current++;
      stream?.abort();
      clearInterval(timer);
      clearInterval(renew);
      window.removeEventListener("online", connect);
    };
  }, [token, at]);
  const command = (action, extra = {}) =>
    task(async () => {
      const cmd = {
        action,
        ...extra,
        key: crypto.randomUUID(),
        version: s.version,
      };
      if (action === "choose") {
        if ((await mine()).some((x) => x.command)) return;
        await enqueue({
          role,
          id,
          tag: cmd.key,
          session: saved.session,
          revision: s.revision,
          command: { ...cmd, beat: s.beat },
        });
        S("Drafted");
        Q((await mine()).filter((x) => !x.snapshot));
        if (navigator.onLine) await sync();
        return;
      }
      await api(path, cmd);
      await refresh();
    });
  const alert = <div role="alert">{error}</div>;
  if (!token)
    return (
      <main className="login">
        <b>MEMORY THEATRE / 01</b>
        <h1>Lucid</h1>
        <p>One city · two guides</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            task(async () => {
              const result = await api("login", { name: role, password });
              highWater.current = 0;
              L(0);
              S("");
              Q([]);
              N("");
              W("");
              F(1);
              sessionStorage.setItem(
                "seat",
                JSON.stringify({
                  token: result.token,
                  role,
                  id,
                  session: crypto.randomUUID(),
                  refresh: result.refresh,
                }),
              );
              dispatch(slice.actions.load({ s: null }));
              A("");
              T(result.token);
              P("");
            });
          }}
        >
          <label>
            Seat
            <select value={role} onChange={(e) => R(e.target.value)}>
              {["keeper", "iris", "echo"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Passphrase
            <input
              type="password"
              value={password}
              onChange={(e) => P(e.target.value)}
              required
            />
          </label>
          <label>
            Dive
            <input required value={id} onChange={(e) => I(e.target.value)} />
          </label>
          <button>Enter theatre</button>
        </form>
        {alert}
      </main>
    );
  if (!s) return <main>Opening…{alert}</main>;
  return (
    <main>
      <header>
        <b>
          LUCID / {id} / {role}
        </b>
        <button
          onClick={async () => {
            try {
              await api("api/logout", {});
            } catch {}
            sessionStorage.clear();
            location.href = location.pathname;
            location.reload();
          }}
        >
          Exit
        </button>
      </header>
      <h1>{s.title}</h1>
      <div className="bar">
        <strong>
          {s.phase} · v{s.version}
        </strong>
        <span>{s.channel}</span>
        {(keeper || last > 0) && (
          <select
            aria-label="Version"
            value={at}
            onChange={(e) => A(e.target.value)}
          >
            <option value="">Live</option>
            {(keeper
              ? [0, ...events.map((e) => e.version)]
              : Array.from({ length: Math.ceil(last / 2) }, (_, i) => 2 * i + 1)
            ).map((x) => (
              <option key={x} value={x}>
                Version {x}
              </option>
            ))}
          </select>
        )}
      </div>
      <nav>
        {[
          "Dive",
          "Atlas",
          ...(keeper ? ["Memory Theatre", "Certificates"] : []),
          ...(keeper || s.phase === "Published" || s.phase === "Asleep"
            ? ["Laboratory", "Journal", "Archive"]
            : []),
        ].map((x) => (
          <button
            key={x}
            aria-current={page === x}
            onClick={() => {
              location.hash = x;
              G(x);
            }}
          >
            {x}
          </button>
        ))}
        <button onClick={() => task(refresh)}>Refresh</button>
      </nav>
      {alert}
      {page === "Atlas" && (
        <section>
          <h2>Public atlas</h2>
          <pre>{JSON.stringify(atlas, null, 2)}</pre>
        </section>
      )}
      {page === "Archive" &&
        (s.review ? (
          <Playback s={s} />
        ) : (
          <section>Replay becomes available after publication.</section>
        ))}
      {page === "Laboratory" &&
        (keeper || s.phase === "Published" || s.phase === "Asleep") && (
          <Matrix {...{ api, path, task }} />
        )}
      {page === "Dive" && (
        <>
          <fieldset disabled={busy || at !== ""}>
            {s.phase === "Asleep" &&
              (keeper ? (
                <section>
                  <h2>Choose a memory</h2>
                  <label>
                    Performance
                    <select value={kind} onChange={(e) => K(e.target.value)}>
                      <option>rehearsal</option>
                      <option>official</option>
                    </select>
                  </label>
                  <label>
                    World
                    <select onChange={(e) => W(e.target.value)}>
                      {atlas.worlds.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.id} / {w.place}
                        </option>
                      ))}
                    </select>
                  </label>
                  {kind === "official" && atlas.testDraw && (
                    <label>
                      Test mode · zero-based ticket (leave empty for live draw)
                      <input
                        type="number"
                        min="0"
                        value={ticket}
                        onChange={(e) => setTicket(e.target.value)}
                      />
                    </label>
                  )}
                  <label>
                    Signal source
                    <select onChange={(e) => C(e.target.value)}>
                      {["silent", "iris", "echo"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    onClick={() =>
                      command("open", {
                        kind,
                        ...(kind === "official" &&
                        atlas.testDraw &&
                        ticket !== ""
                          ? { testTicket: Number(ticket) }
                          : {}),
                        revision: atlas.revision,
                        world: world || atlas.worlds[0].id,
                        channel,
                      })
                    }
                  >
                    Open dive
                  </button>
                </section>
              ) : (
                <p>Waiting for the keeper</p>
              ))}
            {s.signal && (
              <section>
                <h2>
                  {s.phase === "Awake"
                    ? "Waiting for publication"
                    : "Beat " + s.beat}
                </h2>
                <div className="columns">
                  <Wave bits={s.signal.prefix} label="Private signal" />
                  <Wave bits={s.signal.own} label="Your decisions" />
                </div>
                <p>
                  {[...s.signal.prefix]
                    .map((x) =>
                      role === "iris"
                        ? x === "1"
                          ? "Light"
                          : "Shade"
                        : x === "1"
                          ? "Sound"
                          : "Quiet",
                    )
                    .join(" → ")}
                </p>
                <p>
                  Whisper ·{" "}
                  {s.signal.message === "?"
                    ? "? Message lost. The sender chose a bit, but you cannot see which."
                    : s.signal.message === "_"
                      ? "No incoming message"
                      : s.signal.message}
                </p>
                <code>{s.signal.key}</code>
                {s.table && (
                  <>
                    <p>Prescribed action {s.prescribed}</p>
                    <details>
                      <summary>Your instructions</summary>
                      <pre>{JSON.stringify(s.table, null, 2)}</pre>
                    </details>
                  </>
                )}
                <p role="status">
                  {status === "Sealed" && !s.submitted ? "Resolved" : status}
                </p>
                {drafts
                  .filter((x) => x.command)
                  .map((x) => (
                    <p key={x.tag}>
                      Drafted · beat {x.command.beat} · choice {x.command.bit}
                      <button onClick={() => task(() => sync(true))}>
                        Sync draft
                      </button>
                    </p>
                  ))}
                {s.phase === "Dreaming" &&
                  (s.submitted ? (
                    <strong>Choice sealed</strong>
                  ) : (
                    (s.prescribed == null ? [0, 1] : [s.prescribed]).map(
                      (bit) => (
                        <button
                          key={bit}
                          disabled={drafts.some((x) => x.command)}
                          onClick={() => command("choose", { seat: role, bit })}
                        >
                          Choose {bit}
                        </button>
                      ),
                    )
                  ))}
              </section>
            )}
            {s.trace && (
              <section>
                <h2>
                  World {s.world} · {s.result.eligible ?? "No final score"}
                </h2>
                <p>
                  {s.result.fracture || "Intact"} · Diagnostic points{" "}
                  {s.result.total}
                </p>
                {s.trace.map((f, i) => (
                  <div key={i}>
                    Beat {i + 1} / Iris {f.iris} / Echo {f.echo} / cues{" "}
                    {s.result.log[i].signals.join("/")} · index{" "}
                    {s.result.log[i].index} · {s.result.log[i].tile} · running
                    score {s.result.log[i].total}
                  </div>
                ))}
                {s.phase === "Awake" && keeper && (
                  <button onClick={() => command("publish")}>
                    Publish memory
                  </button>
                )}
              </section>
            )}
          </fieldset>
        </>
      )}
      {keeper && ["Memory Theatre", "Certificates"].includes(page) && (
        <Analysis {...{ api, task, busy }} />
      )}
      {page === "Laboratory" &&
        (keeper || s.phase === "Published" || s.phase === "Asleep") && (
          <Laboratory {...{ atlas, path, api, task, busy }} />
        )}
      {page === "Journal" &&
        (keeper || s.phase === "Published" || s.phase === "Asleep") && (
          <>
            <section>
              <h2>Record</h2>
              {events.length ? (
                <Download name={id} data={events} />
              ) : (
                <p>No public record available</p>
              )}
              {events.map((e) => (
                <div key={e.version}>
                  <button onClick={() => A(String(e.version))}>
                    v{e.version}
                  </button>{" "}
                  {e.actor} / {e.command.action} {e.command.bit}
                </div>
              ))}
              {keeper && <p>Projections · {bulletins.length}</p>}
            </section>
            {s.phase === "Published" && (
              <section>
                <h2>Restoration notes</h2>
                <label>
                  Resolved beat
                  <select value={frame} onChange={(e) => F(+e.target.value)}>
                    {s.trace.map((_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Note
                  <input
                    value={note}
                    maxLength={90}
                    onChange={(e) => N(e.target.value)}
                  />
                </label>
                <button
                  disabled={!note.trim()}
                  onClick={() => task(() => annotate(note, "add"))}
                >
                  Add note
                </button>
                <button onClick={() => task(() => sync(true))}>
                  Sync drafts
                </button>
                {drafts
                  .filter((x) => x.payload)
                  .map((r) => (
                    <p key={r.tag}>Queued · {r.payload.text}</p>
                  ))}
                {notes.visible.map((n) => (
                  <p key={n.tag}>
                    Beat {n.version} · {n.text} ·{" "}
                    {notes.rows.find((x) => x.payload.tag === n.tag)?.actor}{" "}
                    <button
                      onClick={() =>
                        task(() => annotate(n.text, "remove", n.version))
                      }
                    >
                      Remove
                    </button>
                  </p>
                ))}
              </section>
            )}
          </>
        )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <Theatre />
  </Provider>,
);
