import { connection } from "next/server";
import { body, fail, guard, ok, str } from "@/lib/http";
import { inspect, MAX_BYTES } from "@/lib/papers/inspect";
import { readByOcr } from "@/lib/papers/ocr";
import { pdfText, readingFromText } from "@/lib/papers/read-text";
import { parseReading, WANTS } from "@/lib/ai/read-paper";
import { sha256 } from "@/lib/samples/papers";
import { addKnown, knownPaper, KnownRefused, listKnown, removeKnown } from "@/lib/known-papers";
import { loadReference } from "@/lib/reference";

export const maxDuration = 60;

const PROBLEM: Record<string, string> = {
  too_big: `That file is over ${MAX_BYTES / 1024 / 1024} MB.`,
  wrong_file_type: "Use a PDF, JPG or PNG.",
  locked: "That PDF is locked with a password.",
  too_many_pages: "That PDF has too many pages.",
  damaged: "That PDF could not be opened.",
};

/** Test lab only: the built-in data in the database, and the known papers a tester added. */
export async function GET() {
  await connection();
  return guard(async () => {
    const [known, ref] = await Promise.all([listKnown(), loadReference()]);
    return ok({ known, ref, wants: WANTS });
  });
}

/**
 * Test lab only. Add a file as a known paper: "read" fills in what plain code can read (a PDF's own text, then OCR;
 * never Gemini), and "save" keeps the fields a person checked and typed, under the file's exact fingerprint.
 * From then on that exact file is read from the database, labelled "Saved reading". The checks still run on it.
 */
export async function POST(req: Request) {
  await connection();
  return guard(async () => {
    if (!req.headers.get("content-type")?.includes("multipart/form-data")) {
      const b = await body(req);
      if (b.action !== "delete") return fail("We could not read that request.");
      const hash = str(b.sha256, 64);
      if (!/^[0-9a-f]{64}$/.test(hash)) return fail("That is not a known paper.");
      await removeKnown(hash);
      return ok();
    }
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return fail("Choose a file first.");
    if (file.size > MAX_BYTES) return fail(PROBLEM.too_big);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const look = await inspect(bytes, file.size);
    if (look.problem) return fail(PROBLEM[look.problem] ?? "That file cannot be read.");
    const hash = await sha256(bytes);

    if (form!.get("action") === "save") {
      const label = str(form!.get("label"), 120);
      if (label.length < 3) return fail("Give it a name, so you can find it later.");
      let reading;
      try {
        reading = parseReading(String(form!.get("reading") ?? ""));
      } catch {
        return fail("We could not read those fields. Please try again.");
      }
      try {
        await addKnown(hash, label, reading);
      } catch (err) {
        if (err instanceof KnownRefused) return fail(err.message, 409);
        throw err;
      }
      return ok({ sha256: hash });
    }

    const already = await knownPaper(hash);
    if (already) return ok({ sha256: hash, already: { label: already.label, source: already.source }, prefill: already.reading });
    let prefill = null;
    let by: "pdf-text" | "ocr" | null = null;
    if (look.mime === "application/pdf") {
      const text = await pdfText(bytes).catch(() => null);
      prefill = text ? readingFromText(text) : null;
      if (prefill) by = "pdf-text";
    }
    if (!prefill) {
      prefill = await readByOcr({ bytes, mime: look.mime! }).catch(() => null);
      if (prefill) by = "ocr";
    }
    return ok({ sha256: hash, prefill, by });
  });
}
