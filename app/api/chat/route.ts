import { connection } from "next/server";
import { body, fail, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { answerQuestion, matchWords } from "@/lib/ai/answer-question";
import { NO_ANSWER } from "@/lib/data/help";
import { sql } from "@/lib/db";
import { addHistory, caseByCode, readingMode } from "@/lib/store";

export const maxDuration = 60;
const DRAFT = /^[a-f0-9-]{36}$/;
const A_DAY = 30; // questions a day, per case or per form

/**
 * The chat pane asks a question. It is answered from the fixed help text only, or saved for a person.
 * Before the form is sent, it is kept with the form's draft. After, it is part of the case's conversation.
 */
export async function POST(req: Request) {
  await connection();
  return guard(async () => {
    const b = await body<{ code?: string; draft?: string; question?: string }>(req, 4_000);
    const question = str(b.question, 500);
    if (!question) return fail("Type your question first.");
    const code = str(b.code, 20);
    const c = code ? await caseByCode(code) : null;
    if (code && !c) return fail("We could not find that case code. Check the link we sent you.");
    const draft = str(b.draft, 40);
    if (!c && !DRAFT.test(draft)) return fail("This form has expired. Please reload the page.");

    const db = await sql();
    const asked = c
      ? ((await db`select count(*)::int as n from messages where case_id = ${c.id} and kind = 'question' and created_at > now() - interval '1 day'`) as { n: number }[])
      : ((await db`select count(*)::int as n from messages where draft_code = ${draft} and kind = 'question' and created_at > now() - interval '1 day'`) as { n: number }[]);
    if (asked[0].n >= A_DAY) throw new NotAllowed(`You can ask up to ${A_DAY} questions a day. Our team can help: write to us in your messages.`);

    // With "Use saved readings" on in the test lab, Gemini is not asked: plain code matches the words instead.
    const a = (await readingMode()) === "saved" ? ((e) => (e ? { text: e.answer, entry: e.id, by: "words" as const } : { text: NO_ANSWER, entry: null, by: "none" as const }))(matchWords(question)) : await answerQuestion(question);
    const forPerson = a.entry === null;
    const caseId = c?.id ?? null;
    const draftCode = c ? null : draft;
    await db`insert into messages (case_id, draft_code, who, body, kind, for_person) values (${caseId}, ${draftCode}, 'vendor', ${question}, 'question', ${forPerson})`;
    await db`insert into messages (case_id, draft_code, who, body, kind, written_by) values (${caseId}, ${draftCode}, 'assistant', ${a.text}, 'help', ${a.entry ? `help:${a.entry}` : "fixed"})`;
    if (c && forPerson) await addHistory(c.id, "Vendor", "Asked a question the help text does not cover. It is saved for a person to answer");
    return ok({ answer: a.text, saved: forPerson });
  });
}
