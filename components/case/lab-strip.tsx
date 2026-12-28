"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CaseDetail } from "@/lib/views";
import { post } from "@/components/post";

/**
 * The dark demo strip from the mockup. It appears only on sample cases made in the test lab,
 * never on a real vendor's page.
 */
export function LabStrip({ d, busy }: { d: CaseDetail; busy: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const lab = d.lab;
  const next = lab?.hasNext ? lab.story.steps[lab.step + 1] : null;
  const hint = busy
    ? "Watch the papers being read and the 14 checks running."
    : d.c.status !== "pending"
      ? "This case is finished. Go back to the test lab for another."
      : next
        ? `Press "${next.label}" to send the vendor's next reply.`
        : lab?.story.then && d.state.group === "you"
          ? lab.story.then
          : d.state.group === "vendor"
            ? 'Press "Act as the vendor" under Messages to reply, or skip ahead in the test lab.'
            : "Decide on the card below.";

  const sendNext = async () => {
    setSending(true);
    setErr("");
    const out = await post("/api/samples", { caseId: d.c.id });
    setSending(false);
    if (!out.ok) return setErr(out.error);
    router.refresh();
  };

  return (
    <div className="demo lab-strip-case">
      <div className="chips">
        <b>Test lab</b>
        <Link className="chip" href="/lab">
          Back to the test lab
        </Link>
        {lab && <span className="chip" aria-label="Sample story">{lab.story.title}, step {lab.step + 1} of {lab.story.steps.length}</span>}
        {next && d.c.status === "pending" && (
          <button className="chip" aria-pressed="true" disabled={busy || sending} onClick={sendNext}>
            {sending ? "Sending…" : next.label}
          </button>
        )}
      </div>
      <p className="next">
        <b>Next:</b> {hint}
      </p>
      {lab?.says && (
        <p className="next">
          <b>Should happen:</b> {lab.says}
        </p>
      )}
      {d.expected && d.expected.rows.length > 0 && (
        <div className="wrap" style={{ marginTop: 8 }}>
          <table className="tbl" style={{ color: "#E7EEF0" }}>
            <thead>
              <tr>
                <th style={{ color: "#BFD0D5" }}>Expected versus actual</th>
                <th style={{ color: "#BFD0D5" }}>Expected</th>
                <th style={{ color: "#BFD0D5" }}>Actual</th>
                <th style={{ color: "#BFD0D5" }}>Match</th>
              </tr>
            </thead>
            <tbody>
              {d.expected.rows.map((r) => (
                <tr key={r.what}>
                  <td style={{ borderColor: "#3C5862" }}>{r.what}</td>
                  <td style={{ borderColor: "#3C5862" }}>{r.expected}</td>
                  <td style={{ borderColor: "#3C5862" }}>{r.actual}</td>
                  <td style={{ borderColor: "#3C5862", fontWeight: 600 }}>{r.match ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {err && (
        <p className="next" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
