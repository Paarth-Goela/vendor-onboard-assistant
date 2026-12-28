import { after } from "next/server";
import { body, fail, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { cleanEmail, receive } from "@/lib/intake";
import { sql } from "@/lib/db";
import { readAnswers } from "@/lib/form-data";
import { isMissing, previewAsks } from "@/lib/draft";
import { executeRun } from "@/lib/run";
import { addHistory, caseByCode, getCase } from "@/lib/store";

export const maxDuration = 300;

/** Our own form is sent. Its papers were already read as they were added, so those readings are reused. */
export async function POST(req: Request) {
  return guard(async () => {
    const b = await body<{ code?: string; name?: string; answers?: Record<string, string>; ids?: string[]; draft?: string; email?: string; forced?: boolean }>(req);
    if (str(b.email, 254) && !cleanEmail(b.email)) return fail("Check your email address, or leave it empty.");
    const code = str(b.code, 20);
    const c = code ? await caseByCode(code) : null;
    if (code && !c) throw new NotAllowed("We could not find that case code. Check the link we sent you.");
    if (c && c.round > 0) throw new NotAllowed("We already have your form. Please reply in your messages instead.");
    if (!c && !str(b.name, 120)) return fail("Type your company's legal name.");
    const f = new FormData();
    for (const [k, v] of Object.entries(b.answers ?? {})) f.set(k, String(v));
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
    // "Send anyway": the vendor saw things that do not match and sent the form as it is. Code works the list out again here,
    // never trusting the browser's count, and the history says so for a person. Nothing is skipped: the run checks everything.
    const forced = b.forced === true ? [...new Set((await previewAsks(str(b.draft, 40), readAnswers(f), ids, str(b.name, 120) || c?.name || null)).asks.filter((x) => !isMissing(x)).map((x) => x.n))] : [];
    const out = await receive({ caseId: c?.id, source: "ours", answers: readAnswers(f), files: [], draftPaperIds: ids, draftCode: str(b.draft, 40), name: str(b.name, 120) || null, email: cleanEmail(b.email) });
    if (forced.length) await addHistory(out.caseId, "Vendor", `Sent anyway: before sending, the form showed that ${forced.length === 1 ? `check ${forced[0]} does` : `checks ${forced.slice(0, -1).join(", ")} and ${forced.at(-1)} do`} not match`);
    // Questions from the chat pane that the help text did not cover are now with the case, for a person.
    const db = await sql();
    const open = ((await db`select count(*)::int as n from messages where case_id = ${out.caseId} and kind = 'question' and for_person`) as { n: number }[])[0].n;
    if (open) await addHistory(out.caseId, "Vendor", `Asked ${open === 1 ? "a question" : `${open} questions`} in the chat pane that the help text does not cover. Saved for a person to answer`);
    after(() => executeRun(out.runId));
    return ok({ code: (await getCase(out.caseId))?.code });
  });
}
