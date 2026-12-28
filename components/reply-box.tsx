"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { checkPhoto, PHOTO_SAYS, PHOTO_TIPS } from "@/lib/papers/sharpness";
import { Icon } from "./icons";
import { post } from "./post";

const TYPES = { India: ["Private limited", "Public limited", "LLP", "Partnership", "Sole proprietor"], USA: ["LLC", "Corporation", "Partnership", "Sole proprietor"] };
const PAPERNOTE = "Use made-up documents only. Google can use them to improve its products, people may read them, and anyone with our link can see what you send.";

/** The vendor's reply: words, quick answers for what we asked, and papers. */
export function ReplyBox({
  code,
  quick,
  country,
  decided,
  asking,
}: {
  code: string;
  quick: { companyType: boolean; office: boolean; account: boolean; nameReason: boolean };
  country: "India" | "USA" | null;
  decided: boolean;
  asking: boolean;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  // The browser's sharpness check on each photo added. Only a tip: the vendor can still send it.
  const [photoWarn, setPhotoWarn] = useState<Record<string, string>>({});
  const look = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.name;
    const s = await checkPhoto(e.target.files?.[0] ?? new Blob());
    setPhotoWarn((w) => ({ ...w, [name]: s?.problems.length ? s.problems.map((p) => PHOTO_SAYS[p]).join(" ") : "" }));
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr("");
    setDone("");
    const data = new FormData(e.currentTarget);
    data.set("code", code);
    for (const [, v] of [...data.entries()]) if (typeof v !== "string" && v.size > 4 * 1024 * 1024) return setErr(`${v.name} is over 4 MB. Please send a smaller copy.`);
    setBusy(true);
    const out = await post("/api/replies", data);
    setBusy(false);
    if (!out.ok) return setErr(out.error);
    form.current?.reset();
    setPhotoWarn({});
    setDone("Sent. We are checking it now.");
    router.refresh();
  };
  return (
    <form className="reply" ref={form} onSubmit={submit} style={{ justifyItems: "stretch" }}>
      {!asking && !decided && <p className="small">Nothing is needed from you right now. You can still write to us.</p>}
      <label className="field">
        <span>Your reply</span>
        <textarea name="message" maxLength={2000} />
      </label>
      {!decided && (
        <>
          {quick.companyType && (
            <label className="field">
              <span>Which type of company are you?</span>
              <select name="companyType" defaultValue="">
                <option value="">Choose one</option>
                {(TYPES[country ?? "India"] ?? []).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          {quick.office && (
            <label className="field">
              <span>Which office will we pay?</span>
              <select name="office" defaultValue="">
                <option value="">Choose one</option>
                <option>India</option>
                <option>USA</option>
              </select>
            </label>
          )}
          {quick.account && (
            <>
              <label className="field">
                <span>Your bank account number</span>
                <input name="account1" inputMode="numeric" autoComplete="off" />
              </label>
              <label className="field">
                <span>Your bank account number again</span>
                <input name="account2" inputMode="numeric" autoComplete="off" />
              </label>
            </>
          )}
          {quick.nameReason && (
            <label className="field">
              <span>Is the name different on purpose, for example after a rename? Tell us why, and add proof</span>
              <input name="nameReason" maxLength={500} autoComplete="off" />
            </label>
          )}
          <label className="field">
            <span>Add papers (PDF, JPG or PNG, up to 4 MB each)</span>
            {["paper1", "paper2", "paper3"].map((n) => (
              <input key={n} type="file" name={n} accept="application/pdf,image/jpeg,image/png" onChange={look} />
            ))}
          </label>
          {Object.values(photoWarn).some(Boolean) && (
            <div className="warn" role="status">
              <Icon name="alert" />
              <div>
                <p>{[...new Set(Object.values(photoWarn).filter(Boolean))].join(" ")} We may not be able to read it. You can choose another photo, or send it anyway. To retake it:</p>
                <ul className="tips">
                  {PHOTO_TIPS.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <p className="small">{PAPERNOTE}</p>
        </>
      )}
      <div className="acts">
        <button className="btn main" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send reply"}
        </button>
      </div>
      <p className="err" aria-live="polite">
        {err}
      </p>
      {done && (
        <p className="small" aria-live="polite">
          {done}
        </p>
      )}
    </form>
  );
}
