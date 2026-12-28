import type { Country } from "./types";

/* ---------- names ---------- */

const LONG: Record<string, string> = {
  pvt: "private",
  ltd: "limited",
  inc: "incorporated",
  corp: "corporation",
  co: "company",
  llc: "limited liability company",
};

/**
 * Lower case, no punctuation, short forms written out.
 * "Coromandel Tiles Pvt. Ltd." becomes "coromandel tiles private limited".
 */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.'’]/g, "") // "L.L.C." becomes "llc", "Pvt." becomes "pvt"
    .replace(/[^\p{L}\p{N}]+/gu, " ") // any other punctuation becomes a space
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => LONG[w] ?? w)
    .join(" ");
}

/** Equal after normName, or not the same. Only this passes check 4. */
export const sameName = (a: string, b: string) => normName(a) === normName(b);

/**
 * How alike two names are, from 0 to 100, after normName. Plain code, no AI: one minus the number of
 * letters to add, remove or change (Levenshtein distance), divided by the longer name's length.
 * A score never passes a check. It only decides who looks at a different name: a person, or the vendor.
 */
export function nameScore(a: string, b: string): number {
  const x = normName(a);
  const y = normName(b);
  if (x === y) return 100;
  const long = Math.max(x.length, y.length);
  if (!long) return 0;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.floor((100 * (long - row[y.length])) / long);
}

/** Words that only say what kind of company it is. Left out when the typed name is compared with the papers. */
const FORM_WORDS = new Set(["the", "private", "limited", "public", "llp", "llc", "incorporated", "corporation", "company", "pvt", "ltd", "inc", "corp", "co"]);

/** A name without its company-type words, so "Coromandel Tiles" and "Coromandel Tiles Pvt Ltd" agree. */
export const coreName = (s: string) => normName(s).split(" ").filter((w) => !FORM_WORDS.has(w)).join(" ");

/**
 * The shape of a bank account number: digits only, and a length that fits the bank's country.
 * USA: no length rule, because US banks use many lengths (changed 28 Dec 2026).
 * India: 9 to 18 digits is the range Indian banks use in practice. There is no single official rule, so this is a convention.
 * Only the shape: whether it is the right account is for checks 5 and 12.
 */
export const ACCOUNT_LENGTH = { India: [9, 18] } as const;
export function accountShape(n: string, country: "India" | "USA" | null): "ok" | "not_digits" | "bad_length" {
  if (!/^\d+$/.test(n)) return "not_digits";
  if (country !== "India") return "ok";
  const [lo, hi] = ACCOUNT_LENGTH.India;
  return n.length < lo || n.length > hi ? "bad_length" : "ok";
}

/** At or above this score, two different names go to a person to compare (chosen by the user, 28 Dec 2026). Below it, the vendor is asked. */
export const NEAR_NAME = 90;

/* ---------- numbers ---------- */

/** Upper case, no spaces or dashes. For comparing tax IDs and account numbers. */
export const normId = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[\s-]/g, "");

/** Upper case, no spaces. Keeps dashes, because an EIN needs one. */
export const tidy = (s: string) => s.toUpperCase().replace(/\s+/g, "");

/** The last four characters, so a sentence never shows a whole account number. */
export const ending = (s: string) => normId(s).slice(-4);

export type IdCheck = "ok" | "bad_shape" | "bad_check_digit";

const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 15th character of a GSTIN, worked out from the first 14 with the official mod-36 sum. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** GSTIN: state code, PAN, entity number, Z, check character. Right shape and right check character. */
export function gstinCheck(raw: string): IdCheck {
  const g = tidy(raw);
  if (!GSTIN_SHAPE.test(g)) return "bad_shape";
  return gstinCheckChar(g.slice(0, 14)) === g[14] ? "ok" : "bad_check_digit";
}

/** PAN: five letters, four digits, one letter. */
export const panOk = (raw: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(tidy(raw));

/** EIN: two digits, a dash, seven digits. There is no public check digit. */
export const einOk = (raw: string) => /^\d{2}-\d{7}$/.test(tidy(raw));

/**
 * Every EIN prefix (the first two digits) the IRS issues.
 * Source: IRS, "Valid EINs", https://www.irs.gov/businesses/small-businesses-self-employed/how-eins-are-assigned-and-valid-ein-prefixes
 * (page last updated 4 Nov 2026, read 27 Dec 2026). Copied from the page, not from memory.
 */
export const EIN_PREFIXES: ReadonlySet<string> = new Set(
  (
    "01 02 03 04 05 06 10 11 12 13 14 15 16 20 21 22 23 24 25 26 27 30 31 32 33 34 35 36 37 38 39 " +
    "40 41 42 43 44 45 46 47 48 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64 65 66 67 68 " +
    "71 72 73 74 75 76 77 80 81 82 83 84 85 86 87 88 90 91 92 93 94 95 98 99"
  ).split(" "),
);

/** The EIN's first two digits are a prefix the IRS issues. Only call this on an EIN in the right format. */
export const einPrefixOk = (raw: string) => EIN_PREFIXES.has(tidy(raw).slice(0, 2));

/*
 * The PAN's 4th and 5th letters.
 * Source: Income Tax Department, "How PAN is formed and how it gets its unique identity?",
 * https://wm.incometaxindia.gov.in/w/how-pan-is-formed-and-how-it-gets-its-unique-identity-
 * and its FAQs on PAN, https://www.incometaxindia.gov.in/documents/d/guest/faqs-on-permanent-account-number
 * The 4th letter is the holder's status: P person, C company, F firm (an LLP is a firm for tax), H HUF,
 * A AOP, T trust, and others. The 5th letter is the first letter of the holder's name, or of the
 * surname for a person.
 */

/** Which form options each 4th letter fits. Any other letter fits none of them. */
const PAN_HOLDER: Record<string, { label: string; fits: string[] }> = {
  C: { label: "a company", fits: ["Private limited", "Public limited"] },
  F: { label: "a firm", fits: ["LLP", "Partnership"] },
  P: { label: "a person", fits: ["Sole proprietor"] },
};

/** What the PAN's 4th letter says the holder is, and whether that fits the type chosen on the form. */
export function panHolder(pan: string, companyType: string): { letter: string; label: string; fits: boolean } {
  const letter = tidy(pan)[3] ?? "";
  const h = PAN_HOLDER[letter];
  return { letter, label: h?.label ?? `holder type ${letter}`, fits: !!h && h.fits.includes(companyType) };
}

/** The first letter of a legal name, ignoring a leading "The". */
export function nameInitial(name: string): string {
  const words = name.trim().toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const first = words[0] === "THE" && words.length > 1 ? words[1] : words[0];
  return first?.[0] ?? "";
}

/** IFSC: four letters, a zero, then six letters or digits. */
export const ifscShapeOk = (raw: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(tidy(raw));

/** US routing number: nine digits, and 3 x (1st + 4th + 7th) + 7 x (2nd + 5th + 8th) + (3rd + 6th + 9th) ends in 0. */
export function routingCheck(raw: string): IdCheck {
  const r = tidy(raw);
  if (!/^\d{9}$/.test(r)) return "bad_shape";
  const d = [...r].map(Number);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  return sum % 10 === 0 ? "ok" : "bad_check_digit";
}

/* ---------- company types ---------- */

/** The options on both forms. */
export const FORM_TYPES: Record<Country, readonly string[]> = {
  India: ["Private limited", "Public limited", "LLP", "Partnership", "Sole proprietor"],
  USA: ["LLC", "Corporation", "Partnership", "Sole proprietor"],
};

/** What a paper's words mean in the form's options. */
export interface PaperType {
  label: string; // how we say it in a sentence
  allows: string[]; // form options that agree with it
  foreign: boolean; // a foreign company registered for GST in India
}

/** The words on a GST certificate. null means we do not know them, so a person looks. */
export function gstType(words: string): PaperType | null {
  const w = normName(words);
  if (/\bforeign\b/.test(w)) return { label: w, allows: [], foreign: true };
  if (/\blimited liability partnership\b|\bllp\b/.test(w)) return { label: "LLP", allows: ["LLP"], foreign: false };
  if (w.includes("private limited")) return { label: "private limited", allows: ["Private limited"], foreign: false };
  if (w.includes("public limited")) return { label: "public limited", allows: ["Public limited"], foreign: false };
  if (/\bpartnership\b/.test(w)) return { label: "partnership", allows: ["Partnership"], foreign: false };
  if (w.includes("proprietor")) return { label: "sole proprietor", allows: ["Sole proprietor"], foreign: false };
  return null;
}

/** A branch of a US company in India should be registered for GST as exactly this. */
export const isForeignCompany = (words: string) => normName(words) === "foreign company";

/**
 * The tax classification ticked on a W-9. A company with a single owner may tick "individual",
 * so "individual" agrees with both Sole proprietor and LLC.
 */
export function w9Type(words: string): PaperType | null {
  const w = normName(words);
  if (w.includes("limited liability company")) return { label: "LLC", allows: ["LLC"], foreign: false };
  if (/\bindividual\b|sole proprietor/.test(w)) {
    return { label: "individual or sole proprietor", allows: ["Sole proprietor", "LLC"], foreign: false };
  }
  if (/\bcorporation\b/.test(w)) return { label: "corporation", allows: ["Corporation"], foreign: false };
  if (/\bpartnership\b/.test(w)) return { label: "partnership", allows: ["Partnership"], foreign: false };
  return null;
}

/** A form option as it reads mid-sentence: "sole proprietor", but "LLC" stays as it is. */
export const say = (type: string) => (/^LL[CP]$/.test(type) ? type : type.toLowerCase());
