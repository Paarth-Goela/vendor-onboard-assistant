import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { chase } from "@/lib/chase";
import { sendPaperAsReply } from "@/lib/lab";
import { executeRun } from "@/lib/run";
import { addHistory, getCase, setSetting } from "@/lib/store";
import { sql } from "@/lib/db";
import { deleteTest, parseSpec, runSaved, saveTest } from "@/lib/builder";

export const maxDuration = 300;

/** The test lab's controls. None of these are on the real screens. */
export async function POST(req: Request) {
  return guard(async () => {
    const b = await body(req);
    const caseId = str(b.caseId, 64);
    switch (b.action) {
      case "mode": {
        const mode = b.mode === "saved" ? "saved" : "live";
        await setSetting("reading_mode", mode);
        return ok({ mode });
      }
      case "skip": {
        return ok({ said: await chase(caseId, true) });
      }
      case "paper": {
        const c = await getCase(caseId);
        if (!c || c.status !== "pending") throw new NotAllowed("Pick an open case first.");
        const out = await sendPaperAsReply(caseId, str(b.paperId, 120));
        after(() => executeRun(out.runId));
        return ok({ caseId });
      }
      case "hide-samples": {
        await setSetting("hide_samples", Boolean(b.hide));
        return ok();
      }
      case "save-test":
        return ok({ id: await saveTest(parseSpec(b.spec), b.id ? str(b.id, 64) : undefined) });
      case "run-test": {
        const out = await runSaved(str(b.id, 64));
        after(() => executeRun(out.runId));
        return ok({ caseId: out.caseId });
      }
      case "run-all": {
        const db = await sql();
        const ids = ((await db`select id from lab_tests order by created_at limit 20`) as { id: string }[]).map((r) => r.id);
        const runs: string[] = [];
        for (const id of ids) runs.push((await runSaved(id)).runId);
        after(async () => {
          for (const r of runs) await executeRun(r); // one at a time, to stay inside Gemini's free limit
        });
        return ok({ count: ids.length });
      }
      case "delete-test":
        await deleteTest(str(b.id, 64));
        return ok();
      case "note": {
        await addHistory(caseId, "Test lab", str(b.text, 200));
        return ok();
      }
      default:
        throw new NotAllowed("Unknown action.");
    }
  });
}
