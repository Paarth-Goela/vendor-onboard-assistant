/**
 * Instant checks on single answers, in plain code. The form shows them under the box as soon as the vendor
 * leaves it, and Start a case uses the same ones on the server. They never decide a check: the fourteen checks
 * still run on the papers. They only catch typing mistakes before anything is sent.
 *
 * Sources for the lengths and number shapes:
 * - Indian bank account numbers are 9 to 18 digits (the range banks use; the RBI sets no single length).
 * - US account numbers are 4 to 17 digits: 17 is the longest the ACH (Nacha) file format allows.
 * - Indian mobile numbers are 10 digits starting 6, 7, 8 or 9 (TRAI's national numbering plan), after +91.
 * - US numbers are +1, then a 3-digit area code and a 3-digit exchange that each start 2 to 9 (the NANP).
 */

export type Country = "India" | "USA";

const LENGTH: Record<Country, [number, number]> = { India: [9, 18], USA: [4, 17] };

/** A bank account number: digits only (spaces and dashes are taken out), and a length banks in that country use. */
export function accountProblem(raw: string, bankCountry: Country | null): string | null {
  const v = raw.replace(/[\s-]/g, "");
  if (!v) return null;
  if (!/^\d+$/.test(v)) return "Use digits only. Spaces and dashes are fine.";
  if (!bankCountry) return null;
  const [lo, hi] = LENGTH[bankCountry];
  if (v.length < lo) return `That is ${v.length} digits. Bank account numbers in ${bankCountry === "USA" ? "the USA" : "India"} have at least ${lo}.`;
  if (v.length > hi) return `That is ${v.length} digits. Bank account numbers in ${bankCountry === "USA" ? "the USA" : "India"} have at most ${hi}.`;
  return null;
}

/** The second account number must be the same as the first. */
export function accountsDiffer(a1: string, a2: string): string | null {
  const x = a1.replace(/[\s-]/g, "");
  const y = a2.replace(/[\s-]/g, "");
  if (!x || !y || x === y) return null;
  return "The two account numbers are not the same. Please type the number from your bank paper in both boxes.";
}

/** A company's legal name: some letters, and only the punctuation names use. */
export function nameProblem(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if ((v.match(/\p{L}/gu) ?? []).length < 2) return "Type your company's legal name in letters, as it is on your papers.";
  if (!/^[\p{L}\p{M}\d\s&.,'’()\-/]+$/u.test(v)) return "Use letters, numbers and simple punctuation only ( & . , ' - / ).";
  return null;
}

/** An email address, in lower case, or null. No spaces, brackets, quotes or commas, which also keeps it out of email headers. */
export const cleanEmail = (s: unknown): string | null =>
  typeof s === "string" && /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]{1,190}\.[a-z]{2,}$/i.test(s.trim()) ? s.trim().toLowerCase() : null;

export function emailProblem(raw: string): string | null {
  if (!raw.trim()) return null;
  return cleanEmail(raw) ? null : "That does not look like an email address. It should look like name@company.com.";
}

/**
 * A phone number, written the one way we store it: "+91 98765 43210" or "+1 415 555 0132".
 * A number without a country code is refused, because 10 digits alone fit both countries.
 */
export function cleanPhone(raw: string | null | undefined): { phone: string } | { problem: string } | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (!/^\+?[\d\s\-().]+$/.test(v)) return { problem: "Use digits only, with + for the country code." };
  const plus = v.startsWith("+");
  const d = v.replace(/\D/g, "");
  if (!plus) return { problem: "Start with the country code: +91 for India or +1 for the USA." };
  if (d.startsWith("91")) {
    const n = d.slice(2);
    if (n.length !== 10) return { problem: `An Indian mobile number has 10 digits after +91. This one has ${n.length}.` };
    if (!/^[6-9]/.test(n)) return { problem: "An Indian mobile number starts with 6, 7, 8 or 9 after +91." };
    return { phone: `+91 ${n.slice(0, 5)} ${n.slice(5)}` };
  }
  if (d.startsWith("1")) {
    const n = d.slice(1);
    if (n.length !== 10) return { problem: `A US number has 10 digits after +1. This one has ${n.length}.` };
    if (!/^[2-9]\d\d[2-9]/.test(n)) return { problem: "That is not a US number: its area code and the next 3 digits each start with 2 to 9." };
    return { phone: `+1 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` };
  }
  return { problem: "Use +91 for India or +1 for the USA. We only work with those two." };
}

export function phoneProblem(raw: string): string | null {
  const r = cleanPhone(raw);
  return r && "problem" in r ? r.problem : null;
}
