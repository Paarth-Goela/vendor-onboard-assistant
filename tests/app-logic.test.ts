import { describe, expect, it } from "vitest";
import { mapAnswers } from "@/lib/google";
import { compare } from "@/lib/lab";
import { parseSpec, MAX_FIELDS, MAX_VALUE } from "@/lib/builder";
import { approveBlockers } from "@/lib/decide";
import { stateOf } from "@/lib/views";
import { readAnswers } from "@/lib/form-data";
import { check05 } from "@/lib/checks/05-account";
import { EMPTY_ANSWERS } from "@/lib/store";
import { sample } from "@/lib/data/samples";
import { sameSecret } from "@/lib/http";
import { samplePaper } from "@/lib/samples/papers";
import { inspect, MAX_BYTES } from "@/lib/papers/inspect";
import type { CheckResult } from "@/lib/checks/types";
import type { CaseRow } from "@/lib/store";

const r = (n: number, result: CheckResult["result"], extra: Partial<CheckResult> = {}): CheckResult => ({
  n, title: `Check ${n}`, result, sentence: `Sentence ${n}`, asks: [], reread: [], acceptable: false, recommendReject: false, ...extra,
});
const allPass = () => Array.from({ length: 14 }, (_, i) => r(i + 1, "pass"));
const caseRow = (o: Partial<CaseRow> = {}): CaseRow =>
  ({
    id: "c1", code: "V-AAAAA", name: "Test Co", contact: "Asha", status: "pending", waiting_on: "person", source: "sample", sample_key: null, is_history: false,
    answers: {} as CaseRow["answers"], extras: [], baseline: { accounts: [], bankCode: null, confirmedWith: null }, round: 1, results: allPass(), next: "ready",
    accepted: {}, tax_ids: {}, reminders: 0, handed_over: false, reg_confirmed_at: "x", bank_confirmed_at: "x", reason: null, decided_at: null,
    last_ask_at: null, lab: null, created_at: "", updated_at: "", ...o,
  }) as CaseRow;

describe("Google Form answers", () => {
  it("maps the exact question titles and keeps unknown questions as extras", () => {
    const out = mapAnswers({
      "Case code": "V-ABC23", "Which country is your company in?": "USA", "Which office will we pay?": "India",
      "What type of company are you?": "LLC", "Bank account number": "123456", "Bank account number again": "123456",
      "Are you part of a group of companies?": "No", "Favourite colour": "blue",
    });
    expect(out.code).toBe("V-ABC23");
    expect(out.answers).toMatchObject({ country: "USA", office: "India", companyType: "LLC", account1: "123456", group: false });
    expect(out.extras).toEqual([{ label: "Favourite colour", value: "blue" }]);
  });
  it("leaves a missing or odd answer empty, never guessed", () => {
    const out = mapAnswers({ "Which country is your company in?": "Narnia" });
    expect(out.answers.country).toBeNull();
    expect(out.answers.group).toBeNull();
    expect(out.code).toBeNull();
  });
});

describe("our own form's answers", () => {
  it("keeps only allowed values", () => {
    const f = new FormData();
    f.set("country", "India"); f.set("companyType", "Bogus type"); f.set("account1", "5020 0048-113370");
    expect(readAnswers(f)).toEqual({ country: "India", account1: "50200048113370" });
  });
  it("keeps an account number exactly as typed, so check 5 judges it, never drops it", () => {
    const f = new FormData();
    f.set("account1", "5020 0048-113370"); f.set("account2", "12");
    expect(readAnswers(f)).toMatchObject({ account1: "50200048113370", account2: "12" });
    const us = new FormData();
    us.set("account1", "4821"); us.set("account2", "4821"); // a US number may be 4 digits, as our form says
    expect(readAnswers(us)).toMatchObject({ account1: "4821", account2: "4821" });
  });
  it("a wrong second account number is asked about, never passed on the first number alone", () => {
    const v = sample("coromandel");
    const f = new FormData();
    f.set("country", "India"); f.set("office", "India"); f.set("account1", v.bank.account); f.set("account2", "12");
    const bank = { id: "b", fileName: "cheque.pdf", slot: "bank" as const, round: 1, order: 1, problem: null, refused: false, second: null,
      first: { docType: "cancelled_cheque" as const, about: "A cheque", readable: true, fields: { accountName: v.name, accountNumber: v.bank.account, bank: "Deccan Union Bank", ifsc: v.bank.code } } };
    const r = check05({ caseId: "x", caseName: null, typedName: null, answers: { ...EMPTY_ANSWERS, ...readAnswers(f) }, papers: [bank], isFirstForm: true,
      baseline: { accounts: [], bankCode: null, confirmedWith: null }, others: [] }, []);
    expect(r.result).toBe("ask");
  });
});

describe("expected versus actual", () => {
  it("matches only what the tester set", () => {
    const res = [...allPass()];
    res[3] = r(4, "ask");
    expect(compare({ next: "vendor", ask: [4] }, res, "vendor").match).toBe(true);
    expect(compare({ next: "ready" }, res, "vendor").match).toBe(false);
    expect(compare(null, res, "vendor").match).toBeNull();
  });
});

describe("the test form builder's limits", () => {
  it(`refuses more than ${MAX_FIELDS} fields and values over ${MAX_VALUE} characters`, () => {
    const field = (i: number) => ({ id: `f${i}`, type: "custom" as const, label: "x", value: "y" });
    const ok = { name: "t", sendAs: "new", replyTo: null, expected: null, fields: [field(1)] };
    expect(() => parseSpec(ok)).not.toThrow();
    expect(() => parseSpec({ ...ok, fields: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => field(i)) })).toThrow();
    expect(() => parseSpec({ ...ok, fields: [{ ...field(1), value: "a".repeat(MAX_VALUE + 1) }] })).toThrow();
  });
});

describe("Approve lock (server)", () => {
  it("is open only when everything holds", () => {
    expect(approveBlockers(caseRow(), false)).toEqual([]);
  });
  it("is locked without a contact, a confirmation, or while running", () => {
    expect(approveBlockers(caseRow({ contact: null }), false)).toContain("Add a trusted contact");
    expect(approveBlockers(caseRow({ bank_confirmed_at: null }), false).join()).toMatch(/bank account/);
    expect(approveBlockers(caseRow(), true)).toContain("The checks are still running");
  });
  it("stays locked on amber, even if someone tried to accept it", () => {
    const res = allPass();
    res[5] = r(6, "ask");
    expect(approveBlockers(caseRow({ results: res, accepted: { 6: { who: "x", why: "y", at: "", sentence: "Sentence 6" } } }), false).length).toBeGreaterThan(0);
  });
  it("opens for a red result accepted by a person, but never for one that cannot be accepted", () => {
    const acc = { 12: { who: "You", why: "fine", at: "", sentence: "Sentence 12" } };
    const ok = allPass(); ok[11] = r(12, "person", { acceptable: true });
    expect(approveBlockers(caseRow({ results: ok, accepted: acc }), false)).toEqual([]);
    const no = allPass(); no[12] = r(13, "person", { acceptable: false, recommendReject: true });
    expect(approveBlockers(caseRow({ results: no, accepted: { 13: acc[12] } }), false).length).toBeGreaterThan(0);
  });
});

describe("dashboard words", () => {
  it("puts each case in the right group", () => {
    expect(stateOf(caseRow(), false).why).toBe("Everything agrees. Ready for you to approve");
    expect(stateOf(caseRow({ round: 0 }), false).group).toBe("vendor");
    expect(stateOf(caseRow({ status: "approved" }), false).group).toBe("done");
    expect(stateOf(caseRow({ handed_over: true, next: "vendor" }), false).why).toMatch(/10 days/);
  });
});

describe("secrets", () => {
  it("compares exactly", () => {
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abd", "abc")).toBe(false);
    expect(sameSecret(null, "abc")).toBe(false);
  });
});

describe("the faulty sample papers", () => {
  it("the file over 4 MB really is over 4 MB, so check 3 asks for a smaller copy", async () => {
    const bytes = await samplePaper("faulty/too-big.pdf").draw();
    expect(bytes.length).toBeGreaterThan(MAX_BYTES);
    expect((await inspect(bytes, bytes.length)).problem).toBe("too_big");
  });
  it("the locked and seven-page papers are caught before any AI sees them", async () => {
    const locked = await samplePaper("faulty/locked.pdf").draw();
    expect((await inspect(locked, locked.length)).problem).toBe("locked");
    const seven = await samplePaper("faulty/seven-pages.pdf").draw();
    expect((await inspect(seven, seven.length)).problem).toBe("too_many_pages");
  });
});

describe("Kept files (step 10c)", () => {
  it("Reset clears sample cases and cases made only of sample papers, and keeps a case with a real vendor's file", async () => {
    const { casesToClear } = await import("@/lib/lab");
    const known = new Set(["s1", "s2"]);
    const rows = [
      { id: "button", source: "sample", hashes: ["s1"] },
      { id: "form-with-samples", source: "ours", hashes: ["s1", "s2"] },
      { id: "started-no-papers", source: "ours", hashes: [] },
      { id: "real-vendor", source: "ours", hashes: ["s1", "their-own-file"] },
    ];
    expect(casesToClear(rows, known)).toEqual(["button", "form-with-samples", "started-no-papers"]);
  });

  it("every sample paper and photo has a fingerprint Reset can recognise", async () => {
    const { sampleHashes, samplePapers, sha256 } = await import("@/lib/samples/papers");
    const known = await sampleHashes();
    for (const p of samplePapers()) expect(known.has(await sha256(await p.draw()))).toBe(true);
  });

  it("the daily job no longer wipes files", async () => {
    const src = (await import("node:fs")).readFileSync("lib/chase.ts", "utf8");
    expect(src).not.toMatch(/set data = null/);
  });
});
