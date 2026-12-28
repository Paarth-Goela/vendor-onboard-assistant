import { after } from "next/server";
import { guard, ok, fail } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { receive } from "@/lib/intake";
import { executeRun } from "@/lib/run";
import { addHistory, addMessage, caseByCode } from "@/lib/store";
import { readFiles, readAnswers } from "@/lib/form-data";

export const maxDuration = 300;

/** A reply from the vendor: words, picked answers and papers. It can never approve or skip a check. */
export async function POST(req: Request) {
  return guard(async () => {
    const form = await req.formData().catch(() => null);
    if (!form) return fail("We could not read that reply.");
    const c = await caseByCode(String(form.get("code") ?? ""));
    if (!c) throw new NotAllowed("We could not find that case code.");
    if (c.round < 1) throw new NotAllowed("Please send the form first.");
    const message = String(form.get("message") ?? "").trim().slice(0, 2000);
    if (c.status !== "pending") {
      // The rejection message says "reply here". Keep the words for a person. Nothing is checked or reopened.
      if (!message) throw new NotAllowed("Write a reply first.");
      await addMessage(c.id, "vendor", message);
      await addHistory(c.id, "Vendor", "Replied after the decision. A person should read it");
      return ok({ ok: true });
    }
    const files = await readFiles(form);
    const answers = readAnswers(form);
    if (!message && !files.length && !Object.values(answers).some(Boolean)) throw new NotAllowed("Write a reply or add a paper first.");
    const out = await receive({ caseId: c.id, source: c.source, answers, message, files });
    after(() => executeRun(out.runId));
    return ok({ ok: true });
  });
}
