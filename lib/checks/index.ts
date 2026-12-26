import type { Check, CheckInput, CheckResult } from "./types";
import { check01 } from "./01-documents";
import { check02 } from "./02-types";
import { check03 } from "./03-readable";
import { check04 } from "./04-name";
import { check05 } from "./05-account";
import { check06 } from "./06-company-type";
import { check07 } from "./07-pan";
import { check08 } from "./08-state";
import { check09 } from "./09-bank-country";
import { check10 } from "./10-tax-id";
import { check11 } from "./11-bank-code";
import { check12 } from "./12-bank-change";
import { check13 } from "./13-duplicate";
import { check14 } from "./14-own-account";

export type * from "./types";
export { GROUPS, TITLES } from "./result";
export { needed, taxIds } from "./papers";

/** The fourteen checks, in order. A run saves each result as it finishes. */
export const CHECKS: Check[] = [
  check01, check02, check03, check04, check05, check06, check07,
  check08, check09, check10, check11, check12, check13, check14,
];

/** Run all fourteen. Each check sees the ones before it (check 14 waits on check 4). */
export function runChecks(input: CheckInput): CheckResult[] {
  const results: CheckResult[] = [];
  for (const check of CHECKS) results.push(check(input, results));
  return results;
}

/**
 * Papers to read a second time before anything is flagged: a number failed check 7, 8, 10 or 11
 * on a paper we have read only once.
 */
export function papersToReread(results: CheckResult[]): string[] {
  const ids = results.filter((r) => [7, 8, 10, 11].includes(r.n) && r.result !== "pass").flatMap((r) => r.reread);
  return [...new Set(ids)];
}

export type Next = "person" | "vendor" | "ready";

/**
 * What happens next, in this order. Any red, or anything we could not check, goes to a person.
 * Any amber goes to the vendor. Everything passed means ready for a person to approve.
 * `accepted` holds the checks a person has accepted with a reason.
 */
export function whatNext(results: CheckResult[], accepted: ReadonlySet<number> = new Set()): Next {
  const open = (r: CheckResult) => r.result === "person" && !(r.acceptable && accepted.has(r.n));
  if (results.some(open)) return "person";
  if (results.some((r) => r.result === "ask")) return "vendor";
  if (results.some((r) => r.result === "waiting")) return "person"; // nobody was asked for it, so a person looks
  return "ready";
}
