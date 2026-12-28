import type { Check, CheckInput, Kind, TextField } from "./types";
import { ask, pass, person, waiting } from "./result";
import { current, gather, read } from "./papers";
import { gstType, isForeignCompany, panHolder, panOk, say, tidy, w9Type } from "./formats";

/**
 * The PAN for the 4th-letter rule: the PAN card's, or the one inside the GSTIN if the card is not
 * there or cannot be read. Check 7 compares the two, so either is fine here. null if neither is readable.
 */
function panFor(input: CheckInput): string | null {
  for (const [kind, field] of [["pan", "pan"], ["gst", "gstin"]] as const) {
    const p = current(input.papers, kind);
    const v = p ? read(p, field) : null;
    if (v?.ok) {
      const pan = kind === "pan" ? tidy(v.value) : tidy(v.value).slice(2, 12);
      if (panOk(pan)) return pan;
    }
  }
  return null;
}

/**
 * Check 6. The company type chosen on the form is the type on the GST certificate (India) or the W-9 (USA).
 * A US company paid through its Indian branch: the branch's GST certificate should say "Foreign Company",
 * or a person looks. Words we do not know also go to a person.
 * For an Indian company, the PAN's 4th letter must also fit the type: C company, F firm or LLP, P person.
 */
export const check06: Check = (input) => {
  const { country, office, companyType } = input.answers;
  if (!country) return waiting(6, "Waiting for the company's country");
  if (!companyType) {
    return ask(6, "No company type was chosen on the form", [
      { text: "Your type of company. It was not chosen on the form.", mention: ["type of company", "company type"] },
    ]);
  }

  const home: Kind = country === "USA" ? "w9" : "gst";
  const field: TextField = country === "USA" ? "taxType" : "businessType";
  const paper = country === "USA" ? "W-9" : "GST certificate";
  const wants: Partial<Record<Kind, TextField[]>> = {};
  wants[home] = [field];
  const g = gather(input, wants);
  if (g.wait) return waiting(6, g.wait);

  const words = g.get(home, field);
  const meaning = country === "USA" ? w9Type(words) : gstType(words);
  if (!meaning) return person(6, `The ${paper} says "${words}", which is not one of the form's options, so a person decides`);
  // Indian companies only: the PAN's 4th letter must fit the type chosen (rule and source in formats.ts).
  const pan = country === "India" ? panFor(input) : null;
  const holder = pan ? panHolder(pan, companyType) : null;
  if (country === "India" && !pan) return waiting(6, "Waiting for a PAN we can read, on the PAN card or inside the GSTIN");

  if (!meaning.allows.includes(companyType)) {
    const also = holder && !holder.fits ? `, and the PAN's 4th letter ${holder.letter} means ${holder.label}` : "";
    return ask(6, `The form says ${say(companyType)}. The ${paper} says ${meaning.label}${also}`, [
      {
        text: `You chose ${say(companyType)}, but your ${paper} says ${meaning.label}. Which is right?`,
        mention: [say(companyType), meaning.label],
      },
    ]);
  }

  if (holder && !holder.fits) {
    return ask(6, `The form says ${say(companyType)}, but the PAN's 4th letter ${holder.letter} means ${holder.label}`, [
      {
        text: `You chose ${say(companyType)}, but your PAN shows a different type of holder. Which type of company is right?`,
        mention: [say(companyType), "type of company"],
      },
    ]);
  }

  if (country === "USA" && office === "India") {
    const b = gather(input, { gst: ["businessType"] });
    if (b.wait) return waiting(6, b.wait);
    const branch = b.get("gst", "businessType");
    if (!isForeignCompany(branch)) {
      const label = gstType(branch)?.label ?? `"${branch}"`;
      return person(6, `A US company paid through India, but the GST certificate says ${label}, not foreign company. A person decides`);
    }
    return pass(6, `${companyType} in the USA, foreign company in India`);
  }
  if (holder) return pass(6, `${companyType} on the form and the certificate, and the PAN's 4th letter ${holder.letter} fits`);
  return pass(6, `${companyType} on the form and the W-9`);
};
