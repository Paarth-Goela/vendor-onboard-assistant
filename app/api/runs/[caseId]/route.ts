import { connection } from "next/server";
import { guard, ok } from "@/lib/http";
import { latestRun } from "@/lib/run";

/** The vendor page asks for new steps every second while a run is going. */
export async function GET(_req: Request, ctx: RouteContext<"/api/runs/[caseId]">) {
  await connection();
  return guard(async () => ok({ run: await latestRun((await ctx.params).caseId) }));
}
