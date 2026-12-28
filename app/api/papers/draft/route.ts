import { connection } from "next/server";
import { body, fail, guard, ok, str } from "@/lib/http";
import type { Kind } from "@/lib/checks/types";
import { addDraft, draftSummary, preview } from "@/lib/draft";
import { readAnswers } from "@/lib/form-data";
import { MAX_BYTES } from "@/lib/papers/inspect";

export const maxDuration = 120;

/** What the browser's sharpness check said. Kept for our team only; it never decides a check. */
function sharpnessFrom(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  try {
    const s = JSON.parse(raw) as Record<string, unknown>;
    const problems = Array.isArray(s.problems) ? s.problems.filter((x) => x === "blurry" || x === "dark" || x === "cut_off") : [];
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    return { problems, sharpness: num(s.sharpness), brightness: num(s.brightness), sentAnyway: problems.length > 0 };
  } catch {
    return null;
  }
}
const KINDS: Kind[] = ["pan", "gst", "w9", "bank"];
const DRAFT = /^[a-f0-9-]{36}$/;

/** Our own form: read one paper as it is added (multipart), or preview what is left (JSON). */
export async function POST(req: Request) {
  await connection();
  return guard(async () => {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const b = await body<{ draft?: string; answers?: Record<string, string>; ids?: string[]; name?: string }>(req);
      const draft = str(b.draft, 40);
      if (!DRAFT.test(draft)) return fail("This form has expired. Please reload the page.");
      const f = new FormData();
      for (const [k, v] of Object.entries(b.answers ?? {})) f.set(k, String(v));
      const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
      return ok({ left: await preview(draft, readAnswers(f), ids, str(b.name, 120) || null) });
    }
    const form = await req.formData().catch(() => null);
    if (!form) return fail("We could not read that file.");
    const draft = String(form.get("draft") ?? "");
    if (!DRAFT.test(draft)) return fail("This form has expired. Please reload the page.");
    const slot = KINDS.find((k) => k === form.get("slot"));
    const file = form.get("file");
    if (!slot || !file || typeof file === "string") return fail("Choose a file first.");
    const bytes = file.size > MAX_BYTES ? null : new Uint8Array(await file.arrayBuffer());
    const id = await addDraft(draft, slot, { name: file.name || "file", bytes, size: file.size }, sharpnessFrom(form.get("sharpness")));
    return ok({ paper: await draftSummary(draft, id) });
  });
}
