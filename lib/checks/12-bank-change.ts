import type { Check, Paper } from "./types";
import { pass, person, waiting } from "./result";
import { clearer, current, read, shortName } from "./papers";
import { ending, normId, tidy } from "./formats";

/** The bank code on a paper: its IFSC code or routing number. */
function bankCode(bank: Paper): string | null {
  const ifsc = read(bank, "ifsc");
  if (ifsc.ok) return normId(ifsc.value);
  const routing = read(bank, "routing");
  return routing.ok ? normId(routing.value) : null;
}

/**
 * Check 12. Once the first form is sent, the account number and bank code must not change.
 * The account must be one typed on the first form (or on its bank paper, if none was typed),
 * and the bank code must be the first one we saw. Any change goes to a person, even an honest
 * correction. If a person confirms the change with the trusted contact, we compare with the new account.
 */
export const check12: Check = (input) => {
  if (input.isFirstForm) return pass(12, "First form, so there is nothing to compare yet");

  const { baseline } = input;
  const first = [...new Set(baseline.accounts.map(normId).filter(Boolean))];
  const was = `${baseline.confirmedWith ? "Confirmed account" : "First form"} ends ${first.map(ending).join(" or ")}`;
  const changes: string[] = [];

  const typed = [...new Set([input.answers.account1, input.answers.account2].map(normId).filter(Boolean))];
  if (first.length) {
    for (const t of typed) if (!first.includes(t)) changes.push(`${was}. The vendor now says ${ending(t)}`);
  }

  const bank = current(input.papers, "bank");
  let unclear = false;
  if (bank) {
    const which = bank.round > 1 ? `New ${shortName(bank)}` : `The ${shortName(bank)}`;
    const acct = read(bank, "accountNumber");
    if (!acct.ok) unclear = true;
    else if (first.length && !first.includes(normId(acct.value))) changes.push(`${was}. ${which} ends ${ending(acct.value)}`);
    const code = bankCode(bank);
    if (code === null) unclear = true;
    else if (baseline.bankCode && code !== normId(baseline.bankCode)) {
      changes.push(`The first bank code was ${tidy(baseline.bankCode)}. ${which} says ${code}`);
    }
  }

  // A person confirms or refuses a change by calling the trusted contact, so it is never simply "accepted".
  if (changes.length) return person(12, changes.join(". "), { acceptable: false });
  if (!bank) return waiting(12, "Waiting for the bank paper");
  if (unclear) return waiting(12, clearer(bank));
  if (!first.length && !baseline.bankCode) return pass(12, "The first bank account we have seen, so there is nothing to compare yet");
  if (baseline.confirmedWith) return pass(12, `Changed. Confirmed by phone with ${baseline.confirmedWith}`);
  if (bank.round > 1) return pass(12, `New ${shortName(bank)}, same account`);
  return pass(12, "Same as in the first form");
};
