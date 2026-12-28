"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CaseDetail } from "@/lib/views";
import { post } from "@/components/post";

/** One request to the vendor actions route, then load the page again. Errors are shown in plain words. */
function useAct(id: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const act = async (data: Record<string, unknown>, done?: () => void) => {
    setErr("");
    setBusy(true);
    const out = await post(`/api/vendors/${id}`, data);
    setBusy(false);
    if (!out.ok) return setErr(out.error);
    done?.();
    router.refresh();
  };
  return { act, busy, err };
}

/** The Overview tab's tools for our team: the vendor's details, hold, and notes. */
export function Manage({ d }: { d: CaseDetail }) {
  const c = d.c;
  const pending = c.status === "pending";
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: c.name ?? "", contact: c.contact ?? "", email: c.email ?? "" });
  const [holdWhy, setHoldWhy] = useState("");
  const [note, setNote] = useState("");
  const details = useAct(c.id);
  const hold = useAct(c.id);
  const notes = useAct(c.id);

  return (
    <div className="sheet joined">
      <section className="pad" aria-labelledby="det-t">
        <div className="fr">
          <h2 id="det-t">Vendor details</h2>
          {!editing && (
            <button className="btn sm" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>
        {!editing ? (
          <dl className="facts">
            <div>
              <dt>Name</dt>
              <dd>{c.name ?? "Not known yet"}</dd>
            </div>
            <div>
              <dt>Trusted contact</dt>
              <dd>{c.contact ?? "None yet"}</dd>
            </div>
            <div>
              <dt>Email for alerts</dt>
              <dd>{c.email ?? "None given"}</dd>
            </div>
          </dl>
        ) : (
          <form
            className="stack"
            style={{ gap: 10, marginTop: 10 }}
            onSubmit={(e) => {
              e.preventDefault();
              details.act({ action: "edit", ...form }, () => setEditing(false));
            }}
          >
            <label className="field">
              <span>Name. Changing it runs the checks again</span>
              <input value={form.name} maxLength={120} disabled={!pending} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="field">
              <span>Trusted contact. Changing it undoes the bank confirmation, because that call was made to the old contact</span>
              <input value={form.contact} maxLength={80} disabled={!pending} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
            </label>
            <label className="field">
              <span>Email for alerts</span>
              <input type="email" value={form.email} maxLength={254} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            {!pending && <p className="small">This case is decided, so only the email can change.</p>}
            <span className="acts">
              <button className="btn sm main" type="submit" disabled={details.busy}>
                {details.busy ? "Saving…" : "Save"}
              </button>
              <button className="btn sm" type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </span>
          </form>
        )}
        <p className="err" aria-live="polite">
          {details.err}
        </p>
      </section>

      {pending && (
        <section className="pad" aria-labelledby="hold-t">
          <h2 id="hold-t">{c.on_hold ? "This case is on hold" : "Hold"}</h2>
          {c.on_hold ? (
            <>
              <p className="small" style={{ margin: "4px 0 10px" }}>
                Reason: {c.hold_reason}. While on hold there are no reminders, no handover on day 10, and Approve is locked.
              </p>
              <button className="btn sm" disabled={hold.busy} onClick={() => hold.act({ action: "unhold", reason: "" })}>
                Take it off hold
              </button>
            </>
          ) : (
            <>
              <p className="small" style={{ margin: "4px 0 10px" }}>
                Pause this case: no reminders, no handover on day 10, and Approve is locked until you take it off hold.
              </p>
              <div className="inline">
                <label className="field">
                  <span>Why put it on hold?</span>
                  <input value={holdWhy} maxLength={300} onChange={(e) => setHoldWhy(e.target.value)} />
                </label>
                <button className="btn sm" disabled={hold.busy || !holdWhy.trim()} onClick={() => hold.act({ action: "hold", reason: holdWhy }, () => setHoldWhy(""))}>
                  Put on hold
                </button>
              </div>
            </>
          )}
          <p className="err" aria-live="polite">
            {hold.err}
          </p>
        </section>
      )}

      <section className="pad" aria-labelledby="notes-t">
        <h2 id="notes-t">Notes for the team</h2>
        <p className="small" style={{ margin: "4px 0 10px" }}>
          Only our team sees these. The vendor never does.
        </p>
        <div className="inline">
          <label className="field">
            <span>Add a note</span>
            <textarea value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="btn sm" disabled={notes.busy || !note.trim()} onClick={() => notes.act({ action: "note", text: note }, () => setNote(""))}>
            {notes.busy ? "Saving…" : "Save note"}
          </button>
        </div>
        <p className="err" aria-live="polite">
          {notes.err}
        </p>
        {d.notes.length > 0 ? (
          <ul className="notes">
            {d.notes.map((n) => (
              <li key={n.id}>
                <time>{new Date(n.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
                <span>{n.body}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small">No notes yet.</p>
        )}
      </section>
    </div>
  );
}

/** The Messages tab: a person writes to the vendor in their own words. Code checks it like any message. */
export function WriteToVendor({ d }: { d: CaseDetail }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const w = useAct(d.c.id);
  const questions = d.messages.filter((m) => m.for_person);
  const red = (d.c.results ?? []).some((r) => r.result === "person" && !d.c.accepted?.[r.n]);
  return (
    <section className="sheet pad" aria-labelledby="write-t">
      <h2 id="write-t">Write to the vendor</h2>
      {questions.length > 0 && (
        <div className="warn" role="status" style={{ marginBottom: 12 }}>
          <span aria-hidden>?</span>
          <div>
            The vendor asked {questions.length === 1 ? "a question" : `${questions.length} questions`} the help text does not cover: &ldquo;{questions.map((q) => q.body).join("”, “")}&rdquo;. Your message answers it.
          </div>
        </div>
      )}
      <p className="small" style={{ margin: "4px 0 10px" }}>
        In your own words. It appears in their messages and sends an email alert with only a link. Code checks it first: no account number, no tax ID, no word
        like &ldquo;fraud&rdquo;, and no talk of checks or flags.
        {red && " This case has a red flag: the vendor must not learn why, so do not explain it."}
      </p>
      <form
        className="stack"
        style={{ gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          setSent(false);
          w.act({ action: "write", text }, () => {
            setText("");
            setSent(true);
          });
        }}
      >
        <label className="field">
          <span>Your message</span>
          <textarea value={text} maxLength={1500} rows={4} onChange={(e) => setText(e.target.value)} />
        </label>
        <span className="acts">
          <button className="btn sm main" type="submit" disabled={w.busy || !text.trim()}>
            {w.busy ? "Sending…" : "Send to the vendor"}
          </button>
        </span>
      </form>
      <p className="err" aria-live="polite">
        {w.err}
      </p>
      {sent && (
        <p className="small" aria-live="polite">
          Sent.
        </p>
      )}
    </section>
  );
}
