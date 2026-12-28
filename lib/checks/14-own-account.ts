import type { Check } from "./types";
import { pass, person, waiting } from "./result";
import { sameName } from "./formats";
import { nameFacts } from "./names";

/**
 * Check 14. The bank account is in the vendor's own name, not another company in its group.
 * Each company in a group signs up as its own vendor. If the account is in the parent's or a sister
 * company's name, a person decides. If the vendor never mentioned a group, check 4 asks about the
 * different name first, and this check waits for the answer.
 */
export const check14: Check = (input, earlier) => {
  const f = nameFacts(input);
  if (f.bankWait) return waiting(14, f.bankWait);
  if (earlier.find((r) => r.n === 4)?.result === "ask") return waiting(14, "Waiting for the name on the bank account");
  if (f.legalFrom !== "tax" || f.bankMatches === null) return waiting(14, f.taxWait ?? "Waiting for the tax papers");
  if (f.bankMatches) return f.taxWait ? waiting(14, f.taxWait) : pass(14, "In the vendor's own name");

  const name = f.bankName ?? "";
  if (f.group) {
    const parent = input.answers.parentName?.trim();
    if (parent && sameName(parent, name)) {
      return person(14, `The bank account is in the parent company's name, "${name}". A person decides`);
    }
    return person(14, `The bank account is in the name "${name}". The vendor said it is part of a group${parent ? ` with parent "${parent}"` : ""}. A person decides`);
  }
  if (f.bankNear) {
    return person(14, `The bank account is in the name "${name}", ${f.bankScore}% alike to the legal name but not the same. A person decides if it is the vendor's own`);
  }
  if (f.explained && f.proof) {
    return person(14, `The bank account is in the name "${name}". The vendor explained why and sent proof. A person decides if it is the vendor's own`);
  }
  return waiting(14, "Waiting for the name on the bank account");
};
