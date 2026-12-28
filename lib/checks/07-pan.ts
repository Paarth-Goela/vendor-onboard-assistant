import type { Check } from "./types";
import { ask, notNeeded, pass, person, waiting } from "./result";
import { gather, neededFor, readOnce } from "./papers";
import { nameInitial, tidy } from "./formats";

/**
 * Check 7 (India). Characters 3 to 12 of the GSTIN are the PAN on the PAN card.
 * Then the PAN's 5th letter is the first letter of the legal name on the PAN card, ignoring a leading "The".
 * That second part is skipped for a sole proprietor, whose 5th letter is the owner's surname, which we do not ask for.
 * Rule and source in formats.ts. A different 5th letter goes to a person, who can accept it with a reason,
 * because the vendor cannot change their PAN.
 */
export const check07: Check = (input) => {
  if (!input.answers.country) return waiting(7, "Waiting for the company's country");
  if (!neededFor(input).includes("gst")) return notNeeded(7, "Only for Indian companies");

  const g = gather(input, { pan: ["pan", "name"], gst: ["gstin"] });
  if (g.wait) return waiting(7, g.wait);
  const pan = tidy(g.get("pan", "pan"));
  const inside = tidy(g.get("gst", "gstin")).slice(2, 12);
  if (inside !== pan) {
    return ask(
      7,
      `The GSTIN holds ${inside || "no PAN"}, but the PAN card says ${pan}`,
      [
        {
          text: "The PAN on your PAN card is not the one inside the GSTIN on your GST certificate. Please check that both papers are your company's.",
          mention: ["PAN"],
        },
      ],
      readOnce(g.papers.pan, g.papers.gst),
    );
  }

  const soleOwner = input.answers.companyType === "Sole proprietor" || pan[3] === "P";
  if (soleOwner) return pass(7, `${pan} sits inside the GSTIN. Its 5th letter is the owner's surname, which we do not check`);

  const name = g.get("pan", "name");
  const initial = nameInitial(name);
  if (pan[4] !== initial) {
    return person(7, `${pan} sits inside the GSTIN, but its 5th letter ${pan[4]} is not ${initial || "the first letter"} from "${name}". A person decides`, {
      acceptable: true,
      reread: readOnce(g.papers.pan),
    });
  }
  return pass(7, `${pan} sits inside the GSTIN, and its 5th letter ${initial} starts "${name}"`);
};
