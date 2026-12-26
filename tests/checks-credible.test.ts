import { describe, expect, it } from "vitest";
import { check, history, inputFor, otherCase, otherPaper, paper, sample } from "./helpers";

const cor = sample("coromandel");
const harbor = sample("harbor-lane");
const nilgiri = sample("nilgiri");
const kaveri = sample("kaveri");
const copycat = sample("copycat");
const lakeshore = sample("lakeshore");
const saffron = sample("saffron");

describe("Check 10. The tax ID is valid", () => {
  it("passes for an Indian vendor: right format and check digit", () => {
    expect(check(inputFor(cor), 10).sentence).toBe("GSTIN has the right format and check digit. PAN has the right format");
  });

  it("passes for a US vendor on format alone, and says that is all we can check", () => {
    expect(check(inputFor(harbor), 10).sentence).toBe("EIN is in the right format, which is all we can check");
  });

  it("fails when the GSTIN's last character is wrong, and reads it again before it counts", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.gstin = "37AAECC6142P1Z8") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")] }), 10);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("The GSTIN 37AAECC6142P1Z8 fails its check digit");
    expect(r.reread).toEqual([gst.id]);
    expect(r.asks[0].text).not.toContain("37AAECC6142P1Z");
  });

  it("fails when the EIN has no dash", () => {
    const w9 = paper(harbor, "w9", { edit: (r) => (r.fields.ein = "846201953") });
    expect(check(inputFor(harbor, { papers: [w9, paper(harbor, "voided_check")] }), 10).result).toBe("ask");
  });

  it("fails when the PAN has the wrong shape", () => {
    const pan = paper(cor, "pan_card", { edit: (r) => (r.fields.pan = "AAEC6142PP") });
    expect(check(inputFor(cor, { papers: [pan, paper(cor, "gst_certificate"), paper(cor, "cancelled_cheque")] }), 10).result).toBe("ask");
  });

  it("missing: waits for the W-9", () => {
    expect(check(inputFor(harbor, { papers: [paper(harbor, "voided_check")] }), 10).result).toBe("waiting");
  });

  it("unknown: waits when the EIN cannot be read", () => {
    const w9 = paper(harbor, "w9", { edit: (r) => (r.fields.ein = null) });
    expect(check(inputFor(harbor, { papers: [w9, paper(harbor, "voided_check")] }), 10).result).toBe("waiting");
  });
});

describe("Check 11. The bank code is valid", () => {
  it("passes when the IFSC is in our list and belongs to the bank named", () => {
    expect(check(inputFor(cor), 11).sentence).toBe("ZZDU0004106 belongs to Deccan Union Bank");
  });

  it("passes when the routing number passes its check digit", () => {
    expect(check(inputFor(harbor), 11).sentence).toBe("Routing number passes its check digit");
  });

  it("fails when the routing number fails its check digit", () => {
    const check2 = paper(harbor, "voided_check", { edit: (r) => (r.fields.routing = "990000014") });
    const r = check(inputFor(harbor, { papers: [paper(harbor, "w9"), check2] }), 11);
    expect(r.result).toBe("ask");
    expect(r.reread).toEqual([check2.id]);
  });

  it("fails when the IFSC belongs to a different bank from the one named", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.bank = "Konkan Trade Bank") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 11);
    expect(r.result).toBe("ask");
    expect(r.sentence).toBe("ZZDU0004106 belongs to Deccan Union Bank, but the cheque says Konkan Trade Bank");
  });

  it("unknown: an IFSC that is not in our list goes to a person, after a second reading", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.ifsc = "ZZDU0009999") });
    const r = check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 11);
    expect(r.result).toBe("person");
    expect(r.acceptable).toBe(true);
    expect(r.reread).toEqual([cheque.id]);
  });

  it("missing: waits for the bank paper, or for a clearer copy when no code can be read", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate")] }), 11).result).toBe("waiting");
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.ifsc = null) });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 11).result).toBe("waiting");
  });
});

describe("Check 12. The bank account has not changed", () => {
  const nilgiriRound1 = () => [
    paper(nilgiri, "pan_card"),
    paper(nilgiri, "gst_certificate"),
    paper(nilgiri, "cancelled_cheque", { change: { accountName: "Nilgiri Packs" } }),
  ];

  it("always passes on the first form", () => {
    expect(check(inputFor(nilgiri, { papers: nilgiriRound1() }), 12).result).toBe("pass");
  });

  it("passes when a reply sends a new paper for the same account", () => {
    const papers = [...nilgiriRound1(), paper(nilgiri, "bank_letter", { round: 2 })];
    const r = check(inputFor(nilgiri, { papers, isFirstForm: false }), 12);
    expect(r.result).toBe("pass");
    expect(r.sentence).toBe("New letter, same account");
  });

  it("goes to a person when the new letter has a different account (case 3)", () => {
    const papers = [...nilgiriRound1(), paper(nilgiri, "bank_letter", { round: 2, change: { account: nilgiri.laterAccount } })];
    const r = check(inputFor(nilgiri, { papers, isFirstForm: false }), 12);
    expect(r.result).toBe("person");
    expect(r.sentence).toBe("First form ends 4471. New letter ends 9082");
    expect(r.acceptable).toBe(false); // a person confirms or refuses it with the trusted contact instead
  });

  it("goes to a person when a reply types a new account number, even to fix a typing mistake", () => {
    const r = check(inputFor(nilgiri, { papers: nilgiriRound1(), isFirstForm: false, answers: { account1: "50200017734472", account2: "50200017734472" } }), 12);
    expect(r.result).toBe("person");
  });

  it("goes to a person when the bank code changes", () => {
    const letter = paper(nilgiri, "bank_letter", { round: 2, edit: (r) => (r.fields.ifsc = "ZZDU0004106") });
    expect(check(inputFor(nilgiri, { papers: [...nilgiriRound1(), letter], isFirstForm: false }), 12).result).toBe("person");
  });

  it("passes once a person confirms the change with the trusted contact", () => {
    const papers = [...nilgiriRound1(), paper(nilgiri, "bank_letter", { round: 2, change: { account: nilgiri.laterAccount } })];
    const r = check(
      inputFor(nilgiri, {
        papers,
        isFirstForm: false,
        answers: { account1: nilgiri.laterAccount, account2: nilgiri.laterAccount },
        baseline: { accounts: [nilgiri.laterAccount!], confirmedWith: "Meera Krishnan" },
      }),
      12,
    );
    expect(r.result).toBe("pass");
    expect(r.sentence).toBe("Changed. Confirmed by phone with Meera Krishnan");
  });

  it("goes back to the first account when a person refuses the change", () => {
    const papers = [...nilgiriRound1(), paper(nilgiri, "bank_letter", { round: 2, change: { account: nilgiri.laterAccount }, refused: true })];
    expect(check(inputFor(nilgiri, { papers, isFirstForm: false }), 12).sentence).toBe("Same as in the first form");
  });

  it("accepts either number when the first form typed two different ones", () => {
    const r = check(inputFor(cor, { isFirstForm: false, baseline: { accounts: [cor.bank.account, "50200048113371"] } }), 12);
    expect(r.result).toBe("pass");
  });

  it("missing: waits for the bank paper after the first form", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card")], isFirstForm: false }), 12).result).toBe("waiting");
  });

  it("unknown: waits when the new letter's account number cannot be read", () => {
    const letter = paper(nilgiri, "bank_letter", { round: 2, edit: (r) => (r.fields.accountNumber = null) });
    expect(check(inputFor(nilgiri, { papers: [...nilgiriRound1(), letter], isFirstForm: false }), 12).result).toBe("waiting");
  });
});

describe("Check 13. The vendor is not already in our system", () => {
  it("passes when nothing matches", () => {
    expect(check(inputFor(cor, { others: history() }), 13).sentence).toBe("No match with any other vendor");
  });

  it("catches the copycat: same GSTIN as an approved vendor, which a person can only reject", () => {
    const r = check(inputFor(copycat, { caseName: null, others: history() }), 13);
    expect(r.result).toBe("person");
    expect(r.sentence).toBe("Same GSTIN as Kaveri Textiles Pvt Ltd, a vendor you already approved");
    expect(r.recommendReject).toBe(true);
    expect(r.acceptable).toBe(false);
  });

  it("catches the same EIN as an approved vendor", () => {
    const r = check(inputFor(lakeshore, { caseId: "new-case", others: history() }), 13);
    expect(r.recommendReject).toBe(true);
  });

  it("sends the same PAN with a different GSTIN to a person, since it could be another state's office", () => {
    const gst = paper(kaveri, "gst_certificate", { edit: (r) => Object.assign(r.fields, { gstin: "27AAKCK4821M1ZX", state: "Maharashtra" }) });
    const r = check(inputFor(kaveri, { caseId: "new-case", papers: [paper(kaveri, "pan_card"), gst, paper(kaveri, "cancelled_cheque")], others: history() }), 13);
    expect(r.result).toBe("person");
    expect(r.recommendReject).toBe(false);
    expect(r.acceptable).toBe(true);
  });

  it("sends a match with another open application to a person, without assuming which is genuine", () => {
    const r = check(inputFor(copycat, { others: [otherCase(kaveri, "pending", "open-case")] }), 13);
    expect(r.result).toBe("person");
    expect(r.recommendReject).toBe(false);
  });

  it("never matches a case with itself, and ignores rejected cases", () => {
    expect(check(inputFor(cor, { others: [otherCase(cor, "pending")] }), 13).result).toBe("pass");
    expect(check(inputFor(copycat, { others: [otherCase(kaveri, "rejected", "old")] }), 13).result).toBe("pass");
  });

  it("catches the copycat even before its PAN card arrives", () => {
    const papers = [paper(copycat, "gst_certificate"), paper(copycat, "cancelled_cheque")];
    expect(check(inputFor(copycat, { papers, caseName: null, others: history() }), 13).result).toBe("person");
  });

  it("missing: waits for the tax papers", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "cancelled_cheque")], others: history() }), 13).result).toBe("waiting");
  });

  it("unknown: waits when the GSTIN cannot be read", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.gstin = null) });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")], others: history() }), 13).result).toBe("waiting");
  });
});

describe("Check 14. The bank account is the vendor's own", () => {
  it("passes when the account is in the vendor's own name", () => {
    expect(check(inputFor(cor), 14).sentence).toBe("In the vendor's own name");
  });

  it("waits while check 4 asks about a different name", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Home" } });
    const r = check(inputFor(saffron, { papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque] }), 14);
    expect(r.result).toBe("waiting");
    expect(r.sentence).toBe("Waiting for the name on the bank account");
  });

  it("goes to a person when the account is in the parent company's name", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Group Holdings Pvt Ltd" } });
    const answers = { group: true, parentName: "Saffron Group Holdings Private Limited" };
    const r = check(inputFor(saffron, { papers: [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque], answers }), 14);
    expect(r.result).toBe("person");
    expect(r.sentence).toBe('The bank account is in the parent company\'s name, "Saffron Group Holdings Pvt Ltd". A person decides');
  });

  it("goes to a person when the vendor explains a different name and sends proof", () => {
    const cheque = paper(saffron, "cancelled_cheque", { change: { accountName: "Saffron Foods Pvt Ltd" } });
    const papers = [paper(saffron, "pan_card"), paper(saffron, "gst_certificate"), cheque, otherPaper("A name change certificate", { round: 2 })];
    const answers = { nameReason: "We were renamed", nameReasonRound: 2 };
    expect(check(inputFor(saffron, { papers, answers, isFirstForm: false }), 14).result).toBe("person");
  });

  it("missing: waits for the bank paper", () => {
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate")] }), 14).result).toBe("waiting");
  });

  it("unknown: waits when the account name cannot be read", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.accountName = null) });
    expect(check(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }), 14).result).toBe("waiting");
  });
});
