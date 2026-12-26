import type { Check, Kind, TextField } from "./types";
import { ask, pass, person, waiting } from "./result";
import { gather } from "./papers";
import { gstType, isForeignCompany, say, w9Type } from "./formats";

/**
 * Check 6. The company type chosen on the form is the type on the GST certificate (India) or the W-9 (USA).
 * A US company paid through its Indian branch: the branch's GST certificate should say "Foreign Company",
 * or a person looks. Words we do not know also go to a person.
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
  if (!meaning.allows.includes(companyType)) {
    return ask(6, `The form says ${say(companyType)}. The ${paper} says ${meaning.label}`, [
      {
        text: `You chose ${say(companyType)}, but your ${paper} says ${meaning.label}. Which is right?`,
        mention: [say(companyType), meaning.label],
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
  return pass(6, `${companyType} on the form and the ${country === "USA" ? "W-9" : "certificate"}`);
};
