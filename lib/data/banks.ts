import type { Country } from "@/lib/checks/types";
import { normName } from "@/lib/checks/formats";

/**
 * MADE UP. None of these banks or codes exist. They are only for the sample vendors.
 * Real IFSC lists are parked: a code that is not in this list cannot be checked, so it goes to a person.
 */
export const BANKS: { name: string; country: Country }[] = [
  { name: "Deccan Union Bank", country: "India" },
  { name: "Konkan Trade Bank", country: "India" },
  { name: "First Prairie Bank", country: "USA" },
];

/** MADE UP IFSC codes and the bank each one belongs to. */
export const IFSC_CODES: Record<string, { bank: string; branch: string }> = {
  ZZDU0000317: { bank: "Deccan Union Bank", branch: "Pune" },
  ZZDU0001842: { bank: "Deccan Union Bank", branch: "Mysuru" },
  ZZDU0002290: { bank: "Deccan Union Bank", branch: "Coimbatore" },
  ZZDU0004106: { bank: "Deccan Union Bank", branch: "Hyderabad" },
  ZZKT0000112: { bank: "Konkan Trade Bank", branch: "Mumbai Fort" },
  ZZKT0000458: { bank: "Konkan Trade Bank", branch: "Thane" },
  ZZKT0000731: { bank: "Konkan Trade Bank", branch: "Indore" },
};

/** MADE UP routing number, used to draw the sample checks. For US banks, check 11 uses only the check digit. */
export const ROUTING_NUMBERS: Record<string, string> = { "990000013": "First Prairie Bank" };

/** True if the bank named on a paper is this bank. "Deccan Union Bank, Pune branch" names Deccan Union Bank. */
export function namesBank(onPaper: string, bank: string): boolean {
  return ` ${normName(onPaper)} `.includes(` ${normName(bank)} `);
}

/** The bank from our list that a paper names, if any. */
export const bankNamed = (onPaper: string, banks: { name: string; country: Country }[] = BANKS) => banks.find((b) => namesBank(onPaper, b.name)) ?? null;
