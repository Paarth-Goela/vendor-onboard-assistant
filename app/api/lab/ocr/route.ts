import { connection } from "next/server";
import { fail, guard, ok } from "@/lib/http";
import { inspect, MAX_BYTES } from "@/lib/papers/inspect";
import { MIN_NUMBER, MIN_WORD, ocrFile } from "@/lib/papers/ocr";
import { pdfText, readingFromText } from "@/lib/papers/read-text";
import { knownPaper } from "@/lib/known-papers";
import { sha256 } from "@/lib/samples/papers";

export const maxDuration = 60;

const PROBLEM: Record<string, string> = {
  too_big: `That file is over ${MAX_BYTES / 1024 / 1024} MB.`,
  wrong_file_type: "Use a PDF, JPG or PNG.",
  locked: "That PDF is locked with a password.",
  too_many_pages: "That PDF has too many pages.",
  damaged: "That PDF could not be opened.",
};

/**
 * Test lab only: the OCR checker. Runs OCR on one file and shows everything it saw, with no AI.
 * The file is not saved anywhere, and Gemini is never asked. It uses the same rules as a real reading,
 * so what it says is exactly what the app would do with that file.
 */
export async function POST(req: Request) {
  await connection();
  return guard(async () => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return fail("Choose a file first.");
    if (file.size > MAX_BYTES) return fail(PROBLEM.too_big);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const look = await inspect(bytes, file.size);
    if (look.problem) return fail(PROBLEM[look.problem] ?? "That file cannot be read.");

    // A file in our database (a sample paper or the test dataset) is not read at all, exactly as in the app:
    // its stored fields are used, matched by the file's exact contents, never its name.
    const known = await knownPaper(await sha256(bytes));
    if (known) return ok({ known: { label: known.label, source: known.source, reading: known.reading } });

    // For a PDF, say first whether its own text would already have been enough, as in the app.
    let pdfOwnText: "read" | "not_sure" | "none" | null = null;
    if (look.mime === "application/pdf") {
      const text = await pdfText(bytes).catch(() => null);
      pdfOwnText = !text ? "none" : readingFromText(text) ? "read" : "not_sure";
    }

    const started = Date.now();
    const out = await ocrFile({ bytes, mime: look.mime! }).catch(() => null);
    if (!out) return fail("OCR could not open that file.");
    return ok({
      ms: Date.now() - started,
      minWord: MIN_WORD,
      minNumber: MIN_NUMBER,
      pdfOwnText,
      lines: out.lines.map((l) => ({ text: l.text.trim(), conf: Math.round(l.conf) })).filter((l) => l.text),
      reading: out.verdict.reading,
      reason: out.verdict.reason,
    });
  });
}
