import { describe, expect, it } from "vitest";
import { nextStep, paperNote, type GuideState } from "@/lib/form-guide";

const done: GuideState = {
  needName: false,
  name: "",
  country: "India",
  office: "India",
  companyType: "Private limited",
  group: "No",
  parentName: "",
  account1: "50200048113370",
  account2: "50200048113370",
  slots: [
    { kind: "pan", label: "PAN card", state: "read" },
    { kind: "gst", label: "GST certificate", state: "read" },
    { kind: "bank", label: "Cancelled cheque or bank letter", state: "read" },
  ],
  leftCount: 0,
};
const withSlot = (i: number, state: GuideState["slots"][number]["state"]) => ({
  ...done,
  slots: done.slots.map((s, j) => (j === i ? { ...s, state } : s)),
});

describe("form guide: next step", () => {
  it("goes down the form in order", () => {
    expect(nextStep({ ...done, needName: true })).toMatch(/legal name/);
    expect(nextStep({ ...done, country: "" })).toBe("Choose which country your company is in.");
    expect(nextStep({ ...done, office: "" })).toMatch(/which office we will pay/);
    expect(nextStep({ ...done, companyType: "" })).toBe("Choose your type of company.");
    expect(nextStep({ ...done, group: "" })).toMatch(/group of companies/);
    expect(nextStep({ ...done, group: "Yes" })).toBe("Type your parent company's name.");
    expect(nextStep({ ...done, account2: " " })).toMatch(/bank account number twice/);
  });
  it("names each paper's problem", () => {
    expect(nextStep(withSlot(0, "empty"))).toBe("Add your PAN card.");
    expect(nextStep(withSlot(0, "doubt"))).toBe("Retake the photo of your PAN card, or use it anyway.");
    expect(nextStep(withSlot(1, "wrong"))).toMatch(/^Add your GST certificate\. The file you added looks like a different paper/);
    expect(nextStep(withSlot(2, "unreadable"))).toBe("Add a sharper copy of your cancelled cheque or bank letter.");
    expect(nextStep(withSlot(2, "reading"))).toMatch(/reading your cancelled cheque/);
  });
  it("ends with send, pointing at the list when something is left", () => {
    expect(nextStep(done)).toMatch(/Send my form/);
    expect(nextStep({ ...done, leftCount: 2 })).toMatch(/list at the end of the form/);
    expect(nextStep({ ...done, leftCount: null })).toMatch(/One moment/);
  });
  it("never repeats a typed number or says how a check went", () => {
    const states = ["empty", "reading", "doubt", "problem", "wrong", "unreadable", "read"] as const;
    for (const st of states)
      for (const left of [null, 0, 3])
        expect(nextStep({ ...withSlot(0, st), leftCount: left })).not.toMatch(/\d{4,}|pass|fail|match|flag/i);
  });
});

describe("form guide: notes", () => {
  it("gives the three tips for a blurry photo", () => {
    const n = paperNote("PAN card", { type: "photo", problems: ["blurry"] });
    expect(n.text).toBe("Your PAN card: This photo looks blurry. We may not be able to read it. To retake it:");
    expect(n.tips).toHaveLength(3);
  });
  it("names a wrong paper by its kind only", () => {
    expect(paperNote("Signed W-9", { type: "wrong", looksLike: "a bank paper" }).text).toBe(
      'The file in "Signed W-9" looks like a bank paper, not your signed W-9. Please add the right one.',
    );
    expect(paperNote("PAN card", { type: "wrong", looksLike: null }).text).toMatch(/a different paper/);
  });
  it("never shows what was read", () => {
    expect(paperNote("PAN card", { type: "read" }).text).toBe("We read your PAN card. Check what we found under it on the form.");
  });
});

import type { GoogleGenAI } from "@google/genai";
import { writeEndNote } from "@/lib/ai/write-message";

describe("form guide: Gemini's note at the end of the form", () => {
  const fake = (text: string) => ({ interactions: { create: async () => ({ output_text: text }) } }) as unknown as GoogleGenAI;
  const broken = () => ({ interactions: { create: async () => { throw new Error("busy"); } } }) as unknown as GoogleGenAI;
  const asks = [
    { text: "We could not read the name and PAN on your PAN card. Please send a clearer copy.", mention: ["PAN"] },
    { text: "Please add your GST certificate.", mention: ["GST"] },
  ];
  const secrets = ["50200048113370", "AAECC6142P"];
  it("shows a note that names every item", async () => {
    const text = "Almost done! Two things are left: a clearer copy of your PAN card, and your GST certificate. You can fix them now, or send the form and we will ask you later.";
    expect(await writeEndNote(asks, secrets, fake(text))).toBe(text);
  });
  it("drops a note that misses an item, repeats a number, or says how a check went", async () => {
    expect(await writeEndNote(asks, secrets, fake("Almost done! Please add your GST certificate."))).toBeNull();
    expect(await writeEndNote(asks, secrets, fake("Your PAN AAECC6142P is unclear and we need your GST certificate."))).toBeNull();
    expect(await writeEndNote(asks, secrets, fake("Your PAN card looks suspicious, and add your GST certificate."))).toBeNull();
  });
  it("asks Gemini nothing when nothing is left, and gives no note when Gemini is busy", async () => {
    expect(await writeEndNote([], secrets, broken())).toBeNull();
    expect(await writeEndNote(asks, secrets, broken())).toBeNull();
  });
});
