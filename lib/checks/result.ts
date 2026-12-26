import type { CheckResult, VendorAsk } from "./types";

export const TITLES = [
  "Every document is there",
  "Each one is the right type",
  "Each one can be read",
  "The legal name agrees",
  "The account number agrees",
  "The company type agrees",
  "The PAN agrees",
  "The state agrees",
  "The bank's country agrees",
  "The tax ID is valid",
  "The bank code is valid",
  "The bank account has not changed",
  "The vendor is not already in our system",
  "The bank account is the vendor's own",
] as const;

/** The three groups on the screen: [name, first check, last check]. */
export const GROUPS = [
  ["Complete", 1, 3],
  ["Consistent", 4, 9],
  ["Credible", 10, 14],
] as const;

const base = (n: number) => ({
  n,
  title: TITLES[n - 1],
  asks: [] as VendorAsk[],
  reread: [] as string[],
  acceptable: false,
  recommendReject: false,
});

export const pass = (n: number, sentence: string): CheckResult => ({ ...base(n), result: "pass", sentence });

export const waiting = (n: number, sentence: string): CheckResult => ({ ...base(n), result: "waiting", sentence });

export const notNeeded = (n: number, sentence: string): CheckResult => ({ ...base(n), result: "not_needed", sentence });

/** Amber. The vendor is asked. A person can never accept it instead. */
export const ask = (n: number, sentence: string, asks: VendorAsk[], reread: string[] = []): CheckResult => ({
  ...base(n),
  result: "ask",
  sentence,
  asks,
  reread,
});

/** Red, or something we could not check. A person looks first and the vendor only sees "under review". */
export const person = (
  n: number,
  sentence: string,
  opts: { acceptable?: boolean; recommendReject?: boolean; reread?: string[] } = {},
): CheckResult => ({
  ...base(n),
  result: "person",
  sentence,
  acceptable: opts.acceptable ?? true,
  recommendReject: opts.recommendReject ?? false,
  reread: opts.reread ?? [],
});

/** "A", "A and B", "A, B and C". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];

/** "both", "all three", "all four". */
export const allOf = (n: number) => (n === 2 ? "both" : `all ${WORDS[n] ?? n}`);
