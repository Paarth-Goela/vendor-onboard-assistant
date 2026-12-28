import type { Check, Kind, OtherCase, Paper, TextField } from "./types";
import { pass, person, waiting } from "./result";
import { clearer, current, neededFor, read, waitFor, ssnInstead } from "./papers";
import { gstinCheck, normId } from "./formats";

type Id = { label: "GSTIN" | "EIN" | "PAN"; id: string };

const FIELD: Record<Exclude<Kind, "bank">, { field: TextField; label: Id["label"] }> = {
  gst: { field: "gstin", label: "GSTIN" },
  w9: { field: "ein", label: "EIN" },
  pan: { field: "pan", label: "PAN" },
};

const theirs = (o: OtherCase, label: Id["label"]) =>
  normId(label === "GSTIN" ? o.gstin : label === "EIN" ? o.ein : o.pan);

/**
 * Check 13. Neither the vendor's tax ID nor its PAN belongs to an approved vendor or another open application.
 * Same GSTIN or EIN as an approved vendor: we recommend rejecting, and a person cannot accept it.
 * Same PAN only, or a match with another open application: a person compares them. We never assume
 * the first one is genuine, and a case never matches itself.
 */
export const check13: Check = (input) => {
  if (!input.answers.country) return waiting(13, "Waiting for the company's country");
  const need = neededFor(input);

  const ours: Id[] = [];
  const missing: Kind[] = [];
  let unclear: Paper | null = null;
  for (const kind of ["gst", "w9", "pan"] as const) {
    const p = current(input.papers, kind);
    if (!p) {
      if (need.includes(kind)) missing.push(kind);
      continue;
    }
    const v = read(p, FIELD[kind].field);
    if (!v.ok) {
      if (need.includes(kind)) unclear ??= p;
      continue;
    }
    ours.push({ label: FIELD[kind].label, id: normId(v.value) });
    if (kind === "gst" && gstinCheck(v.value) !== "bad_shape") ours.push({ label: "PAN", id: normId(v.value).slice(2, 12) });
  }
  const pans = [...new Set(ours.filter((x) => x.label === "PAN").map((x) => x.id))];

  const others = input.others.filter((o) => o.id !== input.caseId && o.status !== "rejected");
  const approved = others.filter((o) => o.status === "approved");
  const open = others.filter((o) => o.status === "pending");

  for (const o of approved) {
    const hit = ours.find((x) => x.label !== "PAN" && theirs(o, x.label) === x.id);
    if (hit) {
      return person(13, `Same ${hit.label} as ${o.name}, a vendor you already approved`, {
        acceptable: false,
        recommendReject: true,
      });
    }
  }
  for (const o of approved) {
    if (pans.some((pan) => theirs(o, "PAN") === pan)) {
      return person(13, `Same PAN as ${o.name}, an approved vendor, but a different tax ID. It could be an office in another state, so a person compares them`);
    }
  }
  for (const o of open) {
    const hit = ours.find((x) => theirs(o, x.label) === x.id);
    if (hit) return person(13, `Same ${hit.label} as ${o.name}, another open application. A person compares them`);
  }

  // The same bank account as another vendor. Never a reason to reject on its own: a person compares them.
  const bankPaper = current(input.papers, "bank");
  const acct = bankPaper ? read(bankPaper, "accountNumber") : null;
  const mine = new Set([acct?.ok ? normId(acct.value) : "", normId(input.answers.account1), normId(input.answers.account2)].filter(Boolean));
  for (const o of [...approved, ...open]) {
    if ((o.accounts ?? []).some((a) => mine.has(normId(a)))) {
      const what = o.status === "approved" ? "a vendor you already approved" : "another open application";
      return person(13, `Same bank account as ${o.name}, ${what}. A person compares them`);
    }
  }

  if (ssnInstead(current(input.papers, "w9")) && !ours.length) {
    return person(13, "The W-9 shows no EIN, so we cannot look for a duplicate by tax ID. A person checks it");
  }
  if (missing.length) return waiting(13, waitFor(missing));
  if (unclear) return waiting(13, clearer(unclear));
  if (!ours.length) return waiting(13, "Waiting for the tax papers");
  return pass(13, "No match with any other vendor");
};
