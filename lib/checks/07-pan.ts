import type { Check } from "./types";
import { ask, notNeeded, pass, waiting } from "./result";
import { gather, neededFor, readOnce } from "./papers";
import { tidy } from "./formats";

/** Check 7 (India). Characters 3 to 12 of the GSTIN are the PAN on the PAN card. */
export const check07: Check = (input) => {
  if (!input.answers.country) return waiting(7, "Waiting for the company's country");
  if (!neededFor(input).includes("gst")) return notNeeded(7, "Only for Indian companies");

  const g = gather(input, { pan: ["pan"], gst: ["gstin"] });
  if (g.wait) return waiting(7, g.wait);
  const pan = tidy(g.get("pan", "pan"));
  const inside = tidy(g.get("gst", "gstin")).slice(2, 12);
  if (inside === pan) return pass(7, `${pan} sits inside the GSTIN`);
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
};
