"use client";
import { useCallback, useEffect, useState } from "react";
import type { DocType, Fields, Reading } from "@/lib/checks/types";
import type { Reference } from "@/lib/data/reference";
import type { KnownRow } from "@/lib/known-papers";
import { post } from "./post";

/**
 * Test lab only. Shows the built-in data the checks use, as the database holds it, and the known papers.
 * A tester can add a file as a known paper: plain code fills in what it can read (a PDF's own text, then OCR; never Gemini),
 * a person checks and corrects every field, and saves it. From then on that exact file is read from the database,
 * labelled "Saved reading". The checks still run on it, so nothing here can pass a check.
 */
type Data = { known: { lab: KnownRow[]; samples: number }; ref: Reference; wants: Record<DocType, (keyof Fields)[]> };

const DOC: Record<DocType, string> = {
  pan_card: "PAN card",
  gst_certificate: "GST certificate",
  w9: "W-9",
  cancelled_cheque: "Cancelled cheque",
  bank_letter: "Bank letter",
  voided_check: "Voided check",
  other: "Not one of our papers",
};
const LABEL: Record<keyof Fields, string> = {
  name: "Name",
  pan: "PAN",
  legalName: "Legal name",
  tradeName: "Trade name",
  gstin: "GSTIN",
  state: "State",
  businessType: "Business type",
  businessName: "Business name",
  ein: "EIN",
  taxType: "Tax type",
  signed: "Signed",
  date: "Date",
  accountName: "Account name",
  accountNumber: "Account number",
  bank: "Bank",
  ifsc: "IFSC",
  routing: "Routing number",
};
const BY = { "pdf-text": "the PDF's own text", ocr: "OCR" } as const;

type Draft = { file: File; docType: DocType; about: string; readable: boolean; fields: Fields; label: string; note: string };

export function KnownPapers() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [said, setSaid] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/lab/known", { cache: "no-store" }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !body?.ref) return setLoadErr(body?.error ?? "We could not load the built-in data. Reload the page to try again.");
    setLoadErr("");
    setData(body);
  }, []);
  useEffect(() => {
    // Loaded once when the lab opens; the setState calls happen after the request, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const pick = async (file: File | undefined) => {
    setErr("");
    setSaid("");
    setDraft(null);
    if (!file) return;
    setBusy("read");
    const fd = new FormData();
    fd.append("action", "read");
    fd.append("file", file);
    const out = await post("/api/lab/known", fd);
    setBusy("");
    if (!out.ok) return setErr(out.error);
    const b = out.body as { prefill: Reading | null; by: keyof typeof BY | null; already?: { label: string; source: string } };
    const r = b.prefill;
    setDraft({
      file,
      docType: r?.docType ?? "pan_card",
      about: r?.about ?? "",
      readable: r?.readable ?? true,
      fields: { ...(r?.fields ?? {}) },
      label: b.already?.label ?? file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120),
      note: b.already
        ? b.already.source === "sample"
          ? "This exact file is already one of our sample papers, so its fields are already known. It cannot be changed here."
          : "This exact file is already a known paper. Saving replaces its fields."
        : r && b.by
          ? `Filled in from ${BY[b.by]}. Check every field against the paper before you save.`
          : "Plain code could not read this file, so nothing is filled in. Type each field from the paper.",
    });
  };

  const save = async () => {
    if (!draft) return;
    setErr("");
    const wanted = data!.wants[draft.docType];
    const fields = Object.fromEntries(wanted.map((k) => [k, k === "signed" ? (draft.fields.signed ?? null) : draft.fields[k] || null]));
    const reading = { docType: draft.docType, about: draft.about || DOC[draft.docType], readable: draft.readable, fields };
    setBusy("save");
    const fd = new FormData();
    fd.append("action", "save");
    fd.append("file", draft.file);
    fd.append("label", draft.label);
    fd.append("reading", JSON.stringify(reading));
    const out = await post("/api/lab/known", fd);
    setBusy("");
    if (!out.ok) return setErr(out.error);
    setSaid(`Saved "${draft.label}". When this exact file is sent, its fields are filled in from here and the screen says "Saved reading". The checks still run.`);
    setDraft(null);
    load();
  };

  const remove = async (row: KnownRow) => {
    if (!confirm(`Remove "${row.label}" from the known papers?`)) return;
    setBusy(row.sha256);
    const out = await post("/api/lab/known", { action: "delete", sha256: row.sha256 });
    setBusy("");
    if (!out.ok) return setErr(out.error);
    load();
  };

  const setField = (k: keyof Fields, v: string) =>
    setDraft((d) => d && { ...d, fields: { ...d.fields, [k]: k === "signed" ? (v === "yes" ? true : v === "no" ? false : null) : v } });

  return (
    <div className="sheet pad known">
      <h2>Built-in data and known papers</h2>
      <p className="small" style={{ margin: "4px 0 14px" }}>
        What the checks look things up in, as the database holds it. Every run loads this; if the database does not answer, the copy in the code is used.
      </p>
      {loadErr && (
        <p className="problem" role="alert">
          {loadErr}
        </p>
      )}
      {!data && !loadErr && <p className="small">Loading the built-in data…</p>}
      {data && (
        <>
          <p className={data.ref.source === "database" ? "note" : "problem"} role="status">
            {data.ref.source === "database"
              ? "In use: the database copy."
              : "In use: the code copy, because the database did not answer. Runs say so too."}{" "}
            {data.ref.banks.length} banks, {Object.keys(data.ref.ifsc).length} IFSC codes, {Object.keys(data.ref.routing).length} routing numbers,{" "}
            {Object.keys(data.ref.states).length} GST state codes. {data.known.samples} sample papers and {data.known.lab.length} added by testers are known.
          </p>

          <details style={{ marginTop: 14 }}>
            <summary>Banks and bank codes</summary>
            <div className="wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Kind</th>
                    <th>Bank</th>
                    <th>Branch</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(data.ref.ifsc).map(([code, x]) => (
                    <tr key={code}>
                      <td className="mono">{code}</td>
                      <td>IFSC</td>
                      <td>{x.bank}</td>
                      <td>{x.branch || "—"}</td>
                    </tr>
                  ))}
                  {Object.entries(data.ref.routing).map(([code, bank]) => (
                    <tr key={code}>
                      <td className="mono">{code}</td>
                      <td>Routing</td>
                      <td>{bank}</td>
                      <td>—</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small" style={{ marginTop: 8 }}>
              Banks and their country: {data.ref.banks.map((b) => `${b.name} (${b.country})`).join(", ")}.
            </p>
          </details>

          <details style={{ marginTop: 12 }}>
            <summary>GST state codes</summary>
            <ul className="downloads">
              {Object.entries(data.ref.states).map(([code, state]) => (
                <li key={code} className="small">
                  <span className="mono">{code}</span> {state}
                </li>
              ))}
            </ul>
          </details>

          <h3 style={{ marginTop: 20 }}>Add a file as a known paper</h3>
          <p className="small" style={{ margin: "4px 0 10px" }}>
            Made-up papers only. Plain code fills in what it can; you check every field. Only this exact file is matched, by its contents, never its name.
          </p>
          <label className="field" style={{ maxWidth: 420 }}>
            <span>Photo or PDF to add</span>
            <input type="file" accept="application/pdf,image/jpeg,image/png" disabled={Boolean(busy)} onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {busy === "read" && <p className="small">Reading it with plain code…</p>}

          {draft && (
            <form
              className="stack knownform"
              style={{ gap: 14, marginTop: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <p className="note">{draft.note}</p>
              <div className="two" style={{ marginTop: 0 }}>
                <label className="field">
                  <span>Name it, so you can find it later</span>
                  <input value={draft.label} maxLength={120} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
                </label>
                <label className="field">
                  <span>What kind of paper is it?</span>
                  <select value={draft.docType} onChange={(e) => setDraft({ ...draft, docType: e.target.value as DocType })}>
                    {(Object.keys(DOC) as DocType[]).map((k) => (
                      <option key={k} value={k}>
                        {DOC[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>A few words on what it is</span>
                  <input value={draft.about} maxLength={120} onChange={(e) => setDraft({ ...draft, about: e.target.value })} />
                </label>
                <label className="field">
                  <span>Can it be read clearly?</span>
                  <select value={draft.readable ? "yes" : "no"} onChange={(e) => setDraft({ ...draft, readable: e.target.value === "yes" })}>
                    <option value="yes">Yes</option>
                    <option value="no">No, it is too unclear</option>
                  </select>
                </label>
                {data.wants[draft.docType].map((k) =>
                  k === "signed" ? (
                    <label className="field" key={k}>
                      <span>{LABEL[k]}</span>
                      <select value={draft.fields.signed === true ? "yes" : draft.fields.signed === false ? "no" : ""} onChange={(e) => setField(k, e.target.value)}>
                        <option value="">Not shown</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </label>
                  ) : (
                    <label className="field" key={k}>
                      <span>{LABEL[k]}</span>
                      <input value={(draft.fields[k] as string | null | undefined) ?? ""} maxLength={200} placeholder="Leave empty if it is not on the paper" onChange={(e) => setField(k, e.target.value)} />
                    </label>
                  ),
                )}
              </div>
              <span className="acts">
                <button className="btn sm main" type="submit" disabled={Boolean(busy)}>
                  {busy === "save" ? "Saving…" : "Save as a known paper"}
                </button>
                <button className="btn sm" type="button" onClick={() => setDraft(null)}>
                  Cancel
                </button>
              </span>
            </form>
          )}
          <p className="err" aria-live="polite">
            {err}
          </p>
          {said && (
            <p className="note" role="status">
              {said}
            </p>
          )}

          <h3 style={{ marginTop: 20 }}>Added by testers</h3>
          {data.known.lab.length ? (
            <div className="wrap" style={{ marginTop: 8 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Kind</th>
                    <th>Fields</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.known.lab.map((r) => (
                    <tr key={r.sha256}>
                      <td>{r.label}</td>
                      <td>{DOC[r.docType]}</td>
                      <td className="small">
                        {(data.wants[r.docType] ?? [])
                          .filter((k) => r.reading.fields[k] !== null && r.reading.fields[k] !== undefined)
                          .map((k) => `${LABEL[k]}: ${k === "signed" ? (r.reading.fields[k] ? "Yes" : "No") : r.reading.fields[k]}`)
                          .join(" · ") || "None"}
                      </td>
                      <td>
                        <button className="btn sm no" disabled={Boolean(busy)} onClick={() => remove(r)}>
                          {busy === r.sha256 ? "Removing…" : "Remove"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="small" style={{ marginTop: 6 }}>
              None yet. Our sample papers are always known.
            </p>
          )}
        </>
      )}
    </div>
  );
}
