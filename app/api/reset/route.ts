import { body, guard, ok } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { reset } from "@/lib/lab";

export const maxDuration = 120;

/** Clear every case made only of sample papers (a real vendor's files stay), then add Kaveri and Lakeshore back as approved "Sample history". */
export async function POST(req: Request) {
  return guard(async () => {
    if ((await body(req)).confirm !== "RESET") throw new NotAllowed("Type RESET to confirm.");
    await reset();
    return ok();
  });
}
