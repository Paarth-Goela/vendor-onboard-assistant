import { describe, expect, it } from "vitest";
import { needed, whatNext } from "@/lib/checks";
import type { CheckInput, CheckResult, Kind, Paper, TextField } from "@/lib/checks";
import { KIND_OF } from "@/lib/checks/papers";
import { ask, notNeeded, pass, person, waiting } from "@/lib/checks/result";
import { SAMPLES, type SampleVendor } from "@/lib/data/samples";
import { history, inputFor, otherPaper, paper, run, sample, standardPapers, unopenedFile } from "./helpers";

/** Checks that cannot pass without each kind of paper. Check 12 joins in after the first form. */
const NEEDS_PAPER: Record<Kind, number[]> = {
  pan: [1, 4, 7, 10, 13, 14],
  gst: [1, 4, 6, 7, 8, 10, 13, 14],
  w9: [1, 4, 6, 10, 13, 14],
  bank: [1, 4, 5, 9, 11, 12, 14],
};

/** Checks that cannot pass without each field. Check 3 always asks for a missing field as well. */
const NEEDS_FIELD: Record<Kind, Partial<Record<TextField, number[]>>> = {
  pan: { name: [4, 14], pan: [7, 10, 13] },
  gst: { legalName: [4, 14], gstin: [7, 8, 10, 13], state: [8], businessType: [6] },
  w9: { name: [4, 14], ein: [10, 13], taxType: [6], date: [] },
  bank: { accountName: [4, 14], accountNumber: [5, 12], bank: [] },
};

/**
 * Every vendor that should end up ready: Meridian after it corrects its company type,
 * and the US company paid through its Indian branch.
 */
const honest: { v: SampleVendor; office: "India" | "USA" }[] = [
  ...SAMPLES.filter((v) => !["copycat", "bluepeak"].includes(v.key)).map((v) => ({ v, office: v.office })),
  { v: sample("bluepeak"), office: "India" },
];

function papersFor(v: SampleVendor): Paper[] {
  if (v.key !== "bluepeak") return standardPapers(v);
  return [paper(v, "w9"), paper(v, "pan_card"), paper(v, "gst_certificate"), paper(v, "bank_letter")];
}

function honestInput(v: SampleVendor, office: "India" | "USA", papers: Paper[]): CheckInput {
  return inputFor(v, { papers, isFirstForm: false, answers: { office, companyType: v.key === "meridian" ? "Private limited" : v.companyType }, others: history().filter((o) => o.id !== v.key) });
}

const everyInput: CheckInput[] = [];
const collect = (input: CheckInput) => {
  everyInput.push(input);
  return run(input);
};

describe("a missing paper is never a pass", () => {
  for (const { v, office } of honest) {
    it(`${v.name}: starts ready with every paper`, () => {
      expect(whatNext(collect(honestInput(v, office, papersFor(v))))).toBe("ready");
    });
    for (const kind of needed(v.country, office)) {
      it(`${v.name}: without the ${kind} paper, no check that needs it passes, and it is not ready`, () => {
        const papers = papersFor(v).filter((p) => KIND_OF[p.first!.docType] !== kind);
        const rs = collect(honestInput(v, office, papers));
        for (const n of NEEDS_PAPER[kind]) expect(rs[n - 1].result, `check ${n}`).not.toBe("pass");
        expect(whatNext(rs)).not.toBe("ready");
      });
    }
  }
});

describe("an unclear value is never a pass, and the vendor is asked for a clearer copy", () => {
  for (const { v, office } of honest) {
    for (const kind of needed(v.country, office)) {
      const fields = { ...NEEDS_FIELD[kind] };
      if (kind === "bank") fields[/^\d{9}$/.test(v.bank.code) ? "routing" : "ifsc"] = [11, 12];
      if (kind === "bank" && !/^\d{9}$/.test(v.bank.code)) fields.bank = [11];
      for (const [field, dependents] of Object.entries(fields) as [TextField, number[]][]) {
        it(`${v.name}: ${kind} ${field} unclear`, () => {
          const papers = papersFor(v).map((p) =>
            KIND_OF[p.first!.docType] === kind ? { ...p, first: { ...p.first!, fields: { ...p.first!.fields, [field]: null } } } : p,
          );
          const rs = collect(honestInput(v, office, papers));
          for (const n of dependents) expect(rs[n - 1].result, `check ${n}`).not.toBe("pass");
          expect(rs[2].result).toBe("ask");
          expect(whatNext(rs)).not.toBe("ready");
        });
      }
    }
  }
});

describe("what the vendor is told", () => {
  const forbidden = SAMPLES.flatMap((v) => [
    v.bank.account,
    v.bank.account.slice(-4),
    v.laterAccount ?? "",
    v.laterAccount?.slice(-4) ?? "",
    v.gstin ?? "",
    v.pan ?? "",
    v.ein ?? "",
    v.ein?.replace("-", "") ?? "",
    v.bank.code,
  ]).filter(Boolean);

  const extra: CheckInput[] = [
    inputFor(sample("saffron"), { papers: [otherPaper("An electricity bill", { slot: "pan" }), paper(sample("saffron"), "cancelled_cheque", { change: { accountName: "Saffron Home" } })] }),
    inputFor(sample("coromandel"), { answers: { account1: "50200048113371", account2: "50200048113371" } }),
    inputFor(sample("coromandel"), { answers: { account2: "50200048113371" } }),
    inputFor(sample("bluepeak"), { papers: [paper(sample("bluepeak"), "w9"), paper(sample("bluepeak"), "bank_letter")] }),
    inputFor(sample("meridian")),
    inputFor(sample("coromandel"), { papers: [unopenedFile("locked", { slot: "pan" }), unopenedFile("too_big", { slot: "gst" }), paper(sample("coromandel"), "cancelled_cheque", { edit: (r) => (r.fields.ifsc = "ZZDU4106") })] }),
    inputFor(sample("harbor-lane"), { papers: [paper(sample("harbor-lane"), "w9", { edit: (r) => (r.fields.ein = "846201953") }), paper(sample("harbor-lane"), "voided_check", { edit: (r) => (r.fields.routing = "990000014") })] }),
    inputFor(sample("coromandel"), { papers: [paper(sample("coromandel"), "pan_card", { edit: (r) => (r.fields.pan = "AAECC6142Q") }), paper(sample("coromandel"), "gst_certificate", { edit: (r) => Object.assign(r.fields, { state: "Kerala", gstin: "37AAECC6142P1Z8" }) }), paper(sample("coromandel"), "cancelled_cheque")] }),
  ];

  it("never includes an account number, a tax ID, a bank code or a word like fraud", () => {
    const results: CheckResult[] = [...everyInput, ...extra].flatMap((input) => run(input));
    const texts = results.flatMap((r) => r.asks.map((a) => a.text));
    expect(texts.length).toBeGreaterThan(50);
    for (const text of texts) {
      for (const bad of forbidden) expect(text, text).not.toContain(bad);
      expect(text).not.toMatch(/fraud|suspicious|red flag|duplicate|copycat|already approved/i);
    }
  });

  it("is never told the reason for a red flag: a person result asks the vendor nothing", () => {
    const results = [...everyInput, ...extra].flatMap((input) => run(input));
    for (const r of results.filter((x) => x.result === "person")) expect(r.asks).toEqual([]);
  });

  it("every amber result says what to ask, in words a message can be checked against", () => {
    const results = [...everyInput, ...extra].flatMap((input) => run(input));
    for (const r of results.filter((x) => x.result === "ask")) {
      expect(r.asks.length, `check ${r.n}`).toBeGreaterThan(0);
      for (const a of r.asks) expect(a.mention.length).toBeGreaterThan(0);
    }
  });

  it("nobody is left waiting without being asked: a waiting check always has an amber or red beside it", () => {
    for (const input of [...everyInput, ...extra]) {
      const rs = run(input);
      if (rs.some((r) => r.result === "waiting")) {
        expect(rs.some((r) => r.result === "ask" || r.result === "person"), input.caseId).toBe(true);
      }
    }
  });
});

describe("what happens next, rule by rule", () => {
  const allPass = () => Array.from({ length: 14 }, (_, i) => pass(i + 1, "Fine"));
  const withOne = (r: CheckResult) => allPass().map((x) => (x.n === r.n ? r : x));
  const vendorAsk = { text: "Your GST certificate.", mention: ["GST certificate"] };

  it("all passed, or not needed for this vendor: ready for a person to approve", () => {
    expect(whatNext(allPass())).toBe("ready");
    expect(whatNext(withOne(notNeeded(7, "Only for Indian companies")))).toBe("ready");
  });

  it("a check left waiting is never ready, even when nothing else is wrong: a person looks", () => {
    expect(whatNext(withOne(waiting(5, "Waiting for the bank paper")))).toBe("person");
  });

  it("amber goes to the vendor", () => {
    expect(whatNext(withOne(ask(6, "Different company type", [vendorAsk])))).toBe("vendor");
  });

  it("red goes to a person, even when there is amber too", () => {
    const rs = withOne(ask(6, "Different company type", [vendorAsk])).map((x) => (x.n === 11 ? person(11, "Not in our list") : x));
    expect(whatNext(rs)).toBe("person");
  });

  it("a person can accept a red result that allows it, but never one that does not", () => {
    expect(whatNext(withOne(person(11, "Not in our list")), new Set([11]))).toBe("ready");
    const copy = person(13, "Same GSTIN as an approved vendor", { acceptable: false, recommendReject: true });
    expect(whatNext(withOne(copy), new Set([13]))).toBe("person");
  });

  it("accepting an amber result changes nothing: it still goes to the vendor", () => {
    expect(whatNext(withOne(ask(4, "Different name", [vendorAsk])), new Set([4]))).toBe("vendor");
  });
});
