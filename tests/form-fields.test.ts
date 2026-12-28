import { describe, expect, it } from "vitest";
import { accountProblem, accountsDiffer, cleanEmail, cleanPhone, emailProblem, nameProblem, phoneProblem } from "@/lib/form-fields";
import { SAMPLES } from "@/lib/data/samples";

describe("bank account number", () => {
  it("passes every sample account, for its bank's country", () => {
    for (const v of SAMPLES) {
      const bankCountry = v.bank.code.startsWith("ZZ") ? "India" : "USA"; // IFSC codes are Indian, routing numbers American
      for (const acc of [v.bank.account, v.laterAccount].filter((x): x is string => Boolean(x)))
        expect(accountProblem(acc, bankCountry), `${v.name} ${acc}`).toBeNull();
    }
  });
  it("takes out spaces and dashes", () => {
    expect(accountProblem("5020 0048-113370", "India")).toBeNull();
  });
  it("refuses letters", () => {
    expect(accountProblem("50200O48113370", "India")).toMatch(/digits only/);
  });
  it("too few and too many digits, by country", () => {
    expect(accountProblem("12345678", "India")).toMatch(/8 digits.*at least 9/);
    expect(accountProblem("1".repeat(19), "India")).toMatch(/19 digits.*at most 18/);
    expect(accountProblem("123", "USA")).toMatch(/at least 4/);
    expect(accountProblem("1".repeat(18), "USA")).toMatch(/at most 17/);
    expect(accountProblem("1234", "USA")).toBeNull();
  });
  it("empty is not a problem yet, and no country means only the digits are checked", () => {
    expect(accountProblem("", "India")).toBeNull();
    expect(accountProblem("123", null)).toBeNull();
  });
  it("the two numbers must be the same, ignoring spaces", () => {
    expect(accountsDiffer("50200048113370", "5020 0048 113370")).toBeNull();
    expect(accountsDiffer("50200048113370", "50200048113371")).toMatch(/not the same/);
    expect(accountsDiffer("50200048113370", "")).toBeNull();
  });
});

describe("legal name", () => {
  it("passes every sample name", () => {
    for (const v of SAMPLES) if (v.name) expect(nameProblem(v.name), v.name).toBeNull();
  });
  it("refuses a name with no letters or with stray symbols", () => {
    expect(nameProblem("12345")).toMatch(/in letters/);
    expect(nameProblem("Kaveri Textiles <script>")).toMatch(/simple punctuation/);
    expect(nameProblem("Kaveri Textiles; drop table")).toMatch(/simple punctuation/);
    expect(nameProblem("")).toBeNull();
  });
});

describe("email", () => {
  it("good and bad addresses", () => {
    expect(cleanEmail(" Asha@Coromandel.example ")).toBe("asha@coromandel.example");
    expect(emailProblem("asha@coromandel.example")).toBeNull();
    expect(emailProblem("asha@coromandel")).toMatch(/does not look like an email/);
    expect(emailProblem("asha coromandel.example")).toMatch(/does not look like an email/);
    expect(cleanEmail("a@b.example, other@c.example")).toBeNull();
    expect(emailProblem("")).toBeNull();
  });
});

describe("phone", () => {
  it("Indian mobile: +91 and 10 digits starting 6 to 9", () => {
    expect(cleanPhone("+91 98765 43210")).toEqual({ phone: "+91 98765 43210" });
    expect(cleanPhone("+91-9876543210")).toEqual({ phone: "+91 98765 43210" });
    expect(phoneProblem("+91 98765 4321")).toMatch(/10 digits after \+91\. This one has 9/);
    expect(phoneProblem("+91 98765 432100")).toMatch(/This one has 11/);
    expect(phoneProblem("+91 58765 43210")).toMatch(/starts with 6, 7, 8 or 9/);
  });
  it("US: +1 and 10 digits, area code and exchange starting 2 to 9", () => {
    expect(cleanPhone("+1 (415) 555-0132")).toEqual({ phone: "+1 415 555 0132" });
    expect(phoneProblem("+1 415 555 013")).toMatch(/10 digits after \+1\. This one has 9/);
    expect(phoneProblem("+1 115 555 0132")).toMatch(/not a US number/);
    expect(phoneProblem("+1 415 155 0132")).toMatch(/not a US number/);
  });
  it("no country code, another country, or letters", () => {
    expect(phoneProblem("9876543210")).toMatch(/Start with the country code/);
    expect(phoneProblem("+44 20 7946 0958")).toMatch(/only work with those two/);
    expect(phoneProblem("+91 98765 abcde")).toMatch(/digits only/);
    expect(cleanPhone("")).toBeNull();
  });
});
