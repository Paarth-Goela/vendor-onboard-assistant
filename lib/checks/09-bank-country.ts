import type { Check, Country, Paper } from "./types";
import { ask, pass, person, waiting } from "./result";
import { clearer, current, read, shortName } from "./papers";
import { bankNamed } from "@/lib/data/banks";
import { refOf, type Reference } from "@/lib/data/reference";

const inWords = (c: Country) => (c === "USA" ? "the USA" : "India");

/**
 * Check 9. The bank is in the country of the office we are paying.
 * A US company paid through its Indian branch passes when the bank is in India.
 * Any other mix of countries goes to a person.
 */
export const check09: Check = (input) => {
  const { country, office } = input.answers;
  if (!office) {
    return ask(9, "The form does not say which office we will pay", [
      { text: "Which office will we pay, the one in India or the one in the USA?", mention: ["office"] },
    ]);
  }
  const bank = current(input.papers, "bank");
  if (!bank) return waiting(9, "Waiting for the bank paper");
  const where = bankCountry(bank, refOf(input));
  if (where === "unclear") return waiting(9, clearer(bank));
  if (where === "unknown") return person(9, `We cannot tell which country the bank on the ${shortName(bank)} is in, so a person checks it`);

  if (where !== office) {
    return ask(9, `The bank is in ${inWords(where)}. The office we are paying is in ${inWords(office)}`, [
      {
        text: `Your bank account is in ${inWords(where)}, but you told us we are paying your ${office === "USA" ? "US" : "Indian"} office. Can you tell us why?`,
        mention: ["bank"],
      },
    ]);
  }
  if (country === "India" && office === "USA") return person(9, "An Indian company paid through a US office. A person decides");
  if (country === "USA" && office === "India") return pass(9, "India on both. We are paying the company's office in India");
  return pass(9, `${where} on both`);
};

/** An IFSC code means India and a routing number means the USA. Otherwise our list of banks decides. */
function bankCountry(bank: Paper, ref: Reference): Country | "unclear" | "unknown" {
  const ifsc = read(bank, "ifsc");
  const routing = read(bank, "routing");
  if (ifsc.ok && !routing.ok) return "India";
  if (routing.ok && !ifsc.ok) return "USA";
  const name = read(bank, "bank");
  const listed = name.ok ? bankNamed(name.value, ref.banks) : null;
  if (listed) return listed.country;
  if (!ifsc.ok && !routing.ok) return "unclear"; // check 3 has asked for the bank code
  return "unknown";
}
