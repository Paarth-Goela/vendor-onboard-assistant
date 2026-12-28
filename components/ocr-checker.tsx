"use client";
import { useState } from "react";

type Result = {
  ms: number;
  minWord: number;
  minNumber: number;
  pdfOwnText: "read" | "not_sure" | "none" | null;
  lines: { text: string; conf: number }[];
  reading: { docType: string; about: string; fields: Record<string, unknown> } | null;
  reason: string | null;
  known?: undefined;
};
type Known = { known: { label: string; source: string; reading: { docType: string; about: string; readable: boolean; fields: Record<string, unknown> } } };

const PDF_SAYS = {
  read: "This PDF's own text is already enough, so in the app it is read from its text and OCR is not needed. OCR below is what a second reading would see.",
  not_sure: "This PDF's own text is not enough, so in the app OCR reads it next, as below.",
  none: "This PDF has no text of its own (a scan), so in the app OCR reads it, as below.",
};

/**
 * Test lab only: try OCR on any photo or PDF and see exactly what it saw. Plain code, no AI, nothing saved.
 * It uses the same rules as a real reading, so "sure" here means the app would read it without Gemini.
 */
export function OcrChecker() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<Result | Known | null>(null);

  const check = async () => {
    if (!file) return setErr("Choose a photo or PDF first.");
    setErr("");
    setOut(null);
    setBusy(true);
    try {
      const f = new FormData();
      f.set("file", file);
      const res = await fetch("/api/lab/ocr", { method: "POST", body: f });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setErr(body.error ?? "Something went wrong. Please try again.");
      else setOut(body as Result | Known);
    } catch {
      setErr("Could not reach the app. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const fields = out && !out.known && out.reading ? Object.entries(out.reading.fields).filter(([, v]) => v !== null && v !== undefined) : [];
  return (
    <div className="sheet pad ocrcheck">
      <h2>OCR checker</h2>
      <p className="small" style={{ margin: "4px 0 12px" }}>
        Try OCR on any photo or PDF and see what it saw, line by line. Plain code, no AI, and the file is not saved. It uses the same rules as the app, so
        &quot;sure&quot; here means the app reads the paper without Gemini.
      </p>
      <div className="inline">
        <label className="btn">
          {file ? "Choose another file" : "Choose a photo or PDF"}
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="sr"
            aria-label="Photo or PDF to check with OCR"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setOut(null);
              setErr("");
            }}
          />
        </label>
        <span className="small">{file ? file.name : "PDF, JPG or PNG, up to 4 MB"}</span>
        <button className="btn main" onClick={check} disabled={busy || !file}>
          {busy ? "Reading…" : "Check with OCR"}
        </button>
      </div>
      <p className="err" aria-live="polite">
        {err}
      </p>
      <div aria-live="polite">
        {busy && <p className="small">OCR is reading the file. This takes a few seconds.</p>}
        {out?.known && <KnownResult k={out.known} />}
        {out && !out.known && (
          <div className="ocrout">
            <h3>{out.reading ? "OCR is sure: the app reads this without AI" : "OCR is not sure: in the app, Gemini reads this"}</h3>
            <p className="small">
              {out.reading ? `${out.reading.about}.` : out.reason} Took {(out.ms / 1000).toFixed(1)} s.
            </p>
            {out.pdfOwnText && <p className="small">{PDF_SAYS[out.pdfOwnText]}</p>}
            {fields.length > 0 && (
              <dl className="facts">
                {fields.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className="mono">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <details>
              <summary>
                Every line OCR saw ({out.lines.length}). Lines under {out.minWord} are marked. A line only matters if it holds a value we take: a number needs {out.minNumber}, a name or word {out.minWord}
              </summary>
              {out.lines.length ? (
                <ol className="ocrlines">
                  {out.lines.map((l, i) => (
                    <li key={i} className={l.conf < out.minWord ? "low" : undefined}>
                      <span className="mono">{l.text}</span>
                      <span className="small">
                        {l.conf}
                        {l.conf < out.minWord ? ", low" : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="small">OCR found no words at all. A blurry or very dark photo looks like this.</p>
              )}
            </details>
          </div>
        )}
      </div>
    </div>
  );
}

/** A file in our database: OCR is skipped, as in the app, and its stored fields are shown. */
function KnownResult({ k }: { k: Known["known"] }) {
  const fields = Object.entries(k.reading.fields).filter(([, v]) => v !== null && v !== undefined);
  return (
    <div className="ocrout">
      <h3>In our database: OCR is skipped</h3>
      <p className="small">
        This exact file is {k.source === "lab" ? "in our test dataset" : "one of our sample papers"} (&ldquo;{k.label}&rdquo;). It is matched by its contents, never its name, so in the app
        it is not read by OCR or AI: its stored fields go straight to the fourteen checks, labelled &ldquo;Saved reading&rdquo;. {k.reading.about}.
        {k.reading.readable ? "" : " It is stored as too unclear to read."}
      </p>
      {fields.length > 0 ? (
        <dl className="facts">
          {fields.map(([f, v]) => (
            <div key={f}>
              <dt>{f}</dt>
              <dd className="mono">{String(v)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="small">No fields are stored for it.</p>
      )}
    </div>
  );
}
