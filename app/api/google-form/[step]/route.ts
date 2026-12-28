import { after } from "next/server";
import { fail, guard, ok, sameSecret } from "@/lib/http";
import { filePart, finishParts, startPart } from "@/lib/google";
import { executeRun } from "@/lib/run";
import { setting } from "@/lib/settings";

export const maxDuration = 300;

/** The Google Form script calls start, file (once per file), then finish. Each can safely arrive twice. */
export async function POST(req: Request, ctx: RouteContext<"/api/google-form/[step]">) {
  return guard(async () => {
    if (!sameSecret(req.headers.get("x-form-secret"), setting("FORM_SECRET"))) return fail("Not allowed.", 401);
    const { step } = await ctx.params;
    const form = await req.formData().catch(() => null);
    if (!form) return fail("We could not read that.");
    const responseId = String(form.get("responseId") ?? "").slice(0, 200);
    if (!responseId) return fail("No response ID.");
    if (step === "start") {
      await startPart(responseId, String(form.get("answers") ?? "{}").slice(0, 20_000));
    } else if (step === "file") {
      const idx = Number(form.get("index"));
      if (!Number.isInteger(idx) || idx < 0 || idx > 20) return fail("Bad file number.");
      const f = form.get("file");
      const bytes = f && typeof f !== "string" ? new Uint8Array(await f.arrayBuffer()) : null;
      await filePart(responseId, idx, String(form.get("question") ?? ""), String(form.get("name") ?? "file"), form.get("tooBig") === "true", bytes);
    } else if (step === "finish") {
      const out = await finishParts(responseId);
      if (out) after(() => executeRun(out.runId));
    } else return fail("Unknown step.", 404);
    return ok();
  });
}
