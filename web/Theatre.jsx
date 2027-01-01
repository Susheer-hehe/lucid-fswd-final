import React, { useState } from "react";
function download(name, data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Grid({ heads, rows }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v ?? "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function timeline(log) {
  return (
    <Grid
      heads={[
        "Beat",
        "Iris / Echo cues",
        "Pair",
        "Index",
        "Tile",
        "Points",
        "Total",
        "First fracture",
      ]}
      rows={log.map((f) => [
        f.beat,
        f.signals.join(" / "),
        f.pair,
        f.index,
        f.tile,
        f.points,
        f.total,
        f.fracture,
      ])}
    />
  );
}
export default function Theatre({ api, task, busy }) {
  const [report, set] = useState(),
    [index, select] = useState(0),
    [file, upload] = useState();
  const run = report?.runs[index],
    c = run?.certificate,
    p = run?.pure;
  const load = (example) =>
    task(async () => {
      set(null);
      select(0);
      const body = example
        ? { example }
        : {
            file: btoa(
              Array.from(new Uint8Array(await file.arrayBuffer()), (b) =>
                String.fromCharCode(b),
              ).join(""),
            ),
          };
      set(await api("api/theatre", body));
    });
  return (
    <>
      <section>
        <h2>Memory Theatre</h2>
        <p>
          Compare the same instructions across every memory. Private rehearsals
          leave the live dive unchanged.
        </p>
        <button disabled={busy} onClick={() => load("lantern")}>
          Lantern Canal
        </button>
        <button disabled={busy} onClick={() => load("tidal")}>
          Rooms Below the Tide
        </button>
        <label>
          Custom atlas · JSON
          <input
            type="file"
            accept=".json"
            onChange={(e) => upload(e.target.files[0])}
          />
        </label>
        <button disabled={busy || !file} onClick={() => load()}>
          Analyse file
        </button>
        {busy && <span role="status">Checking strategies…</span>}
      </section>
      {report && (
        <>
          <section>
            <h2>{report.source.data.title}</h2>
            <code>{report.source.revision}</code>
            <p>
              Keeper floor{" "}
              <strong>{report.keeper.floor ?? "No intact plan"}</strong> ·
              Recommended sender{" "}
              <strong>{report.recommended ?? "No safe policy"}</strong>
            </p>
            <Grid
              heads={[
                "Experiment",
                "Safe vectors",
                "Pure floor",
                "Shared draw",
                "Gain over silence",
              ]}
              rows={report.summary.map((s, i) => [
                <button aria-current={index === i} onClick={() => select(i)}>
                  {s.mode}
                  {s.underwater ? " + loss" : ""}
                </button>,
                s.count,
                s.pure,
                s.value,
                s.gain,
              ])}
            />
            <details>
              <summary>Keeper paths and local conflicts</summary>
              {report.keeper.paths.map((x) => (
                <div key={x.world}>
                  {x.world} · {x.max ?? "Impossible"}
                  {timeline(x.replay)}
                </div>
              ))}
              <pre>{JSON.stringify(report.keeper.conflicts, null, 2)}</pre>
            </details>
            <button onClick={() => download("theatre", report)}>
              Export report and original bytes
            </button>
          </section>
          <section>
            <h2>
              {run.mode}
              {run.underwater ? " with additional loss" : ""}
            </h2>
            <p>
              {run.stats.explored} branches · {run.stats.fractures} fractured
              prefixes · {Math.round(run.stats.ms)} ms · {run.stats.peakRSSKiB}{" "}
              KiB peak RSS
            </p>
            <button
              onClick={() =>
                download(run.mode + (run.underwater ? "-loss" : ""), run)
              }
            >
              Export certificate
            </button>
            {!p ? (
              <p>No safe policy</p>
            ) : (
              <>
                <h3>Shared guarantee · {c.value}</h3>
                <Grid
                  heads={["Case", "Expectation", "Counterweight", "Tight"]}
                  rows={run.cases.map((x, i) => [
                    x,
                    c.expected[i],
                    c.worldWeights[i],
                    c.tight.includes(x) ? "Yes" : "",
                  ])}
                />
                {c.support.map((s, i) => (
                  <details key={i}>
                    <summary>
                      Table {i + 1} · {s.tickets} tickets · probability{" "}
                      {s.probability}
                    </summary>
                    <pre>{JSON.stringify(s.policy, null, 2)}</pre>
                  </details>
                ))}
                <h3>Best pure policy · {p.floor}</h3>
                <p>At the floor · {p.atFloor.join(", ")}</p>
                <details>
                  <summary>Winning table</summary>
                  <pre>{p.table}</pre>
                </details>
                <details>
                  <summary>Private replay</summary>
                  {p.replays.map((x, i) => (
                    <div key={i}>
                      {run.cases[i]} · {x.eligible} points{timeline(x.log)}
                    </div>
                  ))}
                </details>
                <details>
                  <summary>Information map</summary>
                  <p>
                    Each row is one world edge. Equal history keys share a
                    single decision.
                  </p>
                  {p.map.map((edges, t) => (
                    <div key={t}>
                      Beat {t + 1}
                      <Grid
                        heads={[
                          "Iris",
                          "World",
                          "Echo",
                          "Intact pairs",
                          "Chosen",
                        ]}
                        rows={edges.map((e, i) => [
                          e.iris,
                          run.cases[i],
                          e.echo,
                          e.allowed.join(" "),
                          e.chosen,
                        ])}
                      />
                    </div>
                  ))}
                </details>
              </>
            )}
            {run.dispute && (
              <details>
                <summary>Disputed opening</summary>
                <pre>{JSON.stringify(run.dispute, null, 2)}</pre>
              </details>
            )}
          </section>
        </>
      )}
    </>
  );
}
