"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CheckResult } from "@/lib/checks/types";
import { current, read } from "@/lib/checks/papers";
import type { CaseDetail } from "@/lib/views";
import { Icon } from "@/components/icons";
import { post } from "@/components/post";
import { useOrigin } from "@/components/use-origin";
import { CopyLink } from "@/components/copy-link";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const ending = (x: string | null | undefined) => (x ? `ending ${x.slice(-4)}` : "not given");

/** The decision card. A person decides; every button here is checked again on the server. */
export function Decision({ d, texts }: { d: CaseDetail; texts: { rejected: string; refused: string } }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const origin = useOrigin();
  const c = d.c;
  const results = c.results ?? [];

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setErr("");
    if ((action === "approve" || action === "reject") && !reason.trim()) {
      setErr("Add a short reason first. It is saved in the history.");
      document.getElementById("reason")?.focus();
      return;
    }
    setBusy(action);
    const out = await post("/api/decisions", { caseId: c.id, action, reason, ...extra });
    setBusy("");
    if (!out.ok) return setErr(out.error);
    setReason("");
    router.refresh();
  };

  const card = (tag: string, cls: string, h: string, why: React.ReactNode, rest?: React.ReactNode, sections?: React.ReactNode) => (
    <div className="sheet dec">
      <div className="pad">
        <span className={`tag ${cls}`}>{tag}</span>
        <h1>{h}</h1>
        <div className="why small" style={{ fontSize: 15 }}>
          {why}
        </div>
        {rest}
      </div>
      {sections}
      <p className="err" aria-live="polite" style={{ padding: "0 22px 14px" }}>
        {err}
      </p>
    </div>
  );

  const reasonBox = (pick: string) => (
    <div className={`todo ${reason.trim() ? "ok" : ""}`}>
      <span className="o">{reason.trim() ? <Icon name="check" /> : null}</span>
      <label className="wide" htmlFor="reason">
        <p>Say why, for the record</p>
      </label>
      <div className="wide">
        <input id="reason" autoComplete="off" value={reason} maxLength={500} placeholder="Type a short reason" onChange={(e) => setReason(e.target.value)} />
        <button className="link small" type="button" onClick={() => setReason(pick)}>
          Use &ldquo;{pick}&rdquo;
        </button>
      </div>
    </div>
  );
  const rejectSection = (pick: string, main = false) => (
    <section>
      {reasonBox(pick)}
      <div className="acts" style={{ marginTop: 14 }}>
        <button className={`btn ${main ? "main" : "no"}`} disabled={Boolean(busy)} onClick={() => act("reject")}>
          {busy === "reject" ? "Rejecting…" : "Reject this vendor"}
        </button>
      </div>
      <p className="small" style={{ marginTop: 12 }}>
        They will be told: &ldquo;{texts.rejected}&rdquo;
      </p>
    </section>
  );

  if (c.status === "approved") return card("Approved", "g", "This vendor can be paid", `Reason: ${c.reason ?? ""}`);
  if (c.status === "rejected") return card("Rejected", "r", "This vendor was not accepted", `Reason: ${c.reason ?? ""}`);

  if (c.round < 1) {
    return (
      <div className="sheet pad">
        <h2>Waiting for the vendor to fill in our form</h2>
        <p className="small" style={{ margin: "6px 0 14px" }}>
          Send them this link if you have not yet. The case code {c.code} is already in it.
        </p>
        <div className="way">
          <CopyLink url={`${origin}/form?case=${c.code}`} />
        </div>
      </div>
    );
  }

  if (!c.results) return card("Nothing to do yet", "b", "The checks have not finished", "Wait for the run above, or press Run again if it stopped.");

  const red = results.filter((r) => r.result === "person" && !c.accepted?.[r.n]);
  const amber = results.filter((r) => r.result === "ask");
  // The last thing we asked for, not a reminder sent after it.
  const lastAsk = [...d.messages].reverse().find((m) => m.who === "assistant" && m.kind === "ask");

  if (c.handed_over)
    return card(
      "Your turn",
      "a",
      "The vendor has gone quiet",
      `${c.reminders >= 2 ? "Two reminders got no reply" : "No reply for 10 days"}. Call ${c.contact ?? "the vendor"} to ask what is holding them up.`,
      null,
      rejectSection("No reply after two reminders"),
    );

  if (c.next === "vendor" && !red.length) {
    const asks = amber.reduce((n, r) => n + Math.max(1, r.asks.length), 0);
    if (lastAsk?.body === texts.refused)
      return card(
        "Nothing to do yet",
        "a",
        "You refused the bank change",
        `${c.contact ?? "The trusted contact"} did not ask for it. We kept the first account, ${ending(c.baseline.accounts[0])}, and the assistant asked again for a letter for that account. You can also reject this vendor.`,
        null,
        rejectSection("The trusted contact did not ask for this change"),
      );
    return card(
      "Nothing to do yet",
      "a",
      c.round > 1 ? `Waiting for ${plural(asks, "more thing")}` : `Waiting for ${plural(asks, "thing")} from the vendor`,
      c.round > 1
        ? "The reply fixed some things, so the assistant asked only for what is left. You don't need to do anything."
        : `The assistant asked for ${asks === 1 ? "it" : "all of them in one message"}. You don't need to do anything.`,
    );
  }

  const bankChange = red.find((r) => r.n === 12);
  if (bankChange) {
    const paper = current(d.papers, "bank");
    const acc = paper ? read(paper, "accountNumber") : null;
    return card(
      "Your turn",
      "r",
      "The bank account has changed",
      <>
        {bankChange.sentence}. The assistant has stopped, and the vendor only sees &ldquo;under review&rdquo;.
      </>,
      <div className="pair">
        <div className="slip">
          <header>
            First form<span>What we saw first</span>
          </header>
          <dl>
            <div>
              <dt>Account number</dt>
              <dd>{c.baseline.accounts.map(ending).join(" or ") || "not given"}</dd>
            </div>
            <div>
              <dt>Bank code</dt>
              <dd>{c.baseline.bankCode ?? "not known"}</dd>
            </div>
          </dl>
        </div>
        <div className="slip">
          <header>
            New paper<span>{paper?.fileName}</span>
          </header>
          <dl>
            <div className="hit r">
              <dt>Account number</dt>
              <dd>{acc?.ok ? ending(acc.value) : "could not read"}</dd>
            </div>
          </dl>
        </div>
      </div>,
      <section>
        <h2>Call {c.contact ?? "the trusted contact"}, the trusted contact</h2>
        <p className="small" style={{ margin: "3px 0 14px" }}>
          Use the number our own team gave us, never one from the form. Then tell us what they said.
        </p>
        {!c.contact ? (
          <AddContact onAdd={(name) => act("contact", { contact: name })} />
        ) : (
          <div className="acts">
            <button className="btn" disabled={Boolean(busy)} onClick={() => act("change-confirmed")}>
              {busy === "change-confirmed" ? "Saving…" : "They confirmed the change"}
            </button>
            <button className="btn" disabled={Boolean(busy)} onClick={() => act("change-refused")}>
              {busy === "change-refused" ? "Saving…" : "They did not ask for this"}
            </button>
          </div>
        )}
      </section>,
    );
  }

  const copycat = red.find((r) => r.recommendReject);
  if (copycat)
    return card(
      "Your turn",
      "r",
      "This tax ID belongs to a vendor we already approved",
      <>
        {copycat.sentence}. We recommend rejecting this one. This cannot be accepted.
      </>,
      null,
      rejectSection("Same tax ID as an approved vendor, different bank account", true),
    );

  if (red.length)
    return card(
      "Your turn",
      "r",
      `${plural(red.length, "check")} ${red.length === 1 ? "needs" : "need"} you`,
      <>Read each one. If it is fine, accept it with a reason. If not, reject the vendor. The vendor only sees &ldquo;under review&rdquo;.</>,
      null,
      <>
        {red.map((r) => (
          <AcceptOne key={r.n} r={r} busy={Boolean(busy)} onAccept={(why) => act("accept", { n: r.n, reason: why })} />
        ))}
        {rejectSection("The papers do not hold up")}
      </>,
    );

  // Everything passed, or every red result was accepted by a person.
  const blockers = d.blockers.filter((b) => !/reason/i.test(b));
  const go = blockers.length === 0;
  return card(
    "Your turn",
    "b",
    "Everything agrees. Ready to approve",
    "The papers agree with each other. Finish these things to approve.",
    null,
    <section>
      {!c.contact && (
        <div className="todo">
          <span className="o" />
          <div>
            <p>Add a trusted contact</p>
            <p className="small">Someone our team already knows there. This form came with no case code.</p>
          </div>
          <div className="wide">
            <AddContact onAdd={(name) => act("contact", { contact: name })} />
          </div>
        </div>
      )}
      <Todo
        ok={Boolean(c.reg_confirmed_at)}
        t="The tax registration is active"
        s={c.reg_confirmed_at ? "Confirmed. Simulated, because this vendor is made up" : "Look it up on the official register. Here it is simulated, because the vendors are made up"}
        btn={
          !c.reg_confirmed_at && (
            <button className="btn sm main" disabled={Boolean(busy)} onClick={() => act("confirm-reg")}>
              I checked the register
            </button>
          )
        }
      />
      <Todo
        ok={Boolean(c.bank_confirmed_at)}
        t="The bank account is really theirs"
        s={c.bank_confirmed_at ? `Confirmed by phone with ${c.contact}. Simulated` : c.contact ? `Call ${c.contact}, never a number from the form` : "Add a trusted contact first"}
        btn={
          !c.bank_confirmed_at && (
            <button className={`btn sm ${c.reg_confirmed_at ? "main" : ""}`} disabled={Boolean(busy) || !c.contact} onClick={() => act("confirm-bank")}>
              They confirmed it
            </button>
          )
        }
      />
      {reasonBox("All checks passed and confirmed by phone")}
      <div className="acts" style={{ marginTop: 14 }}>
        <button
          className={`btn ${go && reason.trim() ? "main" : ""}`}
          aria-disabled={!go || !reason.trim()}
          disabled={Boolean(busy)}
          onClick={() => (go ? act("approve") : setErr(`Approve is locked. Waiting for: ${blockers.join("; ").toLowerCase()}.`))}
        >
          {!go || !reason.trim() ? (
            <>
              <Icon name="lock" /> Approve {c.name ?? ""}
            </>
          ) : busy === "approve" ? (
            "Approving…"
          ) : (
            `Approve ${c.name ?? ""}`
          )}
        </button>
        <button className="btn no" disabled={Boolean(busy)} onClick={() => act("reject")}>
          Reject
        </button>
      </div>
      {(!go || !reason.trim()) && (
        <div className="lock">
          Approve is locked. Waiting for:
          <ul>
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
            {!reason.trim() && <li>A reason, for the record</li>}
          </ul>
        </div>
      )}
    </section>,
  );
}

function Todo({ ok, t, s, btn }: { ok: boolean; t: string; s: string; btn: React.ReactNode }) {
  return (
    <div className={`todo ${ok ? "ok" : ""}`}>
      <span className="o">{ok ? <Icon name="check" /> : null}</span>
      <div>
        <p>{t}</p>
        <p className="small">{s}</p>
      </div>
      {btn || <span />}
    </div>
  );
}

function AcceptOne({ r, busy, onAccept }: { r: CheckResult; busy: boolean; onAccept: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return (
    <section>
      <div className="ck r" style={{ fontSize: 15 }}>
        <span className="mk">
          <Icon name="bang" />
        </span>
        <span>
          <span className="ti" style={{ fontWeight: 650 }}>
            {r.title}
          </span>
          <span className="nt" style={{ color: "var(--stop)" }}>
            {r.sentence}
          </span>
        </span>
      </div>
      {r.acceptable ? (
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <label className="field">
            <span>Accept with a reason</span>
            <input value={why} maxLength={300} onChange={(e) => setWhy(e.target.value)} placeholder="Why is this fine?" />
          </label>
          <div>
            <button className="btn sm" disabled={busy || !why.trim()} onClick={() => onAccept(why)}>
              Accept check {r.n}
            </button>
          </div>
        </div>
      ) : (
        <p className="small" style={{ marginTop: 6 }}>
          This one cannot be accepted. It can only be fixed, or the vendor rejected.
        </p>
      )}
    </section>
  );
}

function AddContact({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <label className="field">
        <span>Who do we already know there?</span>
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <div>
        <button className="btn sm" disabled={!name.trim()} onClick={() => onAdd(name)}>
          Add trusted contact
        </button>
      </div>
    </div>
  );
}
