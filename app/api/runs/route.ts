import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { executeRun, startRun } from "@/lib/run";
import { getCase } from "@/lib/store";

export const maxDuration = 300;

/** Run again. Safe to press twice: a run that is still moving is reused. */
export async function POST(req: Request) {
  return guard(async () => {
    const caseId = str((await body(req)).caseId, 64);
    const c = await getCase(caseId);
    if (!c) throw new NotAllowed("We could not find this case.");
    if (c.status !== "pending") throw new NotAllowed("This case is already decided.");
    if (c.round < 1) throw new NotAllowed("The vendor has not sent the form yet.");
    const runId = await startRun(caseId);
    after(() => executeRun(runId));
    return ok({ runId });
  });
}
