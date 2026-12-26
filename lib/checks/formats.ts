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

/** Equal after normName, or not the same. There is no "close enough". */
export const sameName = (a: string, b: string) => normName(a) === normName(b);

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

/** EIN: two digits, a dash, seven digits. There is no public check digit, so the format is all we can check. */
export const einOk = (raw: string) => /^\d{2}-\d{7}$/.test(tidy(raw));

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
