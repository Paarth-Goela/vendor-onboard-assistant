import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { nextStoryStep, startStory } from "@/lib/lab";
import { executeRun } from "@/lib/run";

export const maxDuration = 300;

/** A sample button: make that vendor and send its form, through the same reading and checks as a real one. */
export async function POST(req: Request) {
  return guard(async () => {
    const b = await body(req);
    const out = b.caseId ? await nextStoryStep(str(b.caseId, 64)) : await startStory(str(b.story, 40));
    after(() => executeRun(out.runId));
    return ok({ caseId: out.caseId });
  });
}
