import React, { useState, useEffect } from "react";
export function Playback({ s }) {
  const [step, set] = useState(0),
    [playing, toggle] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (step === s.trace.length - 1) {
      toggle(false);
      return;
    }
    const timer = setTimeout(() => set(step + 1), 1600);
    return () => clearTimeout(timer);
  }, [step, playing]);
  const frame = s.result.log[step],
    r = s.review;
  return (
    <section>
      <h2>Published performance · {s.world}</h2>
      <p>
        {r.verified ? "Verified" : "Verification failed"} · {s.kind} ·{" "}
        {s.result.fracture || "Intact"}
      </p>
      {s.draw && (
        <>
          <p>
            Realised {s.result.eligible} with probability {r.probability}. This
            memory expects {r.expected}. The lottery guarantees at least{" "}
            {r.guarantee} on average across draws. Individual performances can
            differ.
          </p>
          <details>
            <summary>
              {s.draw.test ? "Test" : "Live"} ticket {s.draw.ticket} of{" "}
              {s.draw.total} · zero-based
            </summary>
            <pre>{JSON.stringify(s.draw, null, 2)}</pre>
          </details>
        </>
      )}
      <button disabled={!step} onClick={() => set(step - 1)}>
        Previous
      </button>
      <button
        onClick={() => {
          if (!playing && step === s.trace.length - 1) set(0);
          toggle(!playing);
        }}
      >
        {playing ? "Pause" : "Play"}
      </button>
      <button
        disabled={step === s.trace.length - 1}
        onClick={() => set(step + 1)}
      >
        Next
      </button>
      <h3>
        Beat {step + 1} · pair {frame.pair} · {frame.tile} · {frame.total}{" "}
        points
      </h3>
      <div className="columns">
        {r.histories[step].map((x) => (
          <article key={x.seat}>
            <strong>{x.seat}</strong>
            <p>
              <code>{x.key}</code>
            </p>
            Choice {x.choice} · message {x.message === "?" ? "lost" : x.message}
          </article>
        ))}
      </div>
    </section>
  );
}
export function Matrix({ api, path, task }) {
  const [data, set] = useState(),
    [choices, select] = useState([0, 1]),
    [run, show] = useState();
  return (
    <section>
      <h2>Policy comparison</h2>
      {["silent", "iris", "echo"].map((m) => (
        <button
          key={m}
          onClick={() =>
            task(async () => {
              set(await api(path + "/plan?channel=" + m));
              show(null);
            })
          }
        >
          {m}
        </button>
      ))}
      {data &&
        (data.count ? (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Policy</th>
                    {data.leaders[0].rows.map((r) => (
                      <th key={r.world}>{r.world}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.leaders.map((p, i) => (
                    <tr key={i}>
                      <th>{i + 1}</th>
                      {p.rows.map((r) => (
                        <td key={r.world}>
                          <button
                            aria-label={
                              "Policy " +
                              (i + 1) +
                              " world " +
                              r.world +
                              " score " +
                              r.total
                            }
                            onClick={() => show(r)}
                          >
                            {r.total}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {run && (
              <section>
                World {run.world}
                {run.log.map((f) => (
                  <p key={f.beat}>
                    Beat {f.beat} · {f.signals.join("/")} · pair {f.pair} ·
                    index {f.index} · {f.tile} · total {f.total}
                  </p>
                ))}
              </section>
            )}
            <div className="columns">
              {choices.map((v, i) => (
                <article key={i}>
                  <label>
                    Policy {i ? "B" : "A"}
                    <select
                      value={v}
                      onChange={(e) =>
                        select(
                          choices.map((n, j) =>
                            i === j ? +e.target.value : n,
                          ),
                        )
                      }
                    >
                      {data.leaders.map((_, j) => (
                        <option key={j} value={j}>
                          {j + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <pre>{data.leaders[v]?.table}</pre>
                </article>
              ))}
            </div>
          </>
        ) : (
          <p>No safe policy</p>
        ))}
    </section>
  );
}
