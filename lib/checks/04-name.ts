import type { Check, VendorAsk } from "./types";
import { allOf, ask, list, pass, person, waiting } from "./result";
import { KIND_NAME, shortName } from "./papers";
import { coreName, nameScore, NEAR_NAME, normName } from "./formats";
import { nameFacts } from "./names";

/**
 * Check 4. The legal name is the same on the tax papers and the bank paper, ignoring capitals,
 * punctuation and short forms such as "Pvt Ltd". Only that passes.
 * A different name gets a score from 0 to 100 (nameScore). At 90 or above, a person compares the two, because it
 * may be a typing slip or a different company; the score never passes it. Below 90, the vendor is asked.
 * If the vendor explains a different name and sends proof, or says it is part of a group, a person decides.
 */
export const check04: Check = (input) => {
  const f = nameFacts(input);
  const said: string[] = [];
  const asks: VendorAsk[] = [];
  let forPerson: string | null = null;

  // The tax papers agree with each other. A branch is the same company, so the W-9 and the Indian papers agree too.
  if (new Set(f.taxNames.map((t) => normName(t.value))).size > 1) {
    const score = lowest(f.taxNames.map((t) => t.value));
    const says = f.taxNames.map((t) => `The ${KIND_NAME[t.kind]} says "${t.value}"`).join(". ");
    if (score >= NEAR_NAME) forPerson = `${says}. They are ${score}% alike but not the same, so a person compares them`;
    else said.push(`${says}. They are ${score}% alike`);
  }
  if (said.length) {
    asks.push({
      text: `The names on your ${list(f.taxNames.map((t) => KIND_NAME[t.kind]))} are not the same. Please check that every paper is your company's.`,
      mention: ["name"],
    });
  }

  // The bank account is in the legal name.
  if (f.bankMatches === false && f.bank && f.bankName && f.legal) {
    const bankSays = `The ${shortName(f.bank)} says "${f.bankName}"`;
    const taxSays = `The tax papers say "${f.legal}"`;
    if (f.legalFrom === "case") {
      // The tax papers have not come yet. Ask now anyway, so the vendor hears everything in one message.
      if (!f.group && !f.explained) {
        said.push(`${bankSays}. The case is for "${f.legal}"`);
        asks.push(bankLetter(f.legal, shortName(f.bank), f.bankName));
      }
    } else if (f.group) {
      forPerson = `${bankSays}. ${taxSays}. The vendor said it is part of a group, so a person decides`;
    } else if (f.explained && f.proof) {
      forPerson = `${bankSays}. ${taxSays}. The vendor explained why and sent proof, so a person decides`;
    } else if (f.explained) {
      said.push(`${bankSays}. The vendor explained the different name but has not sent proof`);
      asks.push({
        text: "Thank you for explaining the different name on your bank account. Please send a paper that proves it, such as a certificate of the name change.",
        mention: ["proof", "prove"],
      });
    } else if (f.bankNear) {
      forPerson = [forPerson, `${bankSays}. ${taxSays}. They are ${f.bankScore}% alike but not the same. It may be a typing slip or a different company, so a person compares them`]
        .filter(Boolean)
        .join(". ");
    } else {
      said.push(`${bankSays}. ${taxSays}${f.bankScore !== null ? `. They are ${f.bankScore}% alike` : ""}`);
      asks.push(bankLetter(f.legal, shortName(f.bank), f.bankName));
    }
  }

  // The legal name typed on the form agrees with the tax papers, ignoring words such as "Pvt Ltd" or "LLC".
  // A different name goes to a person: the vendor cannot change it in a reply, but a person can correct it on the Overview tab.
  const typed = input.typedName?.trim();
  // A sole proprietor's legal name is the owner's, so the trade or business name on the papers counts too.
  if (typed && f.legalFrom === "tax" && f.legal && !f.allowed.some((n) => coreName(n) === coreName(typed))) {
    const note = `The name typed on the form is "${typed}", but the tax papers say "${f.legal}". They are ${nameScore(typed, f.legal)}% alike. A person checks it, and can correct the name on the Overview tab`;
    forPerson = forPerson ? `${forPerson}. ${note}` : note;
  }

  if (asks.length) return ask(4, said.join(". "), asks);
  if (forPerson) return person(4, forPerson);
  const wait = f.bankWait ?? f.taxWait ?? (f.legalFrom !== "tax" ? "Waiting for the tax papers" : null);
  if (wait) return waiting(4, wait);
  return pass(4, `${f.legal} on ${allOf(f.taxNames.length + 1)}`);
};

/** The lowest score between any two of these names. */
function lowest(names: string[]): number {
  let low = 100;
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) low = Math.min(low, nameScore(names[i], names[j]));
  return low;
}

const bankLetter = (legal: string, paper: string, onPaper: string): VendorAsk => ({
  text: `A bank letter for the same account, in the name ${legal}. The ${paper} says "${onPaper}".`,
  mention: ["bank letter"],
});
