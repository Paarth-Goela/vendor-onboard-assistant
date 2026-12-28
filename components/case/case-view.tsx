"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOrigin } from "@/components/use-origin";
import type { CheckResult, Fields, Reading } from "@/lib/checks/types";
import type { CaseDetail } from "@/lib/views";
import type { StepRow } from "@/lib/run";
import { Icon } from "@/components/icons";
import { Strip } from "@/components/strip";
import { clock, post } from "@/components/post";
import { Decision } from "./decision";
import { LabStrip } from "./lab-strip";
import { Manage, WriteToVendor } from "./manage";
import { TABS, type Tab } from "@/lib/tabs";
import { CopyButton } from "@/components/copy-link";

export const TITLES = [
  "Every document is there",
  "Each one is the right type",
  "Each one can be read",
  "The legal name agrees",
  "The account number agrees",
  "The company type agrees",
  "The PAN agrees",
  "The state agrees",
  "The bank's country agrees",
  "The tax ID is valid",
  "The bank code is valid",
  "The bank account has not changed",
  "The vendor is not already in our system",
  "The bank account is the vendor's own",
];
const GROUPS: [string, number, number][] = [
  ["Complete", 0, 3],
  ["Consistent", 3, 9],
  ["Credible", 9, 14],
];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const SOURCE = { google: "Google Form (parked)", ours: "Our AI form", sample: "Test lab" };
type Run = NonNullable<CaseDetail["run"]>;

/** The vendor page. While a run is going it asks for new steps every second, only while the tab is open. */
export function CaseView({ d, texts, tab = "overview" }: { d: CaseDetail; texts: { rejected: string; refused: string }; tab?: Tab }) {
  const router = useRouter();
  const [run, setRun] = useState<Run | null>(d.run);
  const [shown, setShown] = useState(d.running ? 0 : Infinity);
  const [skip, setSkip] = useState(false);
  const live = run?.status === "running";
  const watching = d.running || (run && shown < run.steps.length && !skip);

  // The page gives this view a new key when the run changes, so state starts fresh without syncing effects.

  // Ask for new steps every second while the run is going and the tab is open.
  useEffect(() => {
    if (!live) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch(`/api/runs/${d.c.id}`, { cache: "no-store" }).catch(() => null);
      const body = res?.ok ? await res.json() : null;
      if (!stop && body?.run) setRun(body.run);
    };
    const t = setInterval(tick, 1000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [live, d.c.id]);

  // Reveal finished steps one by one, so people can follow. The times shown are the real ones.
  const finished = run ? run.steps.filter((s) => s.finished_at).length : 0;
  const reduced = typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (shown >= finished) return;
    const t = setTimeout(() => setShown((n) => n + 1), skip || reduced ? 0 : 280);
    return () => clearTimeout(t);
  }, [shown, finished, skip, reduced]);

  // When the run is over and everything is shown, load the new state once.
  const refreshed = useRef<string | null>(null);
  useEffect(() => {
    if (!run || run.status === "running" || !d.running) return;
    if (shown < run.steps.length && !skip) return;
    if (refreshed.current === run.id) return;
    refreshed.current = run.id;
    router.refresh();
  }, [run, shown, skip, d.running, router]);

  const steps = run?.steps ?? [];
  const visible = watching ? steps.slice(0, skip ? steps.length : shown) : steps;
  const stopped = run && (run.status === "stopped" || run.status === "failed");

  return (
    <>
      {d.c.source === "sample" && <LabStrip d={d} busy={Boolean(watching)} />}
      <div className="title">
        <div>
          <p className="eyebrow">Vendor case</p>
          <h1>
            {d.c.name ?? "Name not known yet"}
            {d.c.source === "sample" && <span className="label-sample">Sample</span>}
          </h1>
          <p className="small" style={{ fontSize: 14, marginTop: 4 }}>
            Case {d.c.code} · {d.c.answers.country ?? "Country not given yet"} · Trusted contact: {d.c.contact ?? "none, this form had no case code"}
          </p>
        </div>
        {watching && (
          <button className="btn sm" onClick={() => setSkip(true)}>
            Skip to the result
          </button>
        )}
      </div>
      <QuickActions d={d} />
      <section className="sheet casepanel" aria-label="Application">
        <Status d={d} watching={Boolean(watching)} />
        <Steps d={d} run={run} visible={visible} watching={Boolean(watching)} />
        {stopped && <Stopped caseId={d.c.id} failed={run!.status === "failed"} />}
        <nav className="tabs" aria-label="This vendor">
          {TABS.map((t) => (
            <Link key={t.id} href={t.id === "overview" ? `/vendor/${d.c.id}` : `/vendor/${d.c.id}?tab=${t.id}`} aria-current={tab === t.id ? "page" : undefined} scroll={false}>
              {t.label}
              {t.id === "messages" && d.messages.some((m) => m.for_person) && <span className="dot" aria-label="A question is waiting for a person" />}
            </Link>
          ))}
        </nav>
        {watching && tab === "overview" ? (
          <div className="stack">
            <LiveRun visible={visible} running={live} />
          </div>
        ) : tab === "messages" ? (
          <div className="case">
            <div className="stack">
              <WriteToVendor d={d} />
            </div>
            <Chat d={d} />
          </div>
        ) : (
          <div className="stack">
            {tab === "overview" && (
              <div className="ov">
                <div className="stack">
                  <Decision d={d} texts={texts} />
                </div>
                <div className="stack">
                  <Manage d={d} />
                </div>
              </div>
            )}
            {tab === "checks" && (d.c.results ? <ChecksBox d={d} /> : <p className="small sheet pad">The checks have not run yet. They run when the vendor sends the form.</p>)}
            {tab === "papers" && (d.papers.length ? <Papers d={d} open /> : <p className="small sheet pad">No papers yet. They appear here when the vendor sends them, and are kept until a person deletes one.</p>)}
            {tab === "history" && (
              <>
                <HistoryBox d={d} open />
                {d.c.extras?.length > 0 && <Extras extras={d.c.extras} />}
              </>
            )}
          </div>
        )}
      </section>
      <div className="sr" aria-live="polite">
        {watching ? (visible.at(-1)?.title ?? "Starting the run") : d.state.why}
      </div>
    </>
  );
}

/** The row of quick links under the title. Opening the vendor's own form or inbox is for sample cases only, as with "Act as the vendor". */
function QuickActions({ d }: { d: CaseDetail }) {
  const origin = useOrigin();
  const sample = d.c.source === "sample";
  return (
    <div className="acts quick">
      <Link className="btn sm" href="/">
        Back to vendors
      </Link>
      {sample && d.c.round < 1 && (
        <Link className="btn sm" href={`/form?case=${d.c.code}`} target="_blank">
          Open vendor form
        </Link>
      )}
      {sample && d.c.round > 0 && (
        <Link className="btn sm" href={`/inbox/${d.c.code}`} target="_blank">
          Vendor inbox
        </Link>
      )}
      {d.c.status === "pending" && <CopyButton url={`${origin}/form?case=${d.c.code}`} label="Copy form link" />}
    </div>
  );
}

const STAGE: Record<string, string> = { you: "Needs you", vendor: "Waiting for the vendor", hold: "On hold", done: "Decided" };

/** Where the case stands, and how many of the 14 checks are clear: passed, not needed, or accepted by a person. Counted from the saved results. */
function Status({ d, watching }: { d: CaseDetail; watching: boolean }) {
  const r = d.c.results ?? [];
  const clear = r.filter((c) => c.result === "pass" || c.result === "not_needed" || (c.result === "person" && d.c.accepted?.[c.n])).length;
  const head = watching ? "The checks are running" : d.c.status !== "pending" ? d.state.label : d.c.round < 1 ? "Waiting for the vendor's form" : STAGE[d.state.group];
  return (
    <div className="status">
      <div className="fr">
        <div>
          <p className="eyebrow">Application status</p>
          <p className="stage">{head}</p>
        </div>
        <p className="count">
          {r.length ? `${clear} of 14 checks clear` : "Checks not run yet"}
          {r.length > 0 && <span className="small">Passed, not needed or accepted by a person</span>}
        </p>
      </div>
      <div className="progress" role="img" aria-label={`${clear} of 14 checks clear`}>
        <i style={{ width: `${(clear / 14) * 100}%` }} />
      </div>
    </div>
  );
}

function Steps({ d, run, visible, watching }: { d: CaseDetail; run: Run | null; visible: StepRow[]; watching: boolean }) {
  const sent = d.c.round < 1;
  const reads = (run?.steps ?? []).filter((s) => s.kind === "read" || s.kind === "reply");
  const readsShown = visible.filter((s) => (s.kind === "read" || s.kind === "reply") && s.finished_at).length;
  const checksShown = visible.filter((s) => s.kind === "check" && s.finished_at);
  const reading = watching && checksShown.length === 0;
  const checking = watching && !reading;
  const results = watching ? checkList(checksShown) : (d.c.results ?? null);
  const decided = d.c.status !== "pending";
  const st = [sent ? "on" : "done", sent ? "" : reading ? "on" : "done", sent || reading ? "" : checking ? "on" : "done", watching || sent ? "" : decided ? "done" : "on"];
  const mk = (i: number) => (st[i] === "done" ? <Icon name="check" /> : st[i] === "on" && watching ? <span className="spin" /> : null);
  const last = decided ? (d.c.status === "approved" ? "Approved" : "Rejected") : watching || sent ? "Not yet" : d.state.group === "you" ? "Waiting for you" : "Waiting for the vendor";
  return (
    <ol className="steps">
      <li className={st[0]}>
        <span className="t">
          {mk(0)}
          {sent ? "Form" : SOURCE[d.c.source]}
        </span>
        <span className="small">{sent ? "Not filled in yet" : d.c.round > 1 ? `Reply ${d.c.round - 1} received` : "Received"}</span>
      </li>
      <li className={st[1]}>
        <span className="t">{mk(1)}Papers read</span>
        <span className="small">{sent ? "Not yet" : reading ? (reads.length ? `Reading ${Math.min(readsShown + 1, reads.length)} of ${reads.length}` : "Starting") : plural(d.papers.length, "paper")}</span>
      </li>
      <li className={st[2]}>
        <span className="t">{mk(2)}14 checks</span>
        <Strip results={results} upto={watching ? checksShown.length : 14} />
      </li>
      <li className={st[3]}>
        <span className="t">{mk(3)}Decision</span>
        <span className="small">{last}</span>
      </li>
    </ol>
  );
}

const checkList = (steps: StepRow[]): CheckResult[] =>
  steps.map((s) => ({ n: s.n!, title: s.title, result: (s.result ?? "waiting") as CheckResult["result"], sentence: s.sentence ?? "", asks: [], reread: [], acceptable: false, recommendReject: false }));

const secs = (s: StepRow) => (s.finished_at ? `${((new Date(s.finished_at).getTime() - new Date(s.started_at).getTime()) / 1000).toFixed(1)} s` : "");

function LiveRun({ visible, running }: { visible: StepRow[]; running: boolean }) {
  const reads = visible.filter((s) => s.kind !== "check");
  const checks = visible.filter((s) => s.kind === "check");
  const byN = new Map(checks.map((s) => [s.n!, s]));
  const nowN = checks.length < 14 && reads.every((s) => s.finished_at) ? checks.length : -1;
  return (
    <>
      <div className="sheet pad">
        <h2 style={{ marginBottom: 10 }}>{checks.length ? "Papers read" : "Reading the papers"}</h2>
        {reads.length ? (
          <ul className="hist">
            {reads.map((s) => (
              <li key={s.ord}>
                <time>{clock(s.started_at)}</time>
                <span>
                  <b style={{ fontWeight: 600 }}>{s.title}</b> {s.saved && <span className="saved">Saved reading</span>}
                  <span className="small" style={{ display: "block" }}>
                    {s.finished_at ? `${s.sentence ?? ""}. Took ${secs(s)}` : "Reading…"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small">{running ? "Starting. Nothing new to read yet." : "No new papers to read."}</p>
        )}
      </div>
      <div className="sheet pad">
        <h2>Running the checks</h2>
        <div className="cols">
          {GROUPS.map(([g, x, y]) => (
            <div key={g}>
              <h3>{g}</h3>
              {TITLES.slice(x, y).map((t, j) => {
                const n = x + j + 1;
                const s = byN.get(n);
                const k = s ? cls(s.result) : n - 1 === nowN ? "now" : "x";
                return (
                  <div className={`ck ${k}`} key={n}>
                    <span className="mk">{k === "g" ? <Icon name="check" /> : k === "a" || k === "r" ? <Icon name="bang" /> : null}</span>
                    <span>
                      <span className="ti">{t}</span>
                      {s && (
                        <span className="nt">
                          {s.sentence} <span className="time">· {secs(s)}</span>
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

const cls = (r: string | null) => ({ pass: "g", ask: "a", person: "r", not_needed: "n", waiting: "w" })[r ?? "waiting"] ?? "w";

function Stopped({ caseId, failed }: { caseId: string; failed: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="sheet pad" role="alert" style={{ marginBottom: 18 }}>
      <h2>This run stopped</h2>
      <p className="small" style={{ margin: "4px 0 12px" }}>
        {failed ? "Something went wrong part way through." : "Nothing has moved for 60 seconds."} Nothing was passed. Running again is safe: papers already read are not read twice.
      </p>
      <button
        className="btn main"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const out = await post("/api/runs", { caseId });
          setBusy(false);
          if (!out.ok) return setErr(out.error);
          router.refresh();
        }}
      >
        {busy ? "Starting…" : "Run again"}
      </button>
      <p className="err" aria-live="polite">
        {err}
      </p>
    </div>
  );
}

/** One word for each result, so the list never relies on colour alone. */
const RESULT_WORD: Record<CheckResult["result"], string> = {
  pass: "Passed",
  ask: "Asked vendor",
  person: "Review",
  waiting: "Waiting",
  not_needed: "Not needed",
};

function ChecksBox({ d }: { d: CaseDetail }) {
  const [all, setAll] = useState(false);
  const r = d.c.results ?? [];
  const order = { person: 0, ask: 1, waiting: 2 } as Record<string, number>;
  const bad = r.filter((c) => c.result === "person" || c.result === "ask" || c.result === "waiting").sort((a, b) => order[a.result] - order[b.result] || a.n - b.n);
  const problems = r.filter((c) => c.result === "person" || c.result === "ask").length;
  const ok = r.filter((c) => c.result === "pass").length;
  const waiting = r.filter((c) => c.result === "waiting").length;
  const na = r.filter((c) => c.result === "not_needed").length;
  const row = (c: CheckResult) => {
    const acc = d.c.accepted?.[c.n];
    return (
      <div className={`chk ${cls(c.result)}`} key={c.n}>
        <span className={`badge ${acc ? "b" : cls(c.result)}`}>{acc ? "Accepted" : RESULT_WORD[c.result]}</span>
        <span className="chk-body">
          <span className="ti">
            {c.n}. {c.title}
          </span>
          <span className="nt">{c.sentence}</span>
          {acc && (
            <span className="nt" style={{ color: "var(--ink)" }}>
              Accepted by a person: {acc.why}
            </span>
          )}
        </span>
        {c.result === "person" && !acc && d.c.status === "pending" && (
          <Link className="btn sm" href={`/vendor/${d.c.id}`}>
            Review
          </Link>
        )}
      </div>
    );
  };
  return (
    <div className="sheet pad">
      <div className="sum">
        <h2>
          {problems ? `${plural(problems, "problem")}, ${ok} passed` : `All ${ok} checks passed`}
          {waiting ? `, ${waiting} waiting` : ""}
        </h2>
        <button className="link" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Hide the full list" : "See all 14"}
        </button>
      </div>
      {all ? (
        GROUPS.map(([g, x, y]) => (
          <div key={g} className="chkgroup">
            <h3>{g}</h3>
            {r.slice(x, y).map(row)}
          </div>
        ))
      ) : bad.length ? (
        <div className="chklist">{bad.map(row)}</div>
      ) : (
        <p className="small" style={{ marginTop: 4 }}>
          Complete, consistent and credible.{na ? ` ${na} checks are only for Indian companies.` : ""}
        </p>
      )}
    </div>
  );
}

const DOC: Record<Reading["docType"], string> = {
  pan_card: "PAN card",
  gst_certificate: "GST certificate",
  w9: "W-9",
  cancelled_cheque: "Cancelled cheque",
  bank_letter: "Bank letter",
  voided_check: "Voided check",
  other: "Not one we asked for",
};
const FIELD: [keyof Fields, string][] = [
  ["name", "Name"],
  ["legalName", "Legal name"],
  ["tradeName", "Trade name"],
  ["businessName", "Business name"],
  ["pan", "PAN"],
  ["gstin", "GSTIN"],
  ["state", "State"],
  ["businessType", "Business type"],
  ["ein", "EIN"],
  ["taxType", "Tax type"],
  ["signed", "Signed"],
  ["date", "Date"],
  ["accountName", "Account name"],
  ["accountNumber", "Account number"],
  ["bank", "Bank"],
  ["ifsc", "IFSC"],
  ["routing", "Routing number"],
];
export const PROBLEM: Record<string, string> = {
  locked: "Locked with a password, so we could not open it",
  damaged: "Damaged, so we could not open it",
  too_big: "Over 4 MB, so we did not keep it",
  too_many_pages: "More than 5 pages, so we did not read it",
  wrong_file_type: "Not a PDF, JPG or PNG, so we did not read it",
  not_read: "Not read yet. Gemini is busy. Press Run again later",
};
const show = (k: keyof Fields, v: unknown) =>
  v === null || v === undefined || v === "" ? "Not found" : k === "signed" ? (v ? "Yes" : "No") : k === "accountNumber" ? `ending ${String(v).slice(-4)}` : String(v);

export function Slip({ p }: { p: CaseDetail["papers"][number] }) {
  const r = p.first;
  const fields = r ? FIELD.filter(([k]) => k in r.fields) : [];
  return (
    <div className="slip">
      <header>
        {r ? DOC[r.docType] : "Not read"}
        <span title={p.fileName}>
          {p.fileName}
          {p.round > 1 ? `, reply ${p.round - 1}` : ""}
        </span>
      </header>
      <dl>
        {r && (
          <div>
            <dt>What it is</dt>
            <dd>{r.about}</dd>
          </div>
        )}
        {fields.map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{show(k, r!.fields[k])}</dd>
          </div>
        ))}
        {r && !r.readable && (
          <div className="hit a">
            <dt>Can it be read?</dt>
            <dd>No, it is too unclear</dd>
          </div>
        )}
        {p.problem && (
          <div className="hit r">
            <dt>Problem</dt>
            <dd>{PROBLEM[p.problem] ?? p.problem}</dd>
          </div>
        )}
        {p.second && JSON.stringify(p.second.fields) !== JSON.stringify(r?.fields) && (
          <div className="hit a">
            <dt>Second reading</dt>
            <dd>It read differently the second time</dd>
          </div>
        )}
        {p.refused && (
          <div className="hit r">
            <dt>Bank change</dt>
            <dd>Refused by a person</dd>
          </div>
        )}
        <div>
          <dt>
            {p.saved ? <span className="saved">Saved reading</span> : r ? `Read by ${p.model ?? "Gemini"}` : ""}
          </dt>
          <dd>
            {p.deleted ? (
              <span className="small">File deleted</span>
            ) : p.wiped ? (
              <span className="small">File wiped under the old 48-hour rule</span>
            ) : !p.hasFile ? null : (
              <a className="link small" href={`/api/papers/${p.id}`} target="_blank" rel="noopener noreferrer">
                Open the file
              </a>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

const KIND_TITLE: Record<string, string> = { pan: "PAN card", gst: "GST certificate", w9: "W-9", bank: "Bank proof", other: "Other papers" };
const KIND_OF_DOC: Record<string, string> = {
  pan_card: "pan",
  gst_certificate: "gst",
  w9: "w9",
  cancelled_cheque: "bank",
  bank_letter: "bank",
  voided_check: "bank",
  other: "other",
};
const PHOTO_SAID: Record<string, string> = { blurry: "blurry", dark: "too dark", cut_off: "cut off" };

/**
 * Every file the vendor sent, kept until a person deletes one. Sorted by kind, then newest first, with every version.
 * The newest of each kind is the one the checks use, unless a person refused it.
 */
function Papers({ d, open = false }: { d: CaseDetail; open?: boolean }) {
  if (!d.papers.length) return null;
  const kindOf = (p: CaseDetail["papers"][number]) => (p.first ? KIND_OF_DOC[p.first.docType] : p.slot ?? "other");
  const groups = ["pan", "gst", "w9", "bank", "other"]
    .map((k) => ({
      k,
      papers: d.papers.filter((p) => kindOf(p) === k).sort((a, b) => b.round - a.round || b.order - a.order || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    }))
    .filter((g) => g.papers.length);
  return (
    <details className="sheet pad" id="papers" open={open}>
      <summary>
        {plural(d.papers.length, "file")} from the vendor, kept until a person deletes one
      </summary>
      {groups.map((g) => (
        <div key={g.k} className="filegroup">
          <h3>{KIND_TITLE[g.k]}</h3>
          <div className="papers">
            {g.papers.map((p, i) => (
              <div key={p.id} className="version">
                <p className="small">
                  {g.papers.length > 1 ? `Version ${g.papers.length - i}${i === 0 && g.k !== "other" ? ", the one that counts" : ""}. ` : ""}
                  Sent {new Date(p.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {p.photoProblems.length ? `. The vendor sent it anyway after the form said it looked ${p.photoProblems.map((x) => PHOTO_SAID[x] ?? x).join(" and ")}` : ""}
                </p>
                <Slip p={p} />
                <FileActions p={p} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </details>
  );
}

function FileActions({ p }: { p: CaseDetail["papers"][number] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (p.deleted) {
    return (
      <p className="small deleted">
        File deleted by {p.deleted.by.toLowerCase() === "you" ? "a person" : p.deleted.by} on{" "}
        {new Date(p.deleted.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Reason: {p.deleted.reason}
      </p>
    );
  }
  if (p.wiped) return <p className="small">File wiped under the old 48-hour rule. What was read from it stays.</p>;
  if (!p.hasFile) return <p className="small">No file kept, because it could not be opened.</p>;
  const del = async () => {
    if (reason.trim().length < 3) return setErr("Type a reason first. It is saved in the history.");
    setBusy(true);
    const out = await post(`/api/papers/${p.id}`, { reason }, "DELETE");
    setBusy(false);
    if (!out.ok) return setErr(out.error);
    setOpen(false);
    router.refresh();
  };
  return (
    <div className="fileacts">
      <span className="acts">
        <a className="btn sm" href={`/api/papers/${p.id}`} target="_blank" rel="noopener noreferrer">
          View
        </a>
        <a className="btn sm" href={`/api/papers/${p.id}?download=1`} download>
          Download
        </a>
        <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          Delete
        </button>
      </span>
      {open && (
        <div className="delbox">
          <label className="field">
            <span>Why delete this file? The file goes for good. What was read from it and the history stay.</span>
            <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} autoFocus />
          </label>
          <span className="acts">
            <button type="button" className="btn sm no" disabled={busy} onClick={del}>
              {busy ? "Deleting…" : "Delete the file"}
            </button>
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>
              Keep it
            </button>
          </span>
          <p className="err" aria-live="polite">
            {err}
          </p>
        </div>
      )}
    </div>
  );
}

function Extras({ extras }: { extras: { label: string; value: string }[] }) {
  return (
    <details className="sheet pad">
      <summary>Other answers</summary>
      <p className="small" style={{ marginBottom: 8 }}>
        Answers to questions we do not know. They are kept as data. No check uses them.
      </p>
      <ul className="hist">
        {extras.map((x, i) => (
          <li key={i} style={{ gridTemplateColumns: "minmax(0,160px) minmax(0,1fr)" }}>
            <span className="small" style={{ overflowWrap: "anywhere" }}>
              {x.label}
            </span>
            <span style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{x.value || "(empty)"}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function HistoryBox({ d, open = false }: { d: CaseDetail; open?: boolean }) {
  return (
    <details className="sheet pad" open={open}>
      <summary>History</summary>
      <ol className="timeline">
        {d.history.map((h) => (
          <li key={h.id}>
            <b>{h.who}</b>
            <span>{h.body}</span>
            <time>{new Date(h.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
          </li>
        ))}
      </ol>
    </details>
  );
}

const BY: Record<string, string> = { ai: "Written by Gemini, checked by code", template: "Fixed template", fixed: "Fixed text", person: "Written by our team, checked by code" };
const byLabel = (w: string | null) => (!w ? "" : w.startsWith("help:") ? "From the help text" : BY[w] ?? "");

function Chat({ d }: { d: CaseDetail }) {
  const inbox = `${useOrigin()}/inbox/${d.c.code}`;
  return (
    <aside className="sheet chat">
      <div className="top">
        <h2>Messages</h2>
        <p className="small">This is all the vendor sees. They reply at {inbox}</p>
      </div>
      <div className="thread">
        {d.messages.length ? (
          d.messages.map((m) => (
            <div className={`msgb ${m.who === "vendor" ? "me" : ""}`} key={m.id}>
              <p className="who">
                {m.who === "vendor" ? (m.kind === "question" ? "Vendor's question" : "Vendor") : m.who === "team" ? "Our team" : "Assistant"}
                {byLabel(m.written_by) ? ` · ${byLabel(m.written_by)}` : ""}
                {m.for_person && <span className="tag">For a person to answer</span>}
              </p>
              <div className="tx">
                {m.body}
                {m.files?.length > 0 && (
                  <>
                    <br />
                    {m.files.map((f, i) => (
                      <span className="file" key={i}>
                        <Icon name="clip" />
                        {f}
                      </span>
                    ))}
                  </>
                )}
              </div>
            </div>
          ))
        ) : (
          <p className="small">No messages yet. The assistant writes if something is missing.</p>
        )}
      </div>
      {d.c.source === "sample" && d.c.status === "pending" && d.c.round > 0 && (
        <div className="reply">
          <Link className="btn play" href={`/inbox/${d.c.code}`} target="_blank">
            Act as the vendor
          </Link>
          <span className="small">Test lab only. Opens the vendor&apos;s inbox in a new tab.</span>
        </div>
      )}
    </aside>
  );
}
