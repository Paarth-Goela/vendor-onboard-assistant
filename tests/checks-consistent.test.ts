import { describe, expect, it } from "vitest";
import { gstinCheckChar, nameScore, NEAR_NAME } from "@/lib/checks/formats";
import { check, inputFor, otherPaper, paper, sample } from "./helpers";

const cor = sample("coromandel");
const harbor = sample("harbor-lane");
const saffron = sample("saffron");
const meridian = sample("meridian");
const blue = sample("bluepeak");

describe("Name score (plain code, used by check 4)", () => {
  it("is 100 when the names are the same after tidying", () => {
    expect(nameScore("ABC Private Limited", "abc pvt. ltd.")).toBe(100);
  });
  it("is high for a small spelling difference", () => {
    expect(nameScore("ABC Technologies Pvt Ltd", "ABC Technology Pvt Ltd")).toBeGreaterThanOrEqual(NEAR_NAME);
  });
  it("is low for a different company", () => {
    expect(nameScore("ABC Industries", "XYZ Industries")).toBeLessThan(NEAR_NAME);
    expect(nameScore("Saffron Home", "Saffron Home Foods Pvt Ltd")).toBeLessThan(NEAR_NAME);
  });
  it("handles empty names", () => {
    expect(nameScore("", "")).toBe(100);
    expect(nameScore("", "ABC")).toBe(0);
  });
});

describe("Check 4. The legal name agrees", () => {
  it("passes when the name is the same on all three papers", () => {
    const r = check(inputFor(cor), 4);
    expect(r.result).toBe("pass");
    expect(r.sentence).toBe("Coromandel Tiles Pvt Ltd on all three");
  });

  it("ignores capitals, punctuation and short forms", () => {
    const cheque = paper(cor, "cancelled_cheque", { change: { accountName: "COROMANDEL TILES PRIVATE LIMITED." } });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 4).result).toBe("pass");
  });

  it("fails when the cheque shows a brand name, and asks for a bank letter for the same account", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Home" } });
    const r = check(inputFor(saffron, { papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque] }), 4);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe('The cheque says "Saffron Home". The tax papers say "Saffron Home Foods Pvt Ltd". They are 35% alike');
    expect(r.asks[0].text).toBe(
      'A bank letter for the same account, in the name Saffron Home Foods Pvt Ltd. The cheque says "Saffron Home".',
    );
  });

  it("never passes a near match: a name one letter off goes to a person, with the score", () => {
    const cheque = paper(cor, "cancelled_cheque", { change: { accountName: "Coromandel Tile Pvt Ltd" } });
    const input = inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] });
    const r = check(input, 4);
    expect(r.result).toBe("person");
    expect(r.acceptable).toBe(true);
    expect(r.sentence).toContain("96% alike but not the same");
    // Check 14 does not wait forever, or Approve would stay locked: a person decides there too.
    const r14 = check(input, 14);
    expect(r14.result).toBe("person");
    expect(r14.sentence).toContain("96% alike");
  });

  it("a clearly different name still asks the vendor, and shows the score to our team", () => {
    const cheque = paper(cor, "cancelled_cheque", { change: { accountName: "Konark Ceramics Pvt Ltd" } });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 4);
    expect(r.result).toBe("ask");
    expect(r.sentence).toMatch(/They are \d+% alike$/);
    expect(r.asks[0].text).not.toMatch(/%/); // the vendor never sees the score
  });

  it("near names on two tax papers go to a person", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.name = "Coromandal Tiles Pvt Ltd") });
    const r = check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 4);
    expect(r.result).toBe("person");
    expect(r.sentence).toContain("alike but not the same");
  });

  it("fails when the PAN card and GST certificate give different names", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.name = "Coromandel Ceramics Pvt Ltd") });
    const r = check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 4);
    expect(r.result).toBe("ask");
    expect(r.asks[0].text).toContain("are not the same");
  });

  it("asks at once when the tax papers are missing, so the vendor hears everything in one message", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Home" } });
    const r = check(inputFor(saffron, { papers: [cheque] }), 4);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe('The cheque says "Saffron Home". The case is for "Saffron Home Foods Pvt Ltd"');
  });

  it("missing: waits for the tax papers when the bank name looks right", () => {
    const r = check(inputFor(cor, { papers: [paper(cor, "cancelled_cheque")] }), 4);
    expect(r.result).toBe("waiting");
    expect(r.sentence).toBe("Waiting for the tax papers");
  });

  it("unknown: waits for a clearer copy when the account name cannot be read", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.accountName = null) });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 4);
    expect(r.result).toBe("waiting");
    expect(r.sentence).toBe("Waiting for a clearer copy of the cheque");
  });

  it("goes to a person when the vendor explains the different name and sends proof", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Foods Pvt Ltd" } });
    const proof = otherPaper("A certificate of change of name", { round: 2 });
    const papers = [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque, proof];
    const answers = { nameReason: "We were renamed last year", nameReasonRound: 2 };
    const r = check(inputFor(saffron, { papers, answers, isFirstForm: false }), 4);
    expect(r.result).toBe("person");
    expect(r.acceptable).toBe(true);
  });

  it("asks for proof when the vendor explains but sends none", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Foods Pvt Ltd" } });
    const answers = { nameReason: "We were renamed last year", nameReasonRound: 2 };
    const r = check(inputFor(saffron, { papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque], answers }), 4);
    expect(r.result).toBe("ask");
    expect(r.asks[0].text).toContain("proves it");
  });

  it("goes to a person when the vendor said it is part of a group", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Group Holdings Pvt Ltd" } });
    const answers = { group: true, parentName: "Saffron Group Holdings Pvt Ltd" };
    const r = check(inputFor(saffron, { papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque], answers }), 4);
    expect(r.result).toBe("person");
  });

  it("lets a sole proprietor bank in the business name shown on the GST certificate", () => {
    const owner = "Ravi Kumar";
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.name = owner) });
    const gst = paper(cor, "gst_certificate", {
      edit: (r) => Object.assign(r.fields, { legalName: owner, tradeName: "Kumar Traders", businessType: "Proprietorship" }),
    });
    const cheque = paper(cor, "cancelled_cheque", { change: { accountName: "Kumar Traders" } });
    // The vendor types the name they trade under, or their own: both are on the certificate.
    for (const typedName of ["Kumar Traders", owner]) {
      expect(check(inputFor(cor, { papers: [pan, gst, cheque], typedName, answers: { companyType: "Sole proprietor" } }), 4).result).toBe("pass");
    }
  });

  it("lets a US company with one owner bank in the business name on its W-9", () => {
    const w9 = paper(harbor, "w9", {
      edit: (r) => Object.assign(r.fields, { name: "Owen Barrett", businessName: "Harbor Lane Studio LLC", taxType: "Individual/sole proprietor" }),
    });
    expect(check(inputFor(harbor, { papers: [w9, paper(harbor, "voided_check")] }), 4).result).toBe("pass");
  });
});

describe("Check 4. The name typed on the form agrees with the tax papers", () => {
  it("passes when only the company-type words differ", () => {
    for (const typed of ["Coromandel Tiles", "COROMANDEL TILES PRIVATE LIMITED", "The Coromandel Tiles Pvt. Ltd."]) {
      expect(check(inputFor(cor, { typedName: typed }), 4).result).toBe("pass");
    }
  });
  it("goes to a person when the typed name is another company's, with the score", () => {
    const r = check(inputFor(cor, { typedName: "Kaveri Textiles Pvt Ltd" }), 4);
    expect(r.result).toBe("person");
    expect(r.acceptable).toBe(true);
    expect(r.sentence).toMatch(/^The name typed on the form is "Kaveri Textiles Pvt Ltd", but the tax papers say "Coromandel Tiles Pvt Ltd". They are \d+% alike/);
  });
  it("goes to a person on a one-letter slip too: the score never passes a name", () => {
    expect(check(inputFor(cor, { typedName: "Coromandal Tiles Pvt Ltd" }), 4).result).toBe("person");
  });
  it("missing: no typed name, nothing to compare", () => {
    expect(check(inputFor(cor, { typedName: null }), 4).result).toBe("pass");
  });
  it("waits for the tax papers before comparing", () => {
    const r = check(inputFor(cor, { typedName: "Kaveri Textiles Pvt Ltd", papers: [paper(cor, "cancelled_cheque")] }), 4);
    expect(r.result).not.toBe("person");
  });
  it("an ask to the vendor still comes first", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Home" } });
    const r = check(inputFor(saffron, { typedName: "Other Name Pvt Ltd", papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque] }), 4);
    expect(r.result).toBe("ask");
  });
});

describe("Check 5. The account number has the right shape", () => {
  const typed = (n: string) => ({ answers: { account1: n, account2: n } });
  it("passes the sample numbers: 14 digits in India, 12 in the USA", () => {
    expect(check(inputFor(cor), 5).result).toBe("pass");
    expect(check(inputFor(harbor), 5).result).toBe("pass");
  });
  it("asks when the number has letters, and never shows it", () => {
    const r = check(inputFor(cor, typed("5020AB48113370")), 5);
    expect(r.result).toBe("ask");
    expect(r.sentence).toContain("has letters or other signs");
    expect(r.asks[0].text).toBe("The account number you typed does not look like a bank account number. It should be only digits, 9 to 18 long for a bank in India. Please check it.");
  });
  it("asks when it is too short or too long for the bank's country", () => {
    expect(check(inputFor(cor, typed("12345678")), 5).sentence).toContain("is 8 digits");
    // A US bank has no length rule: US banks use many lengths. A long number only has to match the bank paper.
    expect(check(inputFor(harbor, typed("123456789012345678")), 5).sentence).toBe("The number typed is not the one on the check");
  });
  it("ignores spaces and dashes, as people type them", () => {
    expect(check(inputFor(cor, typed("5020 0048 1133 70")), 5).result).toBe("pass");
  });
  it("unknown country: a wide range, so nothing passes or fails because of it", () => {
    const r = check(inputFor(cor, { answers: { account1: "12", account2: "12", office: null, country: null } }), 5);
    expect(r.result).toBe("ask");
  });
});

describe("Check 5. The account number agrees", () => {
  it("passes when both typed numbers are on the cheque", () => {
    const r = check(inputFor(cor), 5);
    expect(r.result).toBe("pass");
    expect(r.sentence).toBe("The form and the cheque both end 3370");
  });

  it("fails when the typed number is not on the bank paper, and never shows the right one", () => {
    const r = check(inputFor(cor, { answers: { account1: "50200048113371", account2: "50200048113371" } }), 5);
    expect(r.result).toBe("ask");
    expect(r.asks[0].text).toBe("The account number you typed is not the one on your cancelled cheque. Please check it.");
    expect(r.asks[0].text).not.toMatch(/\d/);
  });

  it("fails when the two typed numbers differ", () => {
    const r = check(inputFor(cor, { answers: { account2: "50200048113371" } }), 5);
    expect(r.result).toBe("ask");
    expect(r.asks[0].text).toBe("The two account numbers you typed are different. Which one is right?");
  });

  it("missing: asks when no account number was typed", () => {
    const r = check(inputFor(cor, { answers: { account1: null, account2: "" } }), 5);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("No account number was typed");
  });

  it("missing: waits for the bank paper", () => {
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate")] }), 5);
    expect(r.result).toBe("waiting");
  });

  it("unknown: waits when the number on the paper cannot be read", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.accountNumber = null) });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 5).result).toBe("waiting");
  });
});

describe("Check 6. The company type agrees", () => {
  it("passes when the form and the paper agree", () => {
    expect(check(inputFor(cor), 6).sentence).toBe("Private limited on the form and the certificate, and the PAN's 4th letter C fits");
    expect(check(inputFor(harbor), 6).sentence).toBe("LLC on the form and the W-9");
  });

  it("fails when the form says sole proprietor and the certificate says private limited (case 2)", () => {
    const r = check(inputFor(meridian), 6);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("The form says sole proprietor. The GST certificate says private limited, and the PAN's 4th letter C means a company");
    expect(r.asks[0].text).toBe("You chose sole proprietor, but your GST certificate says private limited. Which is right?");
  });

  it("PAN 4th letter: every Indian sample's PAN fits its company type", () => {
    for (const key of ["coromandel", "saffron", "nilgiri", "kaveri", "malwa"]) {
      expect(check(inputFor(sample(key)), 6).result).toBe("pass");
    }
  });

  it("PAN 4th letter: asks which type is right when it does not fit, without showing the PAN", () => {
    // An LLP on the form and the certificate, but the PAN's 4th letter C says a company
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.businessType = "Limited Liability Partnership") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")], answers: { companyType: "LLP" } }), 6);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("The form says LLP, but the PAN's 4th letter C means a company");
    expect(r.asks[0].text).not.toContain("AAECC");
  });

  it("PAN 4th letter: F fits a partnership, P fits a sole proprietor", () => {
    const gstinFor = (pan: string) => {
      const first14 = `37${pan}1Z`;
      return first14 + gstinCheckChar(first14);
    };
    for (const [pan, type, words] of [
      ["AAEFC6142P", "Partnership", "Partnership"],
      ["AAEPC6142P", "Sole proprietor", "Proprietorship"],
    ] as const) {
      const papers = [
        paper(cor, "pan_card", { edit: (r) => (r.fields.pan = pan) }),
        paper(cor, "gst_certificate", { edit: (r) => ((r.fields.gstin = gstinFor(pan)), (r.fields.businessType = words)) }),
        paper(cor, "cancelled_cheque"),
      ];
      expect(check(inputFor(cor, { papers, answers: { companyType: type } }), 6).result).toBe("pass");
    }
  });

  it("PAN 4th letter: case 2 names the PAN too, in one ask", () => {
    const r = check(inputFor(meridian), 6);
    expect(r.asks).toHaveLength(1);
    expect(r.sentence).toContain("PAN's 4th letter C means a company");
  });

  it("lets an LLC with one owner tick individual on its W-9", () => {
    const w9 = paper(harbor, "w9", { edit: (r) => (r.fields.taxType = "Individual/sole proprietor") });
    expect(check(inputFor(harbor, { papers: [w9, paper(harbor, "voided_check")] }), 6).result).toBe("pass");
  });

  it("a US company paid through India passes when its GST certificate says Foreign Company", () => {
    const papers = [paper(blue, "w9"), paper(blue, "pan_card"), paper(blue, "gst_certificate"), paper(blue, "bank_letter")];
    expect(check(inputFor(blue, { papers, answers: { office: "India" } }), 6).sentence).toBe("Corporation in the USA, foreign company in India");
  });

  it("goes to a person when a US company's Indian certificate says anything else", () => {
    const gst = paper(blue, "gst_certificate", { edit: (r) => (r.fields.businessType = "Private Limited Company") });
    const papers = [paper(blue, "w9"), paper(blue, "pan_card"), gst, paper(blue, "bank_letter")];
    expect(check(inputFor(blue, { papers, answers: { office: "India" } }), 6).result).toBe("person");
  });

  it("unknown: words we do not know go to a person", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.businessType = "Society/ Club/ Trust/ AOP") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")] }), 6);
    expect(r.result).toBe("person");
  });

  it("missing: asks when no company type was chosen, and waits for the certificate", () => {
    expect(check(inputFor(cor, { answers: { companyType: null } }), 6).result).toBe("ask");
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "cancelled_cheque")] }), 6).result).toBe("waiting");
  });
});

describe("Check 7. The PAN agrees (India)", () => {
  it("passes when the PAN sits inside the GSTIN", () => {
    expect(check(inputFor(cor), 7).sentence).toBe('AAECC6142P sits inside the GSTIN, and its 5th letter C starts "Coromandel Tiles Pvt Ltd"');
  });

  it("fails when they differ, and asks for both papers to be read again first", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.pan = "AAECC6142Q") });
    const gst = paper(cor, "gst_certificate");
    const r = check(inputFor(cor, { papers: [pan, gst, paper(cor, "cancelled_cheque")] }), 7);
    expect(r.result).toBe("ask");
    expect(r.reread.sort()).toEqual([pan.id, gst.id].sort());
  });

  it("keeps the flag once a second reading agrees, with nothing more to read", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.pan = "AAECC6142Q"), second: () => undefined });
    const gst = paper(cor, "gst_certificate", { second: () => undefined });
    const r = check(inputFor(cor, { papers: [pan, gst, paper(cor, "cancelled_cheque")] }), 7);
    expect(r.result).toBe("ask");
    expect(r.reread).toEqual([]);
  });

  it("PAN 5th letter: passes for every Indian sample, and for Bluepeak's Indian branch", () => {
    for (const key of ["coromandel", "saffron", "meridian", "nilgiri", "kaveri", "malwa"]) {
      expect(check(inputFor(sample(key)), 7).result).not.toBe("ask");
    }
    const papers = [paper(blue, "w9"), paper(blue, "pan_card"), paper(blue, "gst_certificate"), paper(blue, "bank_letter")];
    expect(check(inputFor(blue, { papers, answers: { office: "India" } }), 7).result).toBe("pass");
  });

  it("PAN 5th letter: ignores a leading The", () => {
    const named = (r: { fields: { name?: string | null } }) => (r.fields.name = "The Coromandel Tiles Pvt Ltd");
    const papers = [paper(cor, "pan_card", { edit: named }), paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")];
    expect(check(inputFor(cor, { papers }), 7).result).toBe("pass");
  });

  it("PAN 5th letter: a different letter goes to a person, who may accept it, after one more reading", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.name = "Deccan Tiles Pvt Ltd") });
    const r = check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 7);
    expect(r.result).toBe("person");
    expect(r.acceptable).toBe(true);
    expect(r.asks).toEqual([]);
    expect(r.reread).toEqual([pan.id]);
  });

  it("PAN 5th letter: skipped for a sole proprietor, whose 5th letter is the owner's surname", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.name = "Deccan Tiles Pvt Ltd") });
    const r = check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")], answers: { companyType: "Sole proprietor" } }), 7);
    expect(r.result).toBe("pass");
  });

  it("is not needed for a US company paid in the USA", () => {
    expect(check(inputFor(harbor), 7).result).toBe("not_needed");
  });

  it("missing: waits for the PAN card", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 7).result).toBe("waiting");
  });

  it("unknown: waits when two readings disagree", () => {
    const pan = paper(cor, "pan_card", { second: (r) => (r.fields.pan = "AAECC6142R") });
    const r = check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 7);
    expect(r.result).toBe("waiting");
  });
});

describe("Check 8. The state agrees (India)", () => {
  it("passes when the GSTIN's code is the certificate's state", () => {
    expect(check(inputFor(cor), 8).sentence).toBe("Code 37 is Andhra Pradesh, as on the certificate");
  });

  it("fails when the code is another state's", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.state = "Karnataka") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")] }), 8);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("Code 37 is Andhra Pradesh, but the certificate says Karnataka");
    expect(r.reread).toEqual([gst.id]);
  });

  it("unknown: a state name we do not know goes to a person", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.state = "Atlantis") });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")] }), 8).result).toBe("person");
  });

  it("missing: waits for the GST certificate", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "cancelled_cheque")] }), 8).result).toBe("waiting");
  });

  it("is not needed for a US company paid in the USA", () => {
    expect(check(inputFor(harbor), 8).result).toBe("not_needed");
  });
});

describe("Check 9. The bank's country agrees", () => {
  it("passes when the bank is in the country of the office we pay", () => {
    expect(check(inputFor(cor), 9).sentence).toBe("India on both");
    expect(check(inputFor(harbor), 9).sentence).toBe("USA on both");
  });

  it("fails when a US company gives an Indian bank account (case 4, first form)", () => {
    const r = check(inputFor(blue, { papers: [paper(blue, "w9"), paper(blue, "bank_letter")] }), 9);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("The bank is in India. The office we are paying is in the USA");
    expect(r.asks[0].text).toBe("Your bank account is in India, but you told us we are paying your US office. Can you tell us why?");
  });

  it("passes once the vendor says we are paying its Indian branch", () => {
    const papers = [paper(blue, "w9"), paper(blue, "pan_card"), paper(blue, "gst_certificate"), paper(blue, "bank_letter")];
    expect(check(inputFor(blue, { papers, answers: { office: "India" } }), 9).result).toBe("pass");
  });

  it("sends any other mix of countries to a person", () => {
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), paper(harbor, "voided_check")], answers: { office: "USA" } }), 9);
    expect(r.result).toBe("person");
  });

  it("unknown: a bank we cannot place goes to a person", () => {
    const letter = paper(cor, "bank_letter", { edit: (r) => Object.assign(r.fields, { bank: "Atlantis Savings", routing: "990000013" }) });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), letter] }), 9).result).toBe("person");
  });

  it("missing: waits for the bank paper, and asks when the office was not chosen", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate")] }), 9).result).toBe("waiting");
    expect(check(inputFor(cor, { answers: { office: null } }), 9).result).toBe("ask");
  });
});
