import type { Check } from "./types";
import { ask, notNeeded, pass, person, waiting } from "./result";
import { gather, neededFor, readOnce } from "./papers";
import { tidy } from "./formats";
import { codesForState } from "@/lib/data/gst-states";
import { refOf } from "@/lib/data/reference";

/** Check 8 (India). The GSTIN's first two digits are the code for the state named on the certificate. */
export const check08: Check = (input) => {
  if (!input.answers.country) return waiting(8, "Waiting for the company's country");
  if (!neededFor(input).includes("gst")) return notNeeded(8, "Only for Indian companies");

  const g = gather(input, { gst: ["gstin", "state"] });
  if (g.wait) return waiting(8, g.wait);
  const code = tidy(g.get("gst", "gstin")).slice(0, 2);
  const state = g.get("gst", "state");
  const states = refOf(input).states;
  const codes = codesForState(state, states);
  if (!codes) {
    return person(8, `We do not know the state "${state}" on the certificate, so a person checks it`, {
      reread: readOnce(g.papers.gst),
    });
  }
  if (codes.includes(code)) return pass(8, `Code ${code} is ${states[code]}, as on the certificate`);
  return ask(
    8,
    `Code ${code} is ${states[code] ?? "not a state code"}, but the certificate says ${state}`,
    [
      {
        text: "The state on your GST certificate does not match its GSTIN. Please send a clearer copy, or the certificate for this office.",
        mention: ["state"],
      },
    ],
    readOnce(g.papers.gst),
  );
};
