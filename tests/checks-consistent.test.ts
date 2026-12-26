import { describe, expect, it } from "vitest";
import { check, inputFor, otherPaper, paper, sample } from "./helpers";

const cor = sample("coromandel");
const harbor = sample("harbor-lane");
const saffron = sample("saffron");
const meridian = sample("meridian");
const blue = sample("bluepeak");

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
    expect(r.sentence).toBe('The cheque says "Saffron Home". The tax papers say "Saffron Home Foods Pvt Ltd"');
    expect(r.asks[0].text).toBe(
      'A bank letter for the same account, in the name Saffron Home Foods Pvt Ltd. The cheque says "Saffron Home".',
    );
  });

  it("has no close-enough matching", () => {
    const cheque = paper(cor, "cancelled_cheque", { change: { accountName: "Coromandel Tile Pvt Ltd" } });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 4).result).toBe("ask");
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
    expect(check(inputFor(cor, { papers: [pan, gst, cheque], answers: { companyType: "Sole proprietor" } }), 4).result).toBe("pass");
  });

  it("lets a US company with one owner bank in the business name on its W-9", () => {
    const w9 = paper(harbor, "w9", {
      edit: (r) => Object.assign(r.fields, { name: "Owen Barrett", businessName: "Harbor Lane Studio LLC", taxType: "Individual/sole proprietor" }),
    });
    expect(check(inputFor(harbor, { papers: [w9, paper(harbor, "voided_check")] }), 4).result).toBe("pass");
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
    expect(check(inputFor(cor), 6).sentence).toBe("Private limited on the form and the certificate");
    expect(check(inputFor(harbor), 6).sentence).toBe("LLC on the form and the W-9");
  });

  it("fails when the form says sole proprietor and the certificate says private limited (case 2)", () => {
    const r = check(inputFor(meridian), 6);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("The form says sole proprietor. The GST certificate says private limited");
    expect(r.asks[0].text).toBe("You chose sole proprietor, but your GST certificate says private limited. Which is right?");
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
    expect(check(inputFor(cor), 7).sentence).toBe("AAECC6142P sits inside the GSTIN");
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
