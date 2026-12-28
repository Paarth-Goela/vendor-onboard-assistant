import { connection } from "next/server";
import { fail, guard, ok, sameSecret } from "@/lib/http";
import { daily } from "@/lib/chase";
import { setting } from "@/lib/settings";

export const maxDuration = 300;

/** Once a day: reminders on days 3 and 7, and a person on day 10. Files are kept, never wiped. */
export async function GET(req: Request) {
  await connection(); // always run on request, never built ahead of time
  return guard(async () => {
    if (!sameSecret(req.headers.get("authorization"), `Bearer ${setting("CRON_SECRET")}`)) return fail("Not allowed.", 401);
    return ok(await daily());
  });
}
