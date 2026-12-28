"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Note } from "@/lib/form-guide";
import { post } from "./post";

/**
 * The chat pane. It answers questions from our fixed help text only. If the help text has no answer,
 * it says so and saves the question for a person. It never says how a check went.
 * Before the form is sent it keeps its own short conversation. In the inbox the conversation is the inbox thread.
 * On the form it is also the guide: it shows the next step and a note when a paper is caught or read.
 * Those come from lib/form-guide.ts, in fixed wording, with no AI.
 */
export function ChatPane({
  code,
  draft,
  inThread = false,
  guide,
}: {
  code: string | null;
  draft?: string;
  inThread?: boolean;
  guide?: { next: string; notes: (Note & { at: number })[] };
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [said, setSaid] = useState<
    { who: "you" | "us"; text: string; at: number }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const question = q.trim();
    if (!question || busy) return;
    setErr("");
    setBusy(true);
    const out = await post("/api/chat", { code, draft, question });
    setBusy(false);
    if (!out.ok) return setErr(out.error);
    setQ("");
    if (inThread) router.refresh();
    else
      setSaid((s) => [
        ...s,
        { who: "you", text: question, at: Date.now() },
        { who: "us", text: String(out.body.answer), at: Date.now() },
      ]);
  };
  const form = (
    <form className="ask" onSubmit={send}>
      <label className="field">
        <span>
          {inThread
            ? "Ask a question about the form or the papers"
            : "Ask a question"}
        </span>
        <input
          value={q}
          maxLength={500}
          onChange={(e) => setQ(e.target.value)}
          placeholder="For example: what is a cancelled cheque?"
          autoComplete="off"
        />
      </label>
      <button
        className="btn sm main"
        type="submit"
        disabled={busy || !q.trim()}
      >
        {busy ? "Asking…" : "Ask"}
      </button>
      <p className="err" aria-live="polite">
        {err}
      </p>
    </form>
  );
  if (inThread) return form;
  const thread = [
    ...said.map((m) => ({ ...m, tips: undefined as string[] | undefined })),
    ...(guide?.notes ?? []).map((n) => ({ ...n, who: "guide" as const })),
  ].sort((x, y) => x.at - y.at);
  return (
    <aside className="sheet chat chatpane" aria-label="Form guide">
      <div className="top">
        <h2>{guide ? "Form guide" : "Questions?"}</h2>
        <p className="small">
          {guide
            ? "We show your next step here, and tell you at once if a paper needs another try. Ask a question at the bottom."
            : "Ask how to fill in the form or which papers to send. Our assistant answers from our help text."}
        </p>
      </div>
      {guide && (
        <div className="next" role="status" aria-live="polite">
          <p className="who">Next step</p>
          <p>{guide.next}</p>
        </div>
      )}
      <div className="thread" aria-live="polite">
        {thread.length === 0 && (
          <p className="small">Nothing yet. Notes about your papers show here.</p>
        )}
        {thread.map((m, i) => (
          <div className={`msgb ${m.who === "you" ? "me" : ""}`} key={i}>
            <p className="who">
              {m.who === "you" ? "You" : m.who === "guide" && !("by" in m && m.by) ? "Form guide" : "Our assistant"}
            </p>
            <div className="tx">
              {m.text}
              {m.tips && (
                <ul className="tips">
                  {m.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>
      {form}
    </aside>
  );
}
