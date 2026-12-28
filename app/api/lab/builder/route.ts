import { after } from "next/server";
import { guard, ok, fail } from "@/lib/http";
import { parseSpec, sendSpec } from "@/lib/builder";
import { MAX_BYTES } from "@/lib/papers/inspect";
import { executeRun } from "@/lib/run";
import type { IncomingFile } from "@/lib/intake";

export const maxDuration = 300;

/** Send a test built in the form builder. Uploaded files ride along, named by their field's ID. */
export async function POST(req: Request) {
  return guard(async () => {
    const form = await req.formData().catch(() => null);
    if (!form) return fail("We could not read that test.");
    let raw: unknown;
    try {
      raw = JSON.parse(String(form.get("spec") ?? "null"));
    } catch {
      return fail("We could not read that test.");
    }
    const spec = parseSpec(raw);
    const uploads = new Map<string, IncomingFile>();
    for (const [key, v] of form.entries()) {
      if (!key.startsWith("upload_") || typeof v === "string" || uploads.size >= 8) continue;
      const bytes = v.size > MAX_BYTES ? null : new Uint8Array(await v.arrayBuffer());
      uploads.set(key.slice(7), { name: v.name || "file", bytes, size: v.size, slot: null });
    }
    const out = await sendSpec(spec, uploads);
    after(() => executeRun(out.runId));
    return ok({ caseId: out.caseId });
  });
}
