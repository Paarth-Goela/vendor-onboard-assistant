"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "./post";

/** Runs one sample vendor through the same reading and checks as a real form, then opens its page. The same call as the test lab's buttons. */
export function RunSample({ story, label = "Test scenario", main = false }: { story: string; label?: string; main?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        className={`btn sm ${main ? "main" : ""}`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          const out = await post("/api/samples", { story });
          setBusy(false);
          if (!out.ok) return setErr(out.error);
          if (out.body.caseId) router.push(`/vendor/${out.body.caseId}`);
        }}
      >
        {busy ? "Starting…" : label}
      </button>
      <span className="err" aria-live="polite">
        {err}
      </span>
    </>
  );
}
