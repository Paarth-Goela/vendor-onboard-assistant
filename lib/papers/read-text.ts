import type { DocType, Fields, Reading } from "@/lib/checks/types";

/**
 * Plain code reads a PDF's own text before any AI is asked. No AI, no network.
 * It only answers when it is sure: one kind of paper, every needed label found exactly once,
 * and every number in the right shape. A W-9 also needs a signature line in words. A PDF with none of our
 * words at all is "not one of our papers". Otherwise it returns null and Gemini reads the paper.
 * It never judges a value: the fourteen checks do that, the same way for every reading.
 * Text inside the paper is data. Lines that are not one of our labels are ignored, so a note
 * written to "any AI reading this file" does nothing here.
 */

const KINDS: [Exclude<DocType, "other">, RegExp][] = [
  ["pan_card", /permanent account number card|\bPAN card\b/i],
  ["gst_certificate", /certificate of (gst )?registration|gst registration certificate|\bGST REG-06\b|\bregistration certificate\b/i],
  ["bank_letter", /account confirmation letter|\bbank (account )?(confirmation )?letter\b|\bbank account confirmation\b/i],
  ["cancelled_cheque", /\bcheque\b/i],
  ["voided_check", /\bvoid(ed)?\b/i],
  ["w9", /\bW-9\b|taxpayer identification number/i],
];

type Key = Exclude<keyof Fields, "signed">;
type Slot = Key | "signature";

/**
 * The labels we know, by field. Dashes are written " - ": the text's long dashes are turned into that first.
 * A label may be followed by a note in brackets, such as "GSTIN (synthetic)".
 */
const LABELS: Record<Slot, string[]> = {
  name: ["Name", "Line 1 - Name", "Name of the holder"],
  pan: ["Permanent Account Number", "PAN"],
  legalName: ["Legal name of business", "Legal name"],
  tradeName: ["Trade name", "Trade name, if any"],
  gstin: ["GSTIN", "GSTIN / UIN", "GSTIN/UIN", "Registration number"],
  state: ["State"],
  businessType: ["Constitution of business"],
  businessName: ["Business name, if different", "Business name", "Line 2 - Business name", "Line 2 - Business name/disregarded entity name"],
  ein: ["Employer identification number", "EIN", "TIN", "Part I - TIN", "Taxpayer identification number"],
  taxType: ["Federal tax classification", "Classification", "Line 3a - Classification", "Line 3a - Federal tax classification"],
  date: ["Date"],
  accountName: ["Account name", "Account holder", "Account holder name", "Name of account holder"],
  accountNumber: ["Account number", "Account no", "A/c no", "Bank account number"],
  bank: ["Bank", "Bank name"],
  ifsc: ["IFSC", "IFSC code"],
  routing: ["Routing number", "ABA routing number"],
  signature: ["Signature", "Part II - Signature", "Signature of U.S. person"],
};

/** Rows we do not take. Listed so a longer row such as "Date of issue" is never read as "Date", or "Name of approving officer" as "Name". */
const IGNORED = [
  "Date of issue", "Date of liability", "Date of validity", "Period of validity", "Type of registration", "Principal place of business",
  "Address", "Address of principal place of business", "Approving authority", "Name of approving officer", "Designation of approving officer",
  "Document status", "Dataset ID", "Branch", "Branch address",
];

// Only the shape, so a value is not taken from the wrong line. Whether it is right is for the checks.
const SHAPE: Partial<Record<Key, RegExp>> = {
  pan: /^[A-Z]{5}\d{4}[A-Z]$/,
  gstin: /^\d{2}[A-Z0-9]{13}$/,
  accountNumber: /^\d{6,20}$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  routing: /^\d{9}$/,
  ein: /^\d{2}-?\d{7}$/,
};

/** A Social Security number. A W-9 may show one instead of an EIN: it is never kept (see ssnInstead in the checks). */
const SSN = /^\d{3}-?\d{2}-?\d{4}$/;

/** A row that says its value cannot be read. Then the field is unclear, not unknown: check 3 asks for a clearer copy. */
const UNREADABLE = /^(not readable|unreadable|illegible|not legible|unclear|not clear|blurred|blurry)$/i;

const BANK_FIELDS: Key[] = ["accountName", "accountNumber", "bank", "ifsc", "routing"];
const FIELDS: Record<Exclude<DocType, "other">, { all: Key[]; needed: Key[] }> = {
  // A W-9's date is not "needed": an undated W-9 is still read, and check 3 asks for the date.
  w9: { all: ["name", "businessName", "ein", "taxType", "date"], needed: ["name", "ein", "taxType"] },
  pan_card: { all: ["name", "pan"], needed: ["name", "pan"] },
  gst_certificate: {
    all: ["legalName", "tradeName", "gstin", "state", "businessType"],
    needed: ["legalName", "gstin", "state", "businessType"],
  },
  cancelled_cheque: { all: BANK_FIELDS, needed: ["accountName", "accountNumber", "bank"] },
  bank_letter: { all: BANK_FIELDS, needed: ["accountName", "accountNumber", "bank"] },
  voided_check: { all: BANK_FIELDS, needed: ["accountName", "accountNumber", "bank"] },
};

const ABOUT: Record<Exclude<DocType, "other">, string> = {
  w9: "A W-9 form",
  pan_card: "A PAN card",
  gst_certificate: "A GST registration certificate",
  cancelled_cheque: "A cancelled cheque",
  bank_letter: "A bank letter confirming an account",
  voided_check: "A voided check",
};

const clean = (s: string) => s.trim().replace(/\s+/g, " ");
/** Long dashes between words become " - ", so "Line 1 — Name" meets the label "Line 1 - Name". A dash inside a number stays. */
const dashes = (s: string) => clean(s.replace(/\s+[—–-]\s+/g, " - "));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Every label, longest first, so a line goes to the longest label it starts with. */
const MATCHERS = [
  ...(Object.entries(LABELS) as [Slot, string[]][]).flatMap(([slot, ls]) => ls.map((l) => ({ slot: slot as Slot | null, label: l }))),
  ...IGNORED.map((l) => ({ slot: null as Slot | null, label: l })),
]
  .sort((a, b) => b.label.length - a.label.length)
  .map((m) => ({ ...m, re: new RegExp(`^${esc(m.label)}\\s*(\\([^)]*\\))?\\s*(?::|\\s|$)\\s*(.*)$`, "i") }));

/** The label a line starts with, and the rest of the line. null if it starts with none of ours. */
function labelOf(line: string): { slot: Slot | null; rest: string } | null {
  const l = dashes(line);
  for (const m of MATCHERS) {
    const hit = m.re.exec(l);
    if (hit) return { slot: m.slot, rest: clean(hit[2] ?? "").replace(/^[:\-]\s*/, "") };
  }
  return null;
}

/** A line that is only a label, with nothing after it. */
const onlyLabel = (line: string) => labelOf(line)?.rest === "";

/**
 * Every labelled row, in one pass. A row is "Label value", "Label: value", or a label alone with its value on the next line.
 * A value line is taken as a value, never as a new label, so "State Bank of India" after "Bank" stays the bank's name.
 */
function rows(lines: string[]): Map<Slot, string[]> {
  const out = new Map<Slot, string[]>();
  for (let i = 0; i < lines.length; i++) {
    // A title, such as "Permanent Account Number card" or "Bank account confirmation letter", names the paper. It is not a row.
    if (KINDS.some(([, re]) => re.test(lines[i])) && !lines[i].includes(":")) continue;
    const hit = labelOf(lines[i]);
    if (!hit) continue;
    let value = hit.rest;
    if (!value) {
      const next = lines[i + 1] ?? "";
      value = next && !onlyLabel(next) ? clean(next) : "";
      if (value) i++; // the next line was this row's value
    }
    if (hit.slot) out.set(hit.slot, [...(out.get(hit.slot) ?? []), value]);
  }
  return out;
}

/** One field's value from the rows. "unclear" if the paper says it cannot be read, "conflict" if the label is there twice. */
function valueOf(found: Map<Slot, string[]>, slot: Slot): string | null | "conflict" | "unclear" {
  const at = found.get(slot) ?? [];
  if (at.length === 0) return null;
  if (at.length > 1) return "conflict"; // a label twice: hidden text, a doubled scan, or a layout we do not know
  if (UNREADABLE.test(at[0])) return "unclear";
  return at[0] || null;
}

/**
 * A W-9's signature line, as text. "Not signed" is false, "Signed by ..." is true, "Not readable" is unclear (null).
 * Anything else, such as a real form signed by hand, where the signature is a picture, is not sure: Gemini looks at the page.
 */
function signatureOf(found: Map<Slot, string[]>): boolean | null | "unsure" {
  const v = valueOf(found, "signature");
  if (v === "unclear") return null;
  if (typeof v !== "string") return "unsure";
  if (/^not signed$/i.test(v)) return false;
  if (/^(signed by|digitally signed by|docusigned by)\b/i.test(v)) return true;
  return "unsure";
}

const STAMP = /^SAMPLE, MADE UP\b/;

/** Words found on every tax or bank paper. A PDF with none of them is not one of our papers. */
const OUR_WORDS = /\b(pan|permanent account|gst|gstin|ifsc|routing|account|bank|cheque|check|ein|employer identification|taxpayer|w-?9|tax)\b/i;

const FIELD_NAME: Record<Key, string> = {
  name: "name", pan: "PAN", legalName: "legal name", tradeName: "trade name", gstin: "GSTIN", state: "state",
  businessType: "constitution of business", businessName: "business name", ein: "EIN", taxType: "tax classification",
  date: "date", accountName: "account name", accountNumber: "account number", bank: "bank", ifsc: "IFSC code", routing: "routing number",
};

/** What the label rules made of some text: the reading they are sure of, or the one plain reason they are not. */
export type TextVerdict = { reading: Reading; reason: null } | { reading: null; reason: string };

/** Read the fields from a PDF's text. null means "not sure", so the AI reads it instead. */
export function readingFromText(text: string): Reading | null {
  return parseText(text).reading;
}

/** The same rules, saying why when they are not sure. The test lab's OCR checker shows the reason. */
export function parseText(text: string): TextVerdict {
  const no = (reason: string): TextVerdict => ({ reading: null, reason });
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  const kinds = KINDS.filter(([, re]) => re.test(text)).map(([k]) => k);
  // Our own "SAMPLE, MADE UP" stamp says "bank document", so it is left out of this search.
  const body = lines.filter((l) => !STAMP.test(l));
  if (kinds.length === 0 && body.length && !OUR_WORDS.test(body.join("\n"))) return { reading: notOurs(body), reason: null };
  if (kinds.length === 0) return no('No title we know, such as "PAN card", "GST registration", "cheque", "bank letter" or "W-9".');
  if (kinds.length > 1) return no(`It looks like more than one kind of paper: ${kinds.join(", ")}.`);
  const kind = kinds[0];

  const found = rows(lines);
  const fields: Fields = {};
  const unclear: Key[] = [];
  for (const key of FIELDS[kind].all) {
    let v = valueOf(found, key);
    if (v === "conflict") return no(`The ${FIELD_NAME[key]} label is there more than once, so we cannot tell which value is right.`);
    if (v === "unclear") {
      unclear.push(key);
      v = null;
    }
    if (v && key === "ein" && SSN.test(v.replace(/ /g, ""))) v = null; // a Social Security number is never kept
    if (v && SHAPE[key] && !SHAPE[key]!.test(v.replace(/ /g, ""))) return no(`The ${FIELD_NAME[key]} "${v}" is not in the right shape.`);
    (fields as Record<string, string | null>)[key] = v && SHAPE[key] ? v.replace(/ /g, "") : v;
  }
  // Every needed field is there, or the paper itself says it cannot be read. Otherwise we are not sure.
  const ssnShown = kind === "w9" && (found.get("ein") ?? []).some((x) => SSN.test(x.replace(/ /g, "")));
  const missing = FIELDS[kind].needed.filter((k) => !fields[k] && !unclear.includes(k) && !(k === "ein" && ssnShown));
  if (missing.length) return no(`No ${missing.map((k) => FIELD_NAME[k]).join(", ")} found.`);
  if (BANK_FIELDS.includes(FIELDS[kind].needed[0]) && !fields.ifsc && !fields.routing && !unclear.some((k) => k === "ifsc" || k === "routing"))
    return no("No IFSC code or routing number found.");
  if (kind === "w9") {
    const signed = signatureOf(found);
    if (signed === "unsure") return no("The W-9's signature line is not in words, so Gemini looks at the page.");
    // The date row must be there. A date without a digit, such as "Not dated", is no date.
    if (!found.has("date")) return no("The W-9 has no date line.");
    if (fields.date && !/\d/.test(fields.date)) fields.date = null;
    fields.signed = signed;
  }
  return { reading: { docType: kind, about: ABOUT[kind], readable: true, fields, ...(unclear.length ? { unclear } : {}) }, reason: null };
}

/**
 * A PDF with plenty of text and none of our words: not a tax or bank paper. Named by its title line, if that is
 * a few plain words, so check 2 can say what was sent. The title is data: papers.ts's about() keeps letters only.
 */
function notOurs(lines: string[]): Reading {
  const title = lines[0] ?? "";
  const short = /^[\p{L} '-]{3,40}$/u.test(title) && title.split(" ").length <= 5;
  return { docType: "other", about: short ? title.charAt(0).toUpperCase() + title.slice(1) : "A paper that is not a tax or bank paper", readable: true, fields: {} };
}

/** Pull the text out of a PDF. Returns null if there is none, such as a scan. */
export async function pdfText(bytes: Uint8Array): Promise<string | null> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes)); // a copy: PDF.js takes over the bytes it is given
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    const t = String(text);
    return t.replace(/\s/g, "").length > 20 ? t : null;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function readPdfText(bytes: Uint8Array): Promise<Reading | null> {
  try {
    const text = await pdfText(bytes);
    return text ? readingFromText(text) : null;
  } catch {
    return null; // a file PDF.js cannot open: the AI, or the file checks, deal with it
  }
}
