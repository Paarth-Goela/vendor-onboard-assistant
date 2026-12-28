"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Country, Kind } from "@/lib/checks/types";
import { needed } from "@/lib/checks/papers";
import {
  checkPhoto,
  PHOTO_SAYS,
  PHOTO_TIPS,
  type Sharpness,
} from "@/lib/papers/sharpness";
import { LEFT_STEP, nextStep, paperNote, type Note, type SlotState } from "@/lib/form-guide";
import { ChatPane } from "./chat-pane";
import { CheckedInput } from "./checked-input";
import { accountProblem, accountsDiffer, emailProblem, nameProblem } from "@/lib/form-fields";
import { Icon } from "./icons";
import { post } from "./post";

const TYPES: Record<Country, string[]> = {
  India: [
    "Private limited",
    "Public limited",
    "LLP",
    "Partnership",
    "Sole proprietor",
  ],
  USA: ["LLC", "Corporation", "Partnership", "Sole proprietor"],
};
const PAPERNOTE =
  "Use made-up documents only. Google can use them to improve its products, people may read them, and anyone with our link can see what you send.";
const KIND_LABEL: Record<Kind, string> = {
  pan: "PAN card",
  gst: "GST certificate",
  w9: "W-9",
  bank: "bank paper",
};
const PROBLEM: Record<string, string> = {
  locked:
    "This file is locked with a password. Please send a copy that opens without one.",
  damaged: "This file is damaged and will not open. Please send another copy.",
  too_big: "This file is over 4 MB. Please send a smaller copy.",
  too_many_pages:
    "This file has more than 5 pages. Please send only the page we need.",
  wrong_file_type: "Please send a PDF, JPG or PNG.",
  not_read:
    "We could not read it yet because we are busy. You can still send the form, and we will read it after.",
};

interface Got {
  id: string;
  problem: string | null;
  kind: Kind | null;
  about: string | null;
  readable: boolean;
  fields: [string, string][];
  saved: boolean;
  file: string;
}

/** Our own form. It reads each paper as it is added and shows what it read. It never fills in a key answer. */
export function OurForm({
  code,
  name,
  knownEmail = null,
}: {
  code: string | null;
  name: string | null;
  knownEmail?: string | null; // the email our team typed, partly hidden. The vendor cannot replace it here.
}) {
  const draft = useMemo(() => crypto.randomUUID(), []);
  const [a, setA] = useState({
    country: "",
    office: "",
    companyType: "",
    group: "",
    parentName: "",
    account1: "",
    account2: "",
  });
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(name ?? "");
  const [got, setGot] = useState<Partial<Record<Kind, Got>>>({});
  const [busy, setBusy] = useState<Partial<Record<Kind, boolean>>>({});
  // A photo the sharpness check did not like, waiting for the vendor to retake it or use it anyway.
  const [doubt, setDoubt] = useState<
    Partial<Record<Kind, { file: File; s: Sharpness }>>
  >({});
  const [left, setLeft] = useState<{ n: number; text: string; missing?: boolean }[] | null>(null);
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [tried, setTried] = useState(false); // after pressing send, every box shows its problem
  // The guide's notes about the papers. Fixed wording from lib/form-guide.ts, no AI.
  const [notes, setNotes] = useState<(Note & { at: number })[]>([]);
  const say = (n: Note) => setNotes((x) => [...x, { ...n, at: Date.now() }]);
  const set = (k: keyof typeof a, v: string) =>
    setA((x) => ({
      ...x,
      [k]: v,
      ...(k === "country" ? { companyType: "" } : {}),
    }));

  const country = (a.country || null) as Country | null;
  const office = (a.office || null) as Country | null;
  // Instant plain-code checks on single answers. They catch typing mistakes; the fourteen checks still run.
  const bankCountry = office ?? country;
  const second = (v: string) => accountProblem(v, bankCountry) ?? accountsDiffer(a.account1, v);
  const fieldProblems = [
    code ? null : nameProblem(company),
    a.group === "Yes" ? nameProblem(a.parentName) : null,
    accountProblem(a.account1, bankCountry),
    second(a.account2),
    knownEmail ? null : emailProblem(email),
  ].filter(Boolean);
  const kinds = needed(country, office ?? country);
  const reading = Object.values(busy).some(Boolean);
  const ids = kinds
    .map((k) => got[k]?.id)
    .filter((x): x is string => Boolean(x));

  // Ask the server what is left, using the same fourteen checks. Only things the vendor can fix come back.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const out = await post("/api/papers/draft", {
        draft,
        answers: a,
        ids,
        name: company || null,
      });
      if (out.ok) setLeft(out.body.left as { n: number; text: string; missing?: boolean }[]);
    }, 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(a), ids.join(","), company]);

  // At the end of the form, with things left, Gemini writes one friendly note from that list. Once per list.
  const slotName = (k: Kind) =>
    k === "bank"
      ? office === "USA" || (!office && country === "USA")
        ? "Voided check or bank letter"
        : "Cancelled cheque or bank letter"
      : k === "w9"
        ? "Signed W-9"
        : KIND_LABEL[k];

  const slotState = (k: Kind): SlotState => {
    const g = got[k];
    if (busy[k]) return "reading";
    if (doubt[k]) return "doubt";
    if (!g) return "empty";
    if (g.problem === "not_read") return "read"; // we read it after sending, so the vendor can go on
    if (g.problem) return "problem";
    if (g.kind !== k) return "wrong";
    return g.readable ? "read" : "unreadable";
  };

  const next = nextStep({
    needName: !code,
    name: company,
    ...a,
    slots: kinds.map((k) => ({ kind: k, label: slotName(k), state: slotState(k) })),
    leftCount: reading ? null : (left?.length ?? null),
  });

  const noted = useRef("");
  useEffect(() => {
    if (next !== LEFT_STEP || !left?.length) return;
    const key = left.map((x) => x.text).join("|");
    if (noted.current === key) return;
    noted.current = key;
    (async () => {
      const out = await post("/api/form/guide", { draft, answers: a, ids, name: company || null });
      if (out.ok && out.body.note) say({ text: String(out.body.note), by: "ai" });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, left]);

  // A photo is checked for sharpness here in the browser first. This saves a Gemini request on a photo we would only ask for again.
  const add = async (k: Kind, file: File | undefined) => {
    if (!file) return;
    setErr("");
    setDoubt((d) => ({ ...d, [k]: undefined }));
    if (file.size > 4 * 1024 * 1024) {
      setGot((g) => ({
        ...g,
        [k]: {
          id: "",
          problem: "too_big",
          kind: null,
          about: null,
          readable: false,
          fields: [],
          saved: false,
          file: file.name,
        },
      }));
      say(paperNote(slotName(k), { type: "problem", text: PROBLEM.too_big }));
      return;
    }
    setBusy((b) => ({ ...b, [k]: true }));
    const s = await checkPhoto(file);
    if (s?.problems.length) {
      setBusy((b) => ({ ...b, [k]: false }));
      setDoubt((d) => ({ ...d, [k]: { file, s } }));
      say(paperNote(slotName(k), { type: "photo", problems: s.problems }));
      return;
    }
    await upload(k, file, s);
  };

  const upload = async (k: Kind, file: File, s: Sharpness | null) => {
    setDoubt((d) => ({ ...d, [k]: undefined }));
    setBusy((b) => ({ ...b, [k]: true }));
    const f = new FormData();
    f.set("draft", draft);
    f.set("slot", k);
    f.set("file", file);
    if (s) f.set("sharpness", JSON.stringify(s));
    const out = await post("/api/papers/draft", f);
    setBusy((b) => ({ ...b, [k]: false }));
    if (!out.ok) return setErr(out.error);
    const p = out.body.paper as Got;
    setGot((g) => ({ ...g, [k]: { ...p, file: file.name } }));
    // Only the kind of paper is named, never what the AI wrote about it, so no number can reach the guide.
    say(
      paperNote(
        slotName(k),
        p.problem
          ? { type: "problem", text: PROBLEM[p.problem] ?? "We could not open this file." }
          : p.kind !== k
            ? { type: "wrong", looksLike: p.kind ? `a ${KIND_LABEL[p.kind]}` : null }
            : !p.readable
              ? { type: "unreadable" }
              : { type: "read" },
      ),
    );
  };

  // What is left, split in two by the server (isMissing in lib/draft.ts): papers or answers still missing, and things that
  // do not match. The words are the checks' own, the same ones the vendor would get in a message: no account number or tax ID.
  // A box with a note under it must be fixed first, so "Send anyway" shows only when every box is fine.
  const missing = (left ?? []).filter((x) => x.missing);
  const clash = (left ?? []).filter((x) => !x.missing);
  const force = !reading && clash.length > 0 && !fieldProblems.length;

  const send = async (forced = false) => {
    if (reading) return;
    setErr("");
    setTried(true);
    if (!code && !company.trim())
      return setErr("Type your company's legal name first.");
    if (fieldProblems.length)
      return setErr("Fix the box with a note under it first.");
    setSending(true);
    const out = await post("/api/form", {
      code,
      name: company,
      answers: a,
      ids,
      draft,
      email,
      forced,
    });
    setSending(false);
    if (!out.ok) return setErr(out.error);
    setSent(String(out.body.code));
  };

  if (sent)
    return (
      <div className="sheet pad">
        <h1>Thank you, we have your form</h1>
        <p style={{ margin: "8px 0 16px", color: "var(--ink2)" }}>
          We are checking it now. If anything is missing, our assistant will ask
          you in your messages. Keep this link: case {sent}.
        </p>
        <a className="btn main" href={`/inbox/${sent}`}>
          Open my messages
        </a>
      </div>
    );

  const sel = (k: keyof typeof a, label: string, options: string[]) => (
    <label className="field">
      <span>{label}</span>
      <select value={a[k]} onChange={(e) => set(k, e.target.value)}>
        <option value="">Choose one</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="withchat">
      <div className="stack">
        <div className="sheet pad">
          <p className="eyebrow">Vendor submission</p>
          <h1>Set up {company.trim() || "your company"} as a vendor</h1>
          <p style={{ marginTop: 6, color: "var(--ink2)" }}>
            Answer a few questions and add your papers. We read the papers and
            show you what we found.
          </p>
          <p className="small" style={{ marginTop: 8 }}>
            {PAPERNOTE}
          </p>
        </div>
        <div className="sheet pad">
          <h2>Your answers</h2>
          {!code && (
            <div className="two">
              <CheckedInput
                label="Your company's legal name"
                value={company}
                onChange={setCompany}
                check={nameProblem}
                show={tried}
                autoComplete="organization"
              />
            </div>
          )}
          <div className="two">
            {sel("country", "Which country is your company in?", [
              "India",
              "USA",
            ])}
            {sel("office", "Which office will we pay?", ["India", "USA"])}
          </div>
          <div className="two">
            {sel(
              "companyType",
              "What type of company are you?",
              country ? TYPES[country] : [],
            )}
            {sel("group", "Part of a group of companies?", ["No", "Yes"])}
          </div>
          {a.group === "Yes" && (
            <div className="two">
              <CheckedInput label="Parent company name" value={a.parentName} onChange={(v) => set("parentName", v)} check={nameProblem} show={tried} />
            </div>
          )}
          <div className="two">
            <CheckedInput
              label="Bank account number"
              value={a.account1}
              onChange={(v) => set("account1", v)}
              check={(v) => accountProblem(v, bankCountry)}
              show={tried}
              inputMode="numeric"
              maxLength={24}
            />
            <CheckedInput
              label="Bank account number again"
              value={a.account2}
              onChange={(v) => set("account2", v)}
              check={second}
              show={tried}
              inputMode="numeric"
              maxLength={24}
            />
          </div>
          <div className="two">
            {knownEmail ? (
              <div className="field">
                <span>Email for alerts</span>
                <p className="small">
                  We send alerts to {knownEmail}, the address our team has. To change it, ask in the chat.
                </p>
              </div>
            ) : (
              <CheckedInput
                label="Email for alerts (optional)"
                value={email}
                onChange={setEmail}
                check={emailProblem}
                show={tried}
                type="email"
                autoComplete="email"
                maxLength={254}
                hint="When our assistant writes to you, we send a short email with a link. It never contains your details."
              />
            )}
          </div>
        </div>
        <div className="sheet pad">
          <h2>Your papers</h2>
          <p className="small" style={{ margin: "4px 0 14px" }}>
            PDF, JPG or PNG, up to 4 MB each.{" "}
            {country
              ? ""
              : "Choose your country above to see which papers we need."}
          </p>
          {kinds.map((k) => {
            const g = got[k];
            const d = doubt[k];
            const wrong = g && g.kind !== k && !g.problem;
            return (
              <div className="slot" key={k}>
                <div className="fr">
                  <div>
                    <p className="nm">{slotName(k)}</p>
                    <p className="small">
                      {d ? d.file.name : g ? g.file : "Not added yet"}
                    </p>
                  </div>
                  <span className="acts">
                    {busy[k] ? (
                      <span className="tag b">
                        <span className="spin" />
                        Reading
                      </span>
                    ) : (
                      <label className="btn sm">
                        {d ? "Choose another photo" : g ? "Replace" : "Add"}
                        <input
                          className="sr"
                          type="file"
                          accept="application/pdf,image/jpeg,image/png"
                          aria-label={`${d ? "Choose another photo" : g ? "Replace" : "Add"}: ${slotName(k)}`}
                          onChange={(e) => {
                            add(k, e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </span>
                </div>
                {!busy[k] && d && (
                  <div className="warn" role="status">
                    <Icon name="alert" />
                    <div>
                      <p>
                        {d.s.problems.map((p) => PHOTO_SAYS[p]).join(" ")} We
                        may not be able to read it. To retake it:
                      </p>
                      <ul className="tips">
                        {PHOTO_TIPS.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="link"
                        onClick={() => upload(k, d.file, d.s)}
                      >
                        Use this photo anyway
                      </button>
                    </div>
                  </div>
                )}
                {!busy[k] && !d && g?.problem && (
                  <div className="warn">
                    <Icon name="alert" />
                    <div>
                      {PROBLEM[g.problem] ?? "We could not open this file."}
                    </div>
                  </div>
                )}
                {!busy[k] && !d && wrong && (
                  <div className="warn">
                    <Icon name="alert" />
                    <div>
                      This looks like{" "}
                      {g.kind
                        ? `a ${KIND_LABEL[g.kind]}`
                        : g.about
                          ? g.about.toLowerCase()
                          : "a different paper"}
                      , not your {slotName(k).toLowerCase()}. Please add the
                      right one.
                    </div>
                  </div>
                )}
                {!busy[k] && !d && g && !g.problem && !wrong && g.readable && (
                  <div className="got">
                    <p className="tick">
                      <Icon name="check" /> Read from your paper
                      {g.saved ? " (saved reading)" : ""}
                    </p>
                    <dl>
                      {g.fields.map(([label, v]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                {!busy[k] && !d && g && !g.problem && !wrong && !g.readable && (
                  <div className="warn">
                    <Icon name="alert" />
                    <div>
                      We could not read this clearly. Please add a sharper copy.
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="sheet pad">
          <h2>
            {reading
              ? "Reading your papers"
              : left?.length
                ? `${left.length} ${left.length === 1 ? "thing" : "things"} left`
                : "Everything is here"}
          </h2>
          {!reading && missing.length > 0 && (
            <ul className="left">
              {missing.map((x, i) => (
                <li key={i}>{x.text}</li>
              ))}
            </ul>
          )}
          {!reading && clash.length > 0 && (
            <div className="clash" role="alert">
              <h3>
                <Icon name="alert" />
                {clash.length === 1 ? "Something does not match" : `${clash.length} things do not match`}
              </h3>
              <ul>
                {clash.map((x, i) => (
                  <li key={i}>{x.text}</li>
                ))}
              </ul>
              <p>Fix them above and this note clears by itself. If you are sure your papers are right, you can send anyway, and we will ask you about these in your messages.</p>
            </div>
          )}
          <div
            className="fr"
            style={{ marginTop: 14, justifyContent: "flex-start" }}
          >
            <button
              className={`btn main${force ? " force" : ""}`}
              onClick={() => send(force)}
              aria-disabled={reading || sending}
              disabled={sending}
            >
              {sending ? "Sending…" : force ? "Send anyway" : "Send my form"}
            </button>
            <span className="small">
              {reading
                ? "One moment"
                : clash.length
                  ? "Or fix the papers above first."
                  : left?.length
                    ? "You can send it now. We'll ask you for the rest."
                    : "Ready to send."}
            </span>
          </div>
          <p className="err" aria-live="polite">
            {err}
          </p>
        </div>
      </div>
      <ChatPane code={code} draft={draft} guide={{ next, notes }} />
    </div>
  );
}
