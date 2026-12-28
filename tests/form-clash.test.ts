import { describe, expect, it } from "vitest";
import { isMissing } from "@/lib/draft";
import { runChecks } from "@/lib/checks";
import { EMPTY_ANSWERS } from "@/lib/store";

// Our form shows what is left in two lists: still missing, and in red, what does not match ("Send anyway").
describe("our form: missing or not matching", () => {
  it("a paper or answer left out is missing", () => {
    expect(isMissing({ n: 1, text: "Your PAN card. It was not attached." })).toBe(true);
    expect(isMissing({ n: 5, text: "Your bank account number. It was not filled in." })).toBe(true);
    expect(isMissing({ n: 6, text: "Your type of company. It was not chosen on the form." })).toBe(true);
    expect(isMissing({ n: 9, text: "Which office will we pay, the one in India or the one in the USA?" })).toBe(true);
  });
  it("papers or answers that disagree do not match", () => {
    expect(isMissing({ n: 4, text: 'The names on your PAN card and GST certificate are not the same. Please check that every paper is your company\'s.' })).toBe(false);
    expect(isMissing({ n: 5, text: "The two account numbers you typed are different. Which one is right?" })).toBe(false);
    expect(isMissing({ n: 7, text: "The PAN on your PAN card is not the one inside the GSTIN on your GST certificate. Please check that both papers are your company's." })).toBe(false);
    expect(isMissing({ n: 6, text: "You chose Sole proprietor, but your GST certificate says Private limited. Which is right?" })).toBe(false);
  });
  it.each(["India", "USA", null])("every ask the checks give for an empty form is missing, so a blank form never shows red (country %s)", (country) => {
    const empty = runChecks({
      caseId: "draft", caseName: null, typedName: null,
      answers: { ...EMPTY_ANSWERS, country },
      papers: [], isFirstForm: true, baseline: { accounts: [], bankCode: null, confirmedWith: null }, others: [],
    } as Parameters<typeof runChecks>[0]);
    const asks = empty.filter((r) => r.result === "ask").flatMap((r) => r.asks.map((a) => ({ n: r.n, text: a.text })));
    expect(asks.length).toBeGreaterThan(0);
    for (const a of asks) expect(isMissing(a), a.text).toBe(true);
  });
});
