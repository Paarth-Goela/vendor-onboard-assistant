import type { CheckInput, Country, DocType, Kind, Paper, TextField } from "./types";
import { gstinCheck, normId, w9Type } from "./formats";
import { list } from "./result";

export const KIND_OF: Record<DocType, Kind | null> = {
  pan_card: "pan",
  gst_certificate: "gst",
  w9: "w9",
  cancelled_cheque: "bank",
  bank_letter: "bank",
  voided_check: "bank",
  other: null,
};

export const KIND_NAME: Record<Kind, string> = { pan: "PAN card", gst: "GST certificate", w9: "W-9", bank: "bank paper" };

const DOC_NAME: Record<DocType, string> = {
  pan_card: "PAN card",
  gst_certificate: "GST certificate",
  w9: "W-9",
  cancelled_cheque: "cancelled cheque",
  bank_letter: "bank letter",
  voided_check: "voided check",
  other: "paper",
};

const SHORT: Partial<Record<DocType, string>> = { cancelled_cheque: "cheque", bank_letter: "letter", voided_check: "check" };

/** The country each tax paper comes from. */
export const PAPER_COUNTRY: Partial<Record<Kind, Country>> = { pan: "India", gst: "India", w9: "USA" };

/** Which papers a vendor must send. The company's country decides, and an office in India adds the Indian papers. */
export function needed(country: Country | null, office: Country | null): Kind[] {
  if (!country) return [];
  const kinds: Kind[] = [];
  if (country === "USA") kinds.push("w9");
  if (country === "India" || office === "India") kinds.push("pan", "gst");
  kinds.push("bank");
  return kinds;
}

export const neededFor = (input: CheckInput) => needed(input.answers.country, input.answers.office);

export const kindOf = (p: Paper): Kind | null => (p.first ? KIND_OF[p.first.docType] : null);

/** Later rounds first, then later uploads within a round. */
export const newestFirst = (papers: Paper[]) => [...papers].sort((a, b) => b.round - a.round || b.order - a.order);

/**
 * The paper of this kind that counts. We go by what a paper is, not by the box it was put in.
 * The newest one counts, unless a person refused it.
 */
export function current(papers: Paper[], kind: Kind): Paper | null {
  return newestFirst(papers).find((p) => !p.refused && kindOf(p) === kind) ?? null;
}

/** "cheque", "letter", "check", "PAN card": how a sentence names this paper. */
export function shortName(p: Paper): string {
  if (p.first) return SHORT[p.first.docType] ?? DOC_NAME[p.first.docType];
  return p.slot ? KIND_NAME[p.slot] : "file";
}

/** "cancelled cheque", "bank letter", "PAN card". */
export function fullName(p: Paper): string {
  if (p.first) return DOC_NAME[p.first.docType];
  return p.slot ? KIND_NAME[p.slot] : "file";
}

/** How to ask for a paper we still need. */
export function askName(kind: Kind, office: Country | null): string {
  if (kind !== "bank") return KIND_NAME[kind];
  return office === "USA" ? "voided check or a bank letter" : "cancelled cheque or a bank letter";
}

/** Words that must appear in a message that asks for this kind of paper. */
export const mentionFor = (kind: Kind) => (kind === "bank" ? ["cheque", "voided check", "bank letter"] : [KIND_NAME[kind]]);

/** Fields that are numbers. If a second reading disagrees on one of them, we cannot trust that paper. */
const NUMBERS: TextField[] = ["pan", "gstin", "ein", "ifsc", "routing", "accountNumber", "state"];

/** Names. A second reading must agree on these too, ignoring only capitals, spaces and punctuation. */
const NAMES: TextField[] = ["name", "legalName", "tradeName", "businessName", "accountName", "bank"];
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A second reading says this is a different kind of paper, so nothing on it can be trusted. */
export const typeDisagrees = (p: Paper) => Boolean(p.first && p.second && p.second.docType !== p.first.docType);

export type Value = { ok: true; value: string } | { ok: false; why: "unreadable" | "missing" | "disagree" };

/** A field on a paper, or why we cannot use it. Missing or unclear is never a guess. */
export function read(p: Paper, field: TextField): Value {
  if (!p.first || !p.first.readable) return { ok: false, why: "unreadable" };
  const v = p.first.fields[field];
  if (typeof v !== "string" || !v.trim()) return { ok: false, why: "missing" };
  if (p.second) {
    if (typeDisagrees(p)) return { ok: false, why: "disagree" };
    const again = p.second.fields[field];
    const same = NUMBERS.includes(field) ? normId : NAMES.includes(field) ? normName : null;
    if (same && (typeof again !== "string" || same(again) !== same(v))) return { ok: false, why: "disagree" };
  }
  return { ok: true, value: v.trim() };
}

/**
 * A W-9 for an individual or sole proprietor that shows no EIN. Such a vendor may give a Social Security number
 * instead, which we never read or keep. Then checks 3 and 10 do not ask for an EIN: a person looks.
 */
export function ssnInstead(p: Paper | null): boolean {
  if (!p || kindOf(p) !== "w9") return false;
  const type = read(p, "taxType");
  const ein = read(p, "ein");
  return type.ok && !ein.ok && ein.why === "missing" && Boolean(w9Type(type.value)?.allows.includes("Sole proprietor"));
}

/** "Waiting for a clearer copy of the cheque". */
export const clearer = (p: Paper) => `Waiting for a clearer copy of the ${shortName(p)}`;

/** "Waiting for the tax papers", "Waiting for the bank paper", "Waiting for the W-9 and bank paper". */
export function waitFor(kinds: Kind[]): string {
  const tax = kinds.filter((k) => k !== "bank");
  if (tax.length > 1 && tax.length === kinds.length) return "Waiting for the tax papers";
  return `Waiting for the ${list(kinds.map((k) => KIND_NAME[k]))}`;
}

/**
 * Collect the values a check needs. If a paper is missing, or a value on it is unclear,
 * `wait` says what we are waiting for, and checks 1 to 3 have already asked the vendor for it.
 */
export function gather(input: CheckInput, wants: Partial<Record<Kind, TextField[]>>) {
  const values: Record<string, string> = {};
  const papers: Partial<Record<Kind, Paper>> = {};
  const missing: Kind[] = [];
  let unclear: Paper | null = null;
  for (const [kind, fields] of Object.entries(wants) as [Kind, TextField[]][]) {
    const p = current(input.papers, kind);
    if (!p) {
      missing.push(kind);
      continue;
    }
    papers[kind] = p;
    for (const f of fields) {
      const v = read(p, f);
      if (v.ok) values[`${kind}.${f}`] = v.value;
      else unclear ??= p;
    }
  }
  const wait = missing.length ? waitFor(missing) : unclear ? clearer(unclear) : null;
  return { papers, wait, get: (kind: Kind, f: TextField): string => values[`${kind}.${f}`] };
}

/** Papers read only once, so a failed number on them should be read again before it is flagged. */
export const readOnce = (...papers: (Paper | null | undefined)[]) =>
  papers.filter((p): p is Paper => !!p && !p.second).map((p) => p.id);

/**
 * The country all the tax papers come from, when none of them is a paper the vendor needs.
 * An Indian vendor who sent only a W-9 probably chose the wrong country.
 */
export function strayCountry(input: CheckInput): Country | null {
  const need = neededFor(input);
  const present = (["pan", "gst", "w9"] as Kind[]).filter((k) => current(input.papers, k));
  if (!present.length || present.some((k) => need.includes(k))) return null;
  const countries = [...new Set(present.map((k) => PAPER_COUNTRY[k]))];
  const only = countries.length === 1 ? countries[0] : undefined;
  return only && only !== input.answers.country ? only : null;
}

/** A paper put in the box for this kind that is something else: not this kind, and not another paper we need. */
export function wrongInSlot(input: CheckInput, kind: Kind): Paper | null {
  const need = neededFor(input);
  return (
    newestFirst(input.papers).find((p) => {
      if (p.refused || p.slot !== kind || !p.first) return false;
      const k = kindOf(p);
      return k === null || !need.includes(k);
    }) ?? null
  );
}

/** A paper the vendor sent to prove a different name: anything else, sent with or after their explanation. */
export function isProof(input: CheckInput, p: Paper): boolean {
  const { nameReason, nameReasonRound } = input.answers;
  return (
    !!nameReason?.trim() &&
    !p.refused &&
    p.first?.docType === "other" &&
    p.first.readable &&
    p.round >= (nameReasonRound ?? Number.POSITIVE_INFINITY)
  );
}

/** Papers in the latest reply that are not something we need, while a paper we need is still missing. */
export function strayInReply(input: CheckInput, missing: Kind[]): Paper[] {
  if (!missing.length || !input.papers.length) return [];
  const need = neededFor(input);
  const last = Math.max(...input.papers.map((p) => p.round));
  return input.papers.filter((p) => {
    if (p.refused || p.slot !== null || p.round !== last || !p.first || isProof(input, p)) return false;
    const k = kindOf(p);
    return k === null || !need.includes(k);
  });
}

/** Files we could not open or read, that nothing newer has replaced. */
export function unopened(input: CheckInput): Paper[] {
  return input.papers.filter(
    (p) =>
      !p.refused &&
      !p.first &&
      !input.papers.some(
        (q) => q.round > p.round && !q.refused && q.first?.readable && (p.slot === null || kindOf(q) === p.slot),
      ),
  );
}

/** A few safe words on what a paper is. Letters only and at most 60 characters, so it can never carry an instruction or a number. */
export function about(p: Paper): string {
  const doc = p.first?.docType;
  if (doc && doc !== "other") return `a ${DOC_NAME[doc]}`;
  const words = (p.first?.about ?? "")
    .replace(/[^\p{L}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
  if (!words) return "a different paper";
  const lower = words.charAt(0).toLowerCase() + words.slice(1);
  if (/^(a|an|the)\s/.test(lower)) return lower;
  return `${/^[aeiou]/.test(lower) ? "an" : "a"} ${lower}`;
}

/** A file name, shortened and safe to show our team. Never shown to the vendor. */
export const fileLabel = (name: string) => `"${name.replace(/["\p{C}]/gu, "").slice(0, 40)}"`;

/** A case's tax IDs, for check 13. The PAN is the card's, or the one inside the GSTIN. */
export function taxIds(papers: Paper[]): { gstin: string | null; ein: string | null; pan: string | null } {
  const value = (kind: Kind, f: TextField) => {
    const p = current(papers, kind);
    if (!p) return null;
    const v = read(p, f);
    return v.ok ? v.value : null;
  };
  const gstin = value("gst", "gstin");
  const ein = value("w9", "ein");
  const card = value("pan", "pan");
  const pan = card ? normId(card) : gstin && gstinCheck(gstin) !== "bad_shape" ? normId(gstin).slice(2, 12) : null;
  return { gstin: gstin ? normId(gstin) : null, ein: ein ? normId(ein) : null, pan };
}
