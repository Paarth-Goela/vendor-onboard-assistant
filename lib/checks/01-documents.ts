import type { Check, Kind } from "./types";
import { ask, cap, list, pass, waiting } from "./result";
import { KIND_NAME, askName, current, fullName, mentionFor, neededFor, strayCountry, unopened, wrongInSlot } from "./papers";

/**
 * Check 1. Every paper needed for the vendor's countries is there.
 * India: PAN card, GST certificate, cheque or bank letter. USA: W-9, check or bank letter.
 * A US company paid through India sends the W-9 and the Indian papers.
 * If something else was put in a paper's box, checks 2 and 3 ask about it, so it is not listed here twice.
 */
export const check01: Check = (input) => {
  const { country, office } = input.answers;
  if (!country) {
    return ask(1, "The form does not say which country the company is in", [
      { text: "Which country is your company in?", mention: ["country"] },
    ]);
  }

  const countryQuestion = strayCountry(input) !== null;
  const unopenedBoxes = new Set(unopened(input).map((p) => p.slot));
  const missing: Kind[] = [];
  const elsewhere: Kind[] = [];

  for (const kind of neededFor(input)) {
    if (current(input.papers, kind)) continue;
    const askedAbout =
      (countryQuestion && kind !== "bank") || wrongInSlot(input, kind) !== null || unopenedBoxes.has(kind);
    (askedAbout ? elsewhere : missing).push(kind);
  }

  if (missing.length) {
    const names = list(missing.map((k) => KIND_NAME[k]));
    return ask(
      1,
      `The ${names} ${missing.length === 1 ? "is" : "are"} missing`,
      missing.map((k) => ({ text: `Your ${askName(k, office)}. It was not attached.`, mention: mentionFor(k) })),
    );
  }
  if (elsewhere.length) {
    return waiting(1, countryQuestion ? "Waiting to hear which country is right" : `Waiting for the ${list(elsewhere.map((k) => KIND_NAME[k]))}`);
  }
  return pass(1, cap(list(neededFor(input).map((k) => fullName(current(input.papers, k)!)))));
};
