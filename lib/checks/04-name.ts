import type { Check, VendorAsk } from "./types";
import { allOf, ask, list, pass, person, waiting } from "./result";
import { KIND_NAME, shortName } from "./papers";
import { normName } from "./formats";
import { nameFacts } from "./names";

/**
 * Check 4. The legal name is the same on the tax papers and the bank paper, ignoring capitals,
 * punctuation and short forms such as "Pvt Ltd". There is no "close enough".
 * If the vendor explains a different name and sends proof, or says it is part of a group, a person decides.
 */
export const check04: Check = (input) => {
  const f = nameFacts(input);
  const said: string[] = [];
  const asks: VendorAsk[] = [];
  let forPerson: string | null = null;

  // The tax papers agree with each other. A branch is the same company, so the W-9 and the Indian papers agree too.
  if (new Set(f.taxNames.map((t) => normName(t.value))).size > 1) {
    said.push(f.taxNames.map((t) => `The ${KIND_NAME[t.kind]} says "${t.value}"`).join(". "));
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
    } else {
      said.push(`${bankSays}. ${taxSays}`);
      asks.push(bankLetter(f.legal, shortName(f.bank), f.bankName));
    }
  }

  if (asks.length) return ask(4, said.join(". "), asks);
  if (forPerson) return person(4, forPerson);
  const wait = f.bankWait ?? f.taxWait ?? (f.legalFrom !== "tax" ? "Waiting for the tax papers" : null);
  if (wait) return waiting(4, wait);
  return pass(4, `${f.legal} on ${allOf(f.taxNames.length + 1)}`);
};

const bankLetter = (legal: string, paper: string, onPaper: string): VendorAsk => ({
  text: `A bank letter for the same account, in the name ${legal}. The ${paper} says "${onPaper}".`,
  mention: ["bank letter"],
});
