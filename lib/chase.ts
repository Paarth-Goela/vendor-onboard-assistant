import { sql } from "@/lib/db";
import { REMINDER } from "@/lib/ai/write-message";
import { addHistory, addMessage, getCase } from "@/lib/store";

/**
 * Reminders on days 3 and 7, and a person takes over on day 10.
 * The daily cron and the test lab's "skip ahead" button both call chase().
 */
export async function chase(caseId: string, skipAhead = false): Promise<string> {
  const c = await getCase(caseId);
  if (!c || c.status !== "pending" || c.waiting_on !== "vendor" || c.handed_over || !c.last_ask_at) return "Nothing to chase";
  const waited = Math.floor((Date.now() - new Date(c.last_ask_at).getTime()) / 86_400_000);
  const day = skipAhead ? [3, 7, 10][Math.min(c.reminders, 2)] : waited;
  const db = await sql();
  if (skipAhead) await addHistory(caseId, "Test lab", `Skipped ahead to day ${day} with no reply`);
  if (day >= 10 && c.reminders >= 2) {
    await db`update cases set handed_over = true, waiting_on = 'person', updated_at = now() where id = ${caseId}`;
    await addHistory(caseId, "System", "No reply for 10 days. A person takes over");
    return "Handed to a person";
  }
  if (day >= 7 && c.reminders === 1) {
    await addMessage(caseId, "assistant", REMINDER(7), { kind: "reminder", writtenBy: "fixed" });
    await db`update cases set reminders = 2, updated_at = now() where id = ${caseId}`;
    await addHistory(caseId, "Assistant", "Sent the day 7 reminder");
    return "Day 7 reminder sent";
  }
  if (day >= 3 && c.reminders === 0) {
    await addMessage(caseId, "assistant", REMINDER(3), { kind: "reminder", writtenBy: "fixed" });
    await db`update cases set reminders = 1, updated_at = now() where id = ${caseId}`;
    await addHistory(caseId, "Assistant", "Sent the day 3 reminder");
    return "Day 3 reminder sent";
  }
  return "Nothing due yet";
}

/** The daily job: chase every waiting case, and wipe files older than 22 hours (so always under 48). */
export async function daily(): Promise<{ chased: number; wiped: number }> {
  const db = await sql();
  const waiting = (await db`select id from cases where status = 'pending' and waiting_on = 'vendor' and not handed_over`) as { id: string }[];
  let chased = 0;
  for (const w of waiting) if ((await chase(w.id)) !== "Nothing due yet") chased += 1;
  const wiped = (await db`update papers set data = null, wiped_at = now()
                          where data is not null and created_at < now() - interval '22 hours' returning id`) as unknown[];
  return { chased, wiped: wiped.length };
}
