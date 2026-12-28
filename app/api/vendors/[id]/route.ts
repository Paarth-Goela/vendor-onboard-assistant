import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { addNote, editVendor, setHold, writeToVendor } from "@/lib/manage";
import { executeRun } from "@/lib/run";

export const maxDuration = 300;

/** Managing one vendor: edit, note, write to them, hold. Every rule is checked here, never only on the screen. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return guard(async () => {
    const { id } = await ctx.params;
    const b = await body(req);
    switch (b.action) {
      case "edit": {
        const edit: { name?: string; contact?: string; email?: string } = {};
        if (typeof b.name === "string") edit.name = str(b.name, 120);
        if (typeof b.contact === "string") edit.contact = str(b.contact, 80);
        if (typeof b.email === "string") edit.email = str(b.email, 254);
        const runId = await editVendor(id, edit);
        if (runId) after(() => executeRun(runId));
        return ok({ rerun: Boolean(runId) });
      }
      case "note":
        await addNote(id, str(b.text, 2000));
        return ok();
      case "write":
        await writeToVendor(id, str(b.text, 2000));
        return ok();
      case "hold":
        await setHold(id, true, str(b.reason, 300));
        return ok();
      case "unhold":
        await setHold(id, false, str(b.reason, 300));
        return ok();
      default:
        throw new NotAllowed("Unknown action.");
    }
  });
}
