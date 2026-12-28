"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { LabData } from "@/lib/lab-view";
import { AutoRefresh } from "./auto-refresh";
import { OcrChecker } from "./ocr-checker";
import { KnownPapers } from "./known-papers";
import { post, when } from "./post";
import { PageHead } from "./page-head";

/** The test lab. The only place with demo and fault controls. */
export function LabView({ d }: { d: LabData }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [msg, setMsgState] = useState({ text: "", bad: false });
  const setMsg = (text: string, bad = false) => setMsgState({ text, bad });
  const [target, setTarget] = useState(d.open[0]?.id ?? "");
  const dlg = useRef<HTMLDialogElement>(null);
  const chosen = d.open.find((c) => c.id === target) ?? null;

  const run = async (key: string, url: string, data: unknown, then?: (b: Record<string, unknown>) => void) => {
    setBusy(key);
    setMsg("");
    const out = await post(url, data);
    setBusy("");
    if (!out.ok) return setMsg(out.error, true);
    then?.(out.body);
    router.refresh();
  };
  const open = (b: Record<string, unknown>) => b.caseId && router.push(`/vendor/${b.caseId}`);

  return (
    <>
      <AutoRefresh seconds={6} />
      <div className="demo lab-strip-top">
        <div className="chips">
          <b>Try a case</b>
          {d.stories.map((s) => (
            <button key={s.key} className="chip" disabled={Boolean(busy)} onClick={() => run(s.key, "/api/samples", { story: s.key }, open)}>
              {busy === s.key ? "Starting…" : s.title}
            </button>
          ))}
          <button className="chip" onClick={() => dlg.current?.showModal()}>
            Reset
          </button>
        </div>
        <p className="next">
          <b>Next:</b> {d.recent.length ? "Pick a case above to run it, or open one of the recent runs below." : "Press Reset once, then pick a case above. It opens the vendor page and runs."}
        </p>
      </div>

      <PageHead title="Scenario test lab">
        <p>Everything made here goes through the same reading and checks as a real form, and carries a &ldquo;Sample&rdquo; label. Real vendors never see this page.</p>
      </PageHead>
      {msg.text && (
        <p className={msg.bad ? "problem" : "note"} role={msg.bad ? "alert" : "status"} style={{ marginBottom: 18 }}>
          {msg.text}
        </p>
      )}

      <div className="stack">
        <div className="sheet pad">
          <h2>Settings</h2>
          <div className="todo set" style={{ marginTop: 10 }}>
            <div>
              <p>How papers are read</p>
              <p className="small">
                {d.mode === "live"
                  ? "Live (the default): a file in our database (our sample papers and the test dataset) is recognised by its exact contents and not read at all: its stored fields go straight to the checks, and the screen says \"Saved reading\". Any other paper is read by plain code (a PDF's own text, then OCR), and Gemini only if plain code is not sure. Gemini also reads every reply."
                  : "Saved readings: as Live, and test lab replies also use their picked answers instead of Gemini, and the screen says \"Saved reading\". Papers not in our database, and real replies, are still read as in Live."}
              </p>
              <p className="small" style={{ marginTop: 6 }}>
                Gemini&rsquo;s free plan allows about 20 requests a day per model. One vendor uses about 5, so live reading handles roughly 6 to 8 vendors a day.
                After that, nothing passes: sample papers use their saved reading, and anything else waits for a person or says &ldquo;Please try again later&rdquo;.
              </p>
            </div>
            <button className="btn sm" disabled={Boolean(busy)} onClick={() => run("mode", "/api/lab", { action: "mode", mode: d.mode === "live" ? "saved" : "live" })}>
              {d.mode === "live" ? "Use saved readings" : "Use live reading"}
            </button>
          </div>
          <div className="todo set">
            <div>
              <p>Sample cases on the dashboard</p>
              <p className="small">{d.hideSamples ? "Hidden, so the dashboard shows only real vendors." : "Shown, with a \"Sample\" label."}</p>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={d.hideSamples} onChange={(e) => run("hide", "/api/lab", { action: "hide-samples", hide: e.target.checked })} />
              Hide samples
            </label>
          </div>
        </div>

        <div className="sheet pad">
          <h2>Sample vendors</h2>
          <p className="small" style={{ margin: "4px 0 16px" }}>
            Seven made-up vendors: two normal ones and five that each show one hard case. Each button makes that vendor and runs it.
          </p>
          <div className="grid2 scen">
            {d.stories.map((s) => (
              <div className="tile" key={s.key}>
                <h3>{s.title}</h3>
                <ol className="left" style={{ margin: 0 }}>
                  {s.steps.map((x, i) => (
                    <li key={i} className="small">
                      {x}
                    </li>
                  ))}
                </ol>
                {s.then && <p className="small">Then: {s.then}</p>}
                {s.approvedBefore && <p className="small">An approved copy already exists, so check 13 will flag a new one. Reset first.</p>}
                <div>
                  <button className="btn sm main" disabled={Boolean(busy)} onClick={() => run(s.key, "/api/samples", { story: s.key }, open)}>
                    {busy === s.key ? "Starting…" : "Run this sample"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="sheet pad">
          <h2>Papers to try in our form</h2>
          <p className="small" style={{ margin: "4px 0 12px" }}>
            All made up. Download one, then add it in the form. The photos show the sharpness check: the blurry, dark and cut-off ones are pointed out before they are read.
          </p>
          <ul className="downloads">
            {d.papers.map((p) => (
              <li key={p.id}>
                <a className="link" href={`/api/samples/file?id=${encodeURIComponent(p.id)}`} download>
                  {p.label}
                </a>
                {p.faulty && <span className="small"> (faulty)</span>}
              </li>
            ))}
          </ul>
        </div>

        <OcrChecker />

        <KnownPapers />

        <div className="sheet pad">
          <h2>Faulty papers and the vendor&apos;s side</h2>
          <p className="small" style={{ margin: "4px 0 12px" }}>
            Pick an open sample case. Each button sends one paper into it as a reply from the vendor.
          </p>
          {d.open.length ? (
            <>
              <label className="field" style={{ maxWidth: 420 }}>
                <span>Send into</span>
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  {d.open.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid2" style={{ marginTop: 14 }}>
                {d.faulty.map((p) => (
                  <div className="tile" key={p.id}>
                    <h3>{p.label}</h3>
                    <p className="small">{p.expect}</p>
                    <div className="acts">
                      <button className="btn sm" disabled={Boolean(busy) || !target} onClick={() => run(p.id, "/api/lab", { action: "paper", caseId: target, paperId: p.id }, open)}>
                        {busy === p.id ? "Sending…" : "Send it"}
                      </button>
                      <a className="btn sm" href={`/api/samples/file?id=${encodeURIComponent(p.id)}`} download>
                        Download
                      </a>
                    </div>
                  </div>
                ))}
              </div>
              {chosen && (
                <div className="acts" style={{ marginTop: 16 }}>
                  <button
                    className="btn"
                    disabled={Boolean(busy) || chosen.waiting !== "vendor" || chosen.handedOver}
                    onClick={() => run("skip", "/api/lab", { action: "skip", caseId: target }, (b) => setMsg(String(b.said ?? "")))}
                  >
                    {chosen.handedOver ? "Handed to a person already" : `Skip ahead to day ${[3, 7, 10][Math.min(chosen.reminders, 2)]} with no reply`}
                  </button>
                  <Link className="btn" href={`/inbox/${chosen.code}`} target="_blank">
                    Act as the vendor
                  </Link>
                  <Link className="btn" href={`/vendor/${chosen.id}`}>
                    Open the case
                  </Link>
                </div>
              )}
              {chosen && chosen.waiting !== "vendor" && <p className="small" style={{ marginTop: 8 }}>Skip ahead works only while we are waiting for the vendor.</p>}
            </>
          ) : (
            <p className="small">No open sample cases. Run a sample vendor above first.</p>
          )}
        </div>

        <div className="sheet pad">
          <h2>Recent test runs</h2>
          <p className="small" style={{ margin: "4px 0 10px" }}>
            What should have happened against what did. A &ldquo;No&rdquo; is the quickest way to spot something faulty.
          </p>
          {d.recent.length ? (
            <div className="wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>What</th>
                    <th>Expected versus actual</th>
                    <th>Match</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recent.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link className="link" href={`/vendor/${r.id}`}>
                          {r.name}
                        </Link>
                      </td>
                      <td className="small">{r.what}</td>
                      <td className="small">
                        {r.result.rows.length
                          ? r.result.rows.map((x) => (
                              <span key={x.what} style={{ display: "block" }}>
                                {x.what}: {x.expected} / {x.actual}
                              </span>
                            ))
                          : "Nothing expected was set"}
                      </td>
                      <td className={r.result.match === null ? "small" : r.result.match ? "match" : "nomatch"}>{r.result.match === null ? (r.personActed ? "Changed by a person" : "Not checked") : r.result.match ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="small">Nothing run yet.</p>
          )}
        </div>

        <div className="sheet pad">
          <div className="sum">
            <h2>Saved tests</h2>
            <div className="acts">
              <Link className="btn sm main" href="/lab/builder">
                Build a test
              </Link>
              <button className="btn sm" disabled={Boolean(busy) || !d.tests.length} onClick={() => run("all", "/api/lab", { action: "run-all" }, (b) => setMsg(`Started ${b.count} tests. They run one at a time. This page updates by itself.`))}>
                {busy === "all" ? "Starting…" : "Run all"}
              </button>
            </div>
          </div>
          {d.tests.length ? (
            <div className="wrap" style={{ marginTop: 10 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Test</th>
                    <th>Last run</th>
                    <th>Match</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.tests.map((t) => (
                    <tr key={t.id}>
                      <td>{t.caseId ? <Link className="link" href={`/vendor/${t.caseId}`}>{t.name}</Link> : t.name}</td>
                      <td className="small">{t.lastRun ? when(t.lastRun) : "Never"}</td>
                      <td className={t.match === null ? "small" : t.match ? "match" : "nomatch"}>{t.match === null ? "Not yet" : t.match ? "Yes" : "No"}</td>
                      <td>
                        <span className="acts" style={{ flexWrap: "nowrap" }}>
                          <button className="btn sm" disabled={Boolean(busy)} onClick={() => run(t.id, "/api/lab", { action: "run-test", id: t.id }, open)}>
                            Run again
                          </button>
                          <Link className="btn sm" href={`/lab/builder?test=${t.id}`}>
                            Edit
                          </Link>
                          <button className="btn sm no" disabled={Boolean(busy)} onClick={() => confirm(`Delete "${t.name}"?`) && run(`del${t.id}`, "/api/lab", { action: "delete-test", id: t.id })}>
                            Delete
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="small" style={{ marginTop: 8 }}>
              No saved tests. Build one with the test form builder.
            </p>
          )}
        </div>
      </div>

      <dialog ref={dlg} aria-labelledby="rs-t">
        <div className="stp">
          <h2 id="rs-t">Reset the sample cases? This cannot be undone</h2>
          <p className="small">
            Every case made only of our made-up sample papers is deleted, with its papers and messages, including ones sent through the form. A case with any
            file a real vendor uploaded is kept, with its files. Kaveri Textiles and Lakeshore Design come back as approved &ldquo;Sample history&rdquo;. Saved tests are kept.
          </p>
          <div className="acts">
            <button
              className="btn no"
              disabled={Boolean(busy)}
              onClick={() =>
                run("reset", "/api/reset", { confirm: "RESET" }, () => {
                  dlg.current?.close();
                  setMsg("Reset done. Kaveri Textiles and Lakeshore Design are back as sample history.");
                })
              }
            >
              {busy === "reset" ? "Resetting…" : "Reset sample cases"}
            </button>
            <button className="btn" onClick={() => dlg.current?.close()}>
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
