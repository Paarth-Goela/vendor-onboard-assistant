import type { Check } from "./types";
import { ask, pass, waiting } from "./result";
import { fullName, gather, shortName } from "./papers";
import { ending, normId } from "./formats";

/**
 * Check 5. Both account numbers typed on the form are the number on the bank paper.
 * The message says the number does not match, but never shows the right one.
 */
export const check05: Check = (input) => {
  const typed = [input.answers.account1, input.answers.account2].map(normId).filter(Boolean);
  if (!typed.length) {
    return ask(5, "No account number was typed", [
      { text: "Your bank account number. It was not filled in.", mention: ["account number"] },
    ]);
  }
  if (new Set(typed).size > 1) {
    return ask(5, "The two numbers typed on the form are different", [
      { text: "The two account numbers you typed are different. Which one is right?", mention: ["account number"] },
    ]);
  }

  const g = gather(input, { bank: ["accountNumber"] });
  if (g.wait) return waiting(5, g.wait);
  const bank = g.papers.bank!;
  if (normId(g.get("bank", "accountNumber")) !== typed[0]) {
    return ask(5, `The number typed is not the one on the ${shortName(bank)}`, [
      { text: `The account number you typed is not the one on your ${fullName(bank)}. Please check it.`, mention: ["account number"] },
    ]);
  }
  return pass(5, `The form and the ${shortName(bank)} both end ${ending(typed[0])}`);
};
