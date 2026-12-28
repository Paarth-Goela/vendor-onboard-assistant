import type { Check, VendorAsk } from "./types";
import { ask, pass, person, waiting } from "./result";
import { clearer, current, read, readOnce, shortName } from "./papers";
import { ifscShapeOk, routingCheck, tidy } from "./formats";
import { namesBank } from "@/lib/data/banks";
import { refOf } from "@/lib/data/reference";

const looksWrong = (label: string): VendorAsk => ({
  text: `The ${label} on your bank paper does not look right. Please send a clearer copy or a bank letter.`,
  mention: [label],
});

/**
 * Check 11. India: the IFSC code is in our list and belongs to the bank named on the paper.
 * Our banks are made up, so their codes are in a small list of our own. A code that is not in it
 * cannot be checked, so it goes to a person. USA: the routing number passes its check digit.
 */
export const check11: Check = (input) => {
  const bank = current(input.papers, "bank");
  if (!bank) return waiting(11, "Waiting for the bank paper");
  const ifsc = read(bank, "ifsc");
  const routing = read(bank, "routing");
  const ref = refOf(input);

  if (ifsc.ok && !(routing.ok && input.answers.office === "USA")) {
    const code = tidy(ifsc.value);
    if (!ifscShapeOk(code)) {
      return ask(11, `${code} is not in the right format for an IFSC code`, [looksWrong("IFSC code")], readOnce(bank));
    }
    const listed = ref.ifsc[code];
    if (!listed) {
      return person(11, `${code} is not in our list of made-up bank codes, so we cannot check it`, { reread: readOnce(bank) });
    }
    const named = read(bank, "bank");
    if (!named.ok) return waiting(11, clearer(bank));
    if (!namesBank(named.value, listed.bank)) {
      return ask(
        11,
        `${code} belongs to ${listed.bank}, but the ${shortName(bank)} says ${named.value}`,
        [
          {
            text: "The IFSC code on your bank paper does not belong to the bank named on it. Please send a clearer copy or a bank letter.",
            mention: ["IFSC"],
          },
        ],
        readOnce(bank),
      );
    }
    return pass(11, `${code} belongs to ${listed.bank}`);
  }

  if (routing.ok) {
    const code = tidy(routing.value);
    const result = routingCheck(code);
    if (result !== "ok") {
      const sentence = result === "bad_shape" ? `Routing number ${code} is not nine digits` : `Routing number ${code} fails its check digit`;
      return ask(11, sentence, [looksWrong("routing number")], readOnce(bank));
    }
    const listed = ref.routing[code];
    if (!listed) return pass(11, "Routing number passes its check digit. It is not in our list of banks, so which bank it belongs to was not checked");
    const named = read(bank, "bank");
    if (!named.ok) return waiting(11, clearer(bank));
    if (!namesBank(named.value, listed)) {
      return ask(
        11,
        `Routing number ${code} belongs to ${listed}, but the ${shortName(bank)} says ${named.value}`,
        [{ text: "The routing number on your bank paper does not belong to the bank named on it. Please send a clearer copy or a bank letter.", mention: ["routing number"] }],
        readOnce(bank),
      );
    }
    return pass(11, `Routing number passes its check digit and belongs to ${listed}`);
  }

  return waiting(11, clearer(bank)); // no code could be read, and check 3 has asked for a clearer copy
};
