import type { Check, Kind, VendorAsk } from "./types";
import { allOf, ask, cap, pass, waiting } from "./result";
import {
  KIND_NAME,
  about,
  askName,
  current,
  fullName,
  mentionFor,
  neededFor,
  strayCountry,
  strayInReply,
  wrongInSlot,
} from "./papers";

/**
 * Check 2. Each paper is the one we asked for, from the company's country or the country of the office we pay.
 * We go by what a paper is, not by the box it was put in. The box only tells us what was meant to be there.
 */
export const check02: Check = (input) => {
  const { country, office } = input.answers;
  if (!country) return waiting(2, "Waiting for the company's country");
  const live = input.papers.filter((p) => !p.refused);
  if (!live.some((p) => p.first)) return waiting(2, live.length ? "Waiting for papers we can open" : "No papers yet");

  const said: string[] = [];
  const asks: VendorAsk[] = [];

  // All the tax papers come from a country the vendor did not choose.
  const stray = strayCountry(input);
  if (stray) {
    said.push(`The form says ${country}. The tax papers are from ${stray === "USA" ? "the USA" : "India"}`);
    asks.push({
      text: `These look like ${stray === "USA" ? "US" : "Indian"} documents. Did you mean to choose ${stray}?`,
      mention: [stray],
    });
  }

  // Something else was put in the box for a paper we still need.
  const missing: Kind[] = [];
  for (const kind of neededFor(input)) {
    if (current(input.papers, kind)) continue;
    if (stray && kind !== "bank") continue; // the country question comes first
    const wrong = wrongInSlot(input, kind);
    if (!wrong) {
      missing.push(kind);
      continue;
    }
    said.push(`${cap(about(wrong))} was sent instead of the ${KIND_NAME[kind]}`);
    asks.push({ text: `Your ${askName(kind, office)}. The file you sent is ${about(wrong)}.`, mention: mentionFor(kind) });
  }

  // A reply brought a paper we do not need, while something we need is still missing.
  for (const p of strayInReply(input, missing)) {
    const what = about(p);
    said.push(`The reply included ${what}, which is not a paper we need`);
    asks.push({ text: `One of the files in your reply is ${what}. We do not need it.`, mention: [what.replace(/^(a|an|the)\s/, "")] });
  }

  if (asks.length) return ask(2, said.join(". "), asks);

  const counted = neededFor(input)
    .map((k) => current(input.papers, k))
    .filter((p) => p !== null);
  if (!counted.length) return waiting(2, "Waiting for the papers we need");
  if (counted.some((p) => p.first?.docType === "w9") && counted.some((p) => p.first?.docType === "gst_certificate")) {
    return pass(2, "US and Indian papers, as expected for a branch");
  }
  if (counted.length === 1) return pass(2, `The ${fullName(counted[0])} is what we asked for`);
  return pass(2, `${cap(allOf(counted.length))} are what we asked for`);
};
