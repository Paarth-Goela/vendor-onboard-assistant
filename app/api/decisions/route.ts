import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { NotAllowed, accept, addContact, approve, confirmChange, confirmOutside, refuseChange, reject } from "@/lib/decide";
import { executeRun } from "@/lib/run";

export const maxDuration = 300;

/** Every decision is a person's click. The rules are checked again here, never only on the screen. */
export async function POST(req: Request) {
  return guard(async () => {
    const b = await body(req);
    const caseId = str(b.caseId, 64);
    const reason = str(b.reason, 500);
    switch (b.action) {
      case "approve":
        await approve(caseId, reason);
        break;
      case "reject":
        await reject(caseId, reason);
        break;
      case "accept": {
        const runId = await accept(caseId, Number(b.n), reason);
        if (runId) after(() => executeRun(runId));
        break;
      }
      case "confirm-reg":
        await confirmOutside(caseId, "reg");
        break;
      case "confirm-bank":
        await confirmOutside(caseId, "bank");
        break;
      case "contact":
        await addContact(caseId, str(b.contact, 80));
        break;
      case "change-confirmed": {
        const runId = await confirmChange(caseId);
        after(() => executeRun(runId));
        break;
      }
      case "change-refused": {
        const runId = await refuseChange(caseId);
        after(() => executeRun(runId, { messageSent: true }));
        break;
      }
      default:
        throw new NotAllowed("Unknown action.");
    }
    return ok();
  });
}
