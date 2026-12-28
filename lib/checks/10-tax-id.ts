import { refOf } from "@/lib/data/reference";
import type { Check, Kind, Paper, TextField, VendorAsk } from "./types";
import { ask, pass, waiting, person } from "./result";
import { clearer, current, neededFor, read, readOnce, waitFor, ssnInstead } from "./papers";
import { einOk, einPrefixOk, gstinCheck, panOk, tidy } from "./formats";

/**
 * Check 10. The tax ID is valid for the vendor's country.
 * India: the GSTIN has the right format and check digit, and the PAN has the right format.
 * USA: the EIN has the right format, and its first two digits are a prefix the IRS issues (list and source in formats.ts).
 */
export const check10: Check = (input) => {
  if (!input.answers.country) return waiting(10, "Waiting for the company's country");
  const need = neededFor(input);
  const indian = need.includes("gst");
  const us = need.includes("w9");

  const said: string[] = [];
  const asks: VendorAsk[] = [];
  const reread: string[] = [];
  const missing: Kind[] = [];
  let unclear: Paper | null = null;

  const look = (kind: Kind, field: TextField) => {
    const p = current(input.papers, kind);
    if (!p) {
      missing.push(kind);
      return null;
    }
    const v = read(p, field);
    if (!v.ok) {
      unclear ??= p;
      return null;
    }
    return { paper: p, value: tidy(v.value) };
  };
  const flag = (sentence: string, text: string, mention: string, paper: Paper) => {
    said.push(sentence);
    asks.push({ text, mention: [mention] });
    reread.push(...readOnce(paper));
  };

  if (indian) {
    const g = look("gst", "gstin");
    const result = g ? gstinCheck(g.value) : "ok";
    if (g && result === "ok" && !refOf(input).states[g.value.slice(0, 2)]) {
      // Right shape and check digit, but the first two digits are not a GST state or territory code.
      flag(
        `The GSTIN ${g.value} starts with ${g.value.slice(0, 2)}, which is not a GST state code`,
        "The GSTIN on your GST certificate does not look right. Please send a clearer copy, or check that it is the right certificate.",
        "GSTIN",
        g.paper,
      );
    } else if (g && result !== "ok") {
      flag(
        result === "bad_shape" ? `The GSTIN ${g.value} is not in the right format` : `The GSTIN ${g.value} fails its check digit`,
        "The GSTIN on your GST certificate does not look right. Please send a clearer copy, or check that it is the right certificate.",
        "GSTIN",
        g.paper,
      );
    }
    const p = look("pan", "pan");
    if (p && !panOk(p.value)) {
      flag(
        `The PAN ${p.value} is not five letters, four digits and a letter`,
        "The PAN on your PAN card does not look right. Please send a clearer copy.",
        "PAN",
        p.paper,
      );
    }
  }
  let ssn = false;
  if (us && ssnInstead(current(input.papers, "w9"))) ssn = true;
  if (us && !ssn) {
    const e = look("w9", "ein");
    if (e && !einOk(e.value)) {
      flag(
        `The EIN ${e.value} is not two digits, a dash and seven digits`,
        "The EIN on your W-9 does not look right. It should be two digits, a dash and seven digits. Please check it.",
        "EIN",
        e.paper,
      );
    } else if (e && !einPrefixOk(e.value)) {
      flag(
        `The EIN ${e.value} starts with ${e.value.slice(0, 2)}, which is not a prefix the IRS issues`,
        "The EIN on your W-9 does not look right. Please check the number on your W-9.",
        "EIN",
        e.paper,
      );
    }
  }

  if (asks.length) return ask(10, said.join(". "), asks, reread);
  if (ssn) {
    return person(10, "The W-9 is for an individual or sole proprietor and shows no EIN. They may use a Social Security number, which we do not read or keep. A person checks it");
  }
  if (missing.length) return waiting(10, waitFor(missing));
  if (unclear) return waiting(10, clearer(unclear));
  if (indian && us) return pass(10, "EIN has the right format and an IRS prefix. GSTIN has the right format and check digit");
  if (us) return pass(10, "EIN has the right format and a prefix the IRS issues, which is all we can check");
  return pass(10, "GSTIN has the right format and check digit. PAN has the right format");
};
