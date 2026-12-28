import { sql } from "@/lib/db";
import { NotAllowed } from "@/lib/decide";
import { addHistory } from "@/lib/store";

/** Who deletes a file. There is no sign-in (a known limit), so it is the same name the decisions use. */
const WHO = "You";

/**
 * A person deletes one file, with a reason. The file itself is gone for good. Its row, its readings and the
 * check results stay, and the history says who deleted it, when and why. Nothing else changes.
 */
export async function deleteFile(paperId: string, reason: string): Promise<void> {
  const why = reason.trim();
  if (why.length < 3) throw new NotAllowed("Type a reason for deleting this file.");
  const db = await sql();
  const rows = (await db`update papers set data = null, deleted_at = now(), deleted_by = ${WHO}, deleted_reason = ${why}
                         where id = ${paperId} and case_id is not null and deleted_at is null
                         returning case_id, file_name`) as { case_id: string; file_name: string }[];
  if (!rows.length) throw new NotAllowed("This file was already deleted, or we could not find it.");
  await addHistory(rows[0].case_id, WHO, `Deleted the file "${rows[0].file_name.slice(0, 60)}": ${why}`);
}
