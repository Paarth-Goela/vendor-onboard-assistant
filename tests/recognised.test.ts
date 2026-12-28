import { afterAll, describe, expect, it } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { readPaper } from "@/lib/ai/read-paper";
import { stopOcr } from "@/lib/papers/ocr";
import { samplePapers, sha256 } from "@/lib/samples/papers";

/**
 * A file from our sample collection is recognised by a fingerprint of its contents (never its name, which anyone can change),
 * and its stored data is filled in, in live mode too. Since 28 Dec 2026 (the user's choice) it is not read at all: no PDF text,
 * no OCR, no Gemini. The fourteen checks then run on it as on any paper.
 */
afterAll(stopOcr);

// A stand-in Gemini that fails the test if it is ever asked.
let asked = 0;
const noGemini = { interactions: { create: async () => { asked++; throw new Error("Gemini must not be asked"); } } } as unknown as GoogleGenAI;

const read = async (id: string, bytes?: Uint8Array) => {
  const p = samplePapers().find((x) => x.id === id)!;
  const b = bytes ?? (await p.draw());
  return { p, out: await readPaper({ bytes: b, mime: id.endsWith(".pdf") ? "application/pdf" : "image/jpeg", sha256: await sha256(b) }, "live", noGemini) };
};

describe("a file from our collection, in live mode", { timeout: 120_000 }, () => {
  it("a photo OCR is not sure of gets its stored data, never Gemini, and says Saved reading", async () => {
    asked = 0;
    const { p, out } = await read("coromandel/gst-certificate-photo.jpg");
    expect(asked).toBe(0);
    expect(out.saved).toBe(true);
    expect(out.reading).toEqual(p.reading);
    expect(out.note).toMatch(/Saved reading/);
  });
  it("a known paper plain code could read is still not read: its stored fields are used at once", async () => {
    const { p, out } = await read("coromandel/cheque.pdf");
    expect(out.saved).toBe(true);
    expect(out.model).toBeNull();
    expect(out.reading).toEqual(p.reading);
    expect(out.note).toMatch(/not read by OCR or AI/);
  });
  it("every sample paper ends with its stored data or an identical reading, and Gemini is never asked", async () => {
    asked = 0;
    for (const p of samplePapers()) {
      if (!p.reading) continue;
      let bytes: Uint8Array;
      try { bytes = await p.draw(); } catch { continue; }
      const { out } = await read(p.id, bytes);
      expect([p.id, out.reading?.docType, out.reading?.fields]).toEqual([p.id, p.reading.docType, p.reading.fields]);
    }
    expect(asked).toBe(0);
  });
  it("a file that is not ours is not recognised: one changed byte and it goes to Gemini", async () => {
    asked = 0;
    const p = samplePapers().find((x) => x.id === "coromandel/gst-certificate-photo.jpg")!;
    const b = new Uint8Array(await p.draw());
    b[b.length - 3] ^= 1; // the same picture, one byte different: not our file
    const { out } = await read(p.id, b);
    expect(asked).toBeGreaterThan(0);
    expect(out.saved).toBe(false);
  });
});
