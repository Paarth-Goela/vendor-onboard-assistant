import { describe, expect, it } from "vitest";
import { papersToReread, whatNext } from "@/lib/checks";
import type { CheckResult, Result } from "@/lib/checks";
import { allAsks, history, inputFor, otherPaper, paper, run, sample, standardPapers } from "./helpers";

/** The result of each check, 1 to 14, as one short line: easy to read when a test fails. */
const line = (rs: CheckResult[]) => rs.map((r) => r.result).join(" ");
const nums = (rs: CheckResult[], result: Result) => rs.filter((r) => r.result === result).map((r) => r.n);

describe("the two normal vendors", () => {
  it("Coromandel (India): all fourteen pass, ready for a person to approve", () => {
    const rs = run(inputFor(sample("coromandel"), { others: history() }));
    expect(nums(rs, "pass")).toHaveLength(14);
    expect(whatNext(rs)).toBe("ready");
  });

  it("Harbor Lane (USA): twelve pass, two are only for Indian companies", () => {
    const rs = run(inputFor(sample("harbor-lane"), { others: history() }));
    expect(nums(rs, "not_needed")).toEqual([7, 8]);
    expect(nums(rs, "pass")).toHaveLength(12);
    expect(whatNext(rs)).toBe("ready");
  });

  it("the try-it papers for India and the USA are ready too", () => {
    expect(whatNext(run(inputFor(sample("malwa"), { others: history() })))).toBe("ready");
    expect(whatNext(run(inputFor(sample("cedar-point"), { others: history() })))).toBe("ready");
  });
});

describe("Case 1. The everyday mess", () => {
  const v = sample("saffron");
  const bill = () => otherPaper("An electricity bill", { slot: "pan" });
  const brandCheque = () => paper(v, "cancelled_cheque", { change: { accountName: "Saffron Home" } });

  it("first form: one message asks for all three things", () => {
    const rs = run(inputFor(v, { papers: [bill(), brandCheque()], others: history() }));
    expect(nums(rs, "ask")).toEqual([1, 2, 4]);
    expect(nums(rs, "waiting")).toEqual([6, 7, 8, 10, 13, 14]);
    expect(allAsks(rs).map((a) => a.text)).toEqual([
      "Your GST certificate. It was not attached.",
      "Your PAN card. The file you sent is an electricity bill.",
      'A bank letter for the same account, in the name Saffron Home Foods Pvt Ltd. The cheque says "Saffron Home".',
    ]);
    expect(whatNext(rs)).toBe("vendor");
  });

  it("first reply fixes only the two tax papers: the assistant asks only for what is left", () => {
    const papers = [bill(), brandCheque(), paper(v, "pan_card", { round: 2 }), paper(v, "gst_certificate", { round: 2 })];
    const rs = run(inputFor(v, { papers, isFirstForm: false, others: history() }));
    expect(nums(rs, "ask")).toEqual([4]);
    expect(allAsks(rs)).toHaveLength(1);
    expect(whatNext(rs)).toBe("vendor");
  });

  it("second reply: a bank letter for the same account in the legal name, and it is ready", () => {
    const papers = [
      bill(),
      brandCheque(),
      paper(v, "pan_card", { round: 2 }),
      paper(v, "gst_certificate", { round: 2 }),
      paper(v, "bank_letter", { round: 3 }),
    ];
    const rs = run(inputFor(v, { papers, isFirstForm: false, others: history() }));
    expect(line(rs)).toBe(Array(14).fill("pass").join(" "));
    expect(rs[11].sentence).toBe("New letter, same account");
    expect(whatNext(rs)).toBe("ready");
  });
});

describe("Case 2. Fine until you compare", () => {
  const v = sample("meridian");

  it("every field is valid alone, but the company type disagrees: the assistant asks which is right", () => {
    const rs = run(inputFor(v, { others: history() }));
    expect(nums(rs, "ask")).toEqual([6]);
    expect(whatNext(rs)).toBe("vendor");
  });

  it("the vendor corrects it and it is ready", () => {
    const rs = run(inputFor(v, { isFirstForm: false, answers: { companyType: "Private limited" }, others: history() }));
    expect(whatNext(rs)).toBe("ready");
  });
});

describe("Case 3. The changed bank account", () => {
  const v = sample("nilgiri");
  const round1 = () => [paper(v, "pan_card"), paper(v, "gst_certificate"), paper(v, "cancelled_cheque", { change: { accountName: "Nilgiri Packs" } })];
  const newLetter = (refused = false) => paper(v, "bank_letter", { round: 2, change: { account: v.laterAccount }, refused });

  it("first form: asks for a bank letter in the legal name", () => {
    const rs = run(inputFor(v, { papers: round1(), others: history() }));
    expect(nums(rs, "ask")).toEqual([4]);
    expect(whatNext(rs)).toBe("vendor");
  });

  it("the reply has the right name and a different account: the assistant stops and a person looks", () => {
    const rs = run(inputFor(v, { papers: [...round1(), newLetter()], isFirstForm: false, others: history() }));
    expect(rs[11].result).toBe("person");
    expect(whatNext(rs)).toBe("person");
  });

  it("if the trusted contact confirms the change, the checks run again and it is ready", () => {
    const rs = run(
      inputFor(v, {
        papers: [...round1(), newLetter()],
        isFirstForm: false,
        answers: { account1: v.laterAccount, account2: v.laterAccount },
        baseline: { accounts: [v.laterAccount!], confirmedWith: v.contact },
        others: history(),
      }),
    );
    expect(whatNext(rs)).toBe("ready");
  });

  it("if not, the change is refused, the first account stays, and the vendor is asked again", () => {
    const rs = run(inputFor(v, { papers: [...round1(), newLetter(true)], isFirstForm: false, others: history() }));
    expect(rs[11].result).toBe("pass");
    expect(nums(rs, "ask")).toEqual([4]);
    expect(whatNext(rs)).toBe("vendor");
  });
});

describe("Case 4. The US company with an Indian office", () => {
  const v = sample("bluepeak");
  const round1 = () => [paper(v, "w9"), paper(v, "bank_letter")];

  it("nothing about an Indian office: check 9 turns amber and the assistant asks why", () => {
    const rs = run(inputFor(v, { papers: round1(), others: history() }));
    expect(nums(rs, "ask")).toEqual([9]);
    expect(nums(rs, "not_needed")).toEqual([7, 8]);
    expect(whatNext(rs)).toBe("vendor");
  });

  it('"Pay our Mumbai branch", with its papers: US and Indian checks together, and the bank account never changed', () => {
    const papers = [...round1(), paper(v, "pan_card", { round: 2 }), paper(v, "gst_certificate", { round: 2 })];
    const rs = run(inputFor(v, { papers, isFirstForm: false, answers: { office: "India" }, others: history() }));
    expect(line(rs)).toBe(Array(14).fill("pass").join(" "));
    expect(rs[11].sentence).toBe("Same as in the first form");
    expect(whatNext(rs)).toBe("ready");
  });
});

describe("Case 5. The copycat", () => {
  const v = sample("copycat");

  it("a submission with no case code and an approved vendor's GSTIN: recommend rejecting", () => {
    const rs = run(inputFor(v, { caseName: null, caseId: "no-code-1", others: history() }));
    expect(rs[12].recommendReject).toBe(true);
    expect(whatNext(rs)).toBe("person");
  });

  it("a person cannot clear it by accepting it", () => {
    const rs = run(inputFor(v, { caseName: null, caseId: "no-code-1", others: history() }));
    expect(whatNext(rs, new Set([13]))).toBe("person");
  });

  it("without a reset, running a sample again would be caught as a copy of itself, which is why reset exists", () => {
    const cor = sample("coromandel");
    const earlier = { id: "first-run", name: cor.name, status: "approved" as const, gstin: cor.gstin!, ein: null, pan: cor.pan! };
    const rs = run(inputFor(cor, { caseId: "second-run", others: [earlier] }));
    expect(rs[12].recommendReject).toBe(true);
  });
});

describe("what happens next", () => {
  const cor = sample("coromandel");

  it("red goes to a person before amber goes to the vendor", () => {
    const papers = [...standardPapers(cor).slice(0, 2), paper(cor, "cancelled_cheque", { change: { accountName: "Coromandel", account: "50200099999999" } })];
    const rs = run(inputFor(cor, { papers, isFirstForm: false }));
    expect(nums(rs, "ask").length).toBeGreaterThan(0);
    expect(rs[11].result).toBe("person");
    expect(whatNext(rs)).toBe("person");
  });

  it("an accepted red flag no longer blocks, but it is still not a pass", () => {
    const cheque = paper(cor, "cancelled_cheque", { edit: (r) => (r.fields.ifsc = "ZZDU0009999") });
    const rs = run(inputFor(cor, { papers: [paper(cor, "pan_card"), paper(cor, "gst_certificate"), cheque] }));
    expect(whatNext(rs)).toBe("person");
    expect(whatNext(rs, new Set([11]))).toBe("ready");
    expect(rs[10].result).toBe("person");
  });

  it("only failed numbers in checks 7, 8, 10 and 11 are read again", () => {
    const gst = paper(cor, "gst_certificate", { edit: (r) => (r.fields.gstin = "37AAECC6142P1Z8") });
    const rs = run(inputFor(cor, { papers: [paper(cor, "pan_card"), gst, paper(cor, "cancelled_cheque")] }));
    expect(papersToReread(rs)).toEqual([gst.id]);
    expect(papersToReread(run(inputFor(cor)))).toEqual([]);
  });
});
