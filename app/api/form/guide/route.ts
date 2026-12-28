import { connection } from "next/server";
import { body, fail, guard, ok, str } from "@/lib/http";
import { previewAsks } from "@/lib/draft";
import { readAnswers } from "@/lib/form-data";
import { readingMode } from "@/lib/store";
import { writeEndNote } from "@/lib/ai/write-message";

export const maxDuration = 60;
const DRAFT = /^[a-f0-9-]{36}$/;

/**
 * The form guide's note at the end of the form. Code finds what is left, using the same fourteen checks;
 * Gemini only puts those items into one friendly note. With saved readings on, Gemini is not asked.
 */
export async function POST(req: Request) {
  await connection();
  return guard(async () => {
    const b = await body<{ draft?: string; answers?: Record<string, string>; ids?: string[]; name?: string }>(req);
    const draft = str(b.draft, 40);
    if (!DRAFT.test(draft)) return fail("This form has expired. Please reload the page.");
    const f = new FormData();
    for (const [k, v] of Object.entries(b.answers ?? {})) f.set(k, String(v));
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
    const { asks, secrets } = await previewAsks(draft, readAnswers(f), ids, str(b.name, 120) || null);
    if (!asks.length || (await readingMode()) === "saved") return ok({ note: null });
    return ok({ note: await writeEndNote(asks, secrets) });
  });
}
