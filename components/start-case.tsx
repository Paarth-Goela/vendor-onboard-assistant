"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { post } from "./post";
import { CopyLink } from "./copy-link";
import { CheckedInput } from "./checked-input";
import { emailProblem, nameProblem, phoneProblem } from "@/lib/form-fields";

/**
 * "Start a case": the vendor's name, someone we already know there and their phone, and the vendor's email.
 * Then one link to our AI form, the only way in. With an email, the link is also emailed to the vendor.
 */
export function StartCase() {
  const dlg = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ id: string; code: string; emailed: boolean } | null>(null);
  const [v, setV] = useState({ name: "", contact: "", phone: "", email: "" });
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));

  const open = () => {
    setMade(null);
    setErr("");
    setTried(false);
    setV({ name: "", contact: "", phone: "", email: "" });
    dlg.current?.showModal();
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    const name = v.name.trim();
    const contact = v.contact.trim();
    if (!name) return setErr("Add the vendor name.");
    if (!contact) return setErr("Add someone we can call.");
    if (nameProblem(name) || phoneProblem(v.phone) || emailProblem(v.email)) return setErr("Fix the box with a note under it first.");
    setErr("");
    setBusy(true);
    const out = await post("/api/cases", { name, contact, phone: v.phone, email: v.email });
    setBusy(false);
    if (!out.ok) return setErr(out.error);
    setMade({ id: String(out.body.id), code: String(out.body.code), emailed: Boolean(out.body.emailed) });
    router.refresh();
  };

  return (
    <>
      <button className="btn main" onClick={open}>
        Start a case
      </button>
      <dialog ref={dlg} aria-labelledby="sc-t">
        {!made ? (
          <form onSubmit={submit} noValidate>
            <h2 id="sc-t">Start a case</h2>
            <CheckedInput label="Which vendor?" value={v.name} onChange={set("name")} check={nameProblem} show={tried} />
            <label className="field">
              <span>Who do we already know there?</span>
              <input value={v.contact} onChange={(e) => set("contact")(e.target.value)} autoComplete="off" maxLength={80} />
            </label>
            <CheckedInput
              label="Their phone (optional)"
              value={v.phone}
              onChange={set("phone")}
              check={phoneProblem}
              show={tried}
              type="tel"
              inputMode="tel"
              maxLength={30}
              placeholder="+91 98765 43210"
              hint="This is the trusted contact. If the bank account ever changes, we call them on this number, never one from the form."
            />
            <CheckedInput
              label="Vendor's email (optional)"
              value={v.email}
              onChange={set("email")}
              check={emailProblem}
              show={tried}
              type="email"
              maxLength={254}
              hint="We email them the link to our form, and a short alert with a link each time we write. Never the message itself."
            />
            <p className="err" aria-live="polite">
              {err}
            </p>
            <div className="acts">
              <button className="btn main" type="submit" disabled={busy}>
                {busy ? "Starting…" : "Get the form link"}
              </button>
              <button className="btn" type="button" onClick={() => dlg.current?.close()}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="stp">
            <h2 id="sc-t">{made.emailed ? "We are emailing the form link to the vendor" : "Send this link to the vendor"}</h2>
            <p className="small">
              {made.emailed
                ? "The email holds only this link. Whether it was sent is saved in the case history. You can also send the link yourself."
                : "Our AI form reads the papers as they are added and shows what is left. No sign-in."}{" "}
              The case code {made.code} is already in the link.
            </p>
            <div className="way">
              <CopyLink url={`${location.origin}/form?case=${made.code}`} />
            </div>
            <div className="acts">
              <button className="btn main" onClick={() => {
                  dlg.current?.close(); // or it stays open over the vendor page and blocks every click
                  router.push(`/vendor/${made.id}`);
                }}>
                Open the case
              </button>
              <button className="btn" onClick={() => dlg.current?.close()}>
                Done
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
