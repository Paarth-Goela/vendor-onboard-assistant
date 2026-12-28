import type { Answers, Kind } from "@/lib/checks/types";
import { newId, sql } from "@/lib/db";
import { DAILY_PAPERS, inspect } from "@/lib/papers/inspect";
import { sha256 } from "@/lib/samples/papers";
import { EMPTY_ANSWERS, caseByCode, getCase, newCode, type CaseRow, type Source } from "@/lib/store";
import { startRun } from "@/lib/run";
import { accountShape } from "@/lib/checks/formats";

/** A file as it arrives. bytes is null when the sender already knew it was too big. */
export interface IncomingFile {
  name: string;
  bytes: Uint8Array | null;
  size: number;
  slot: Kind | null;
}

export interface Incoming {
  caseId?: string;
  code?: string | null;
  source: Source;
  answers: Partial<Answers>;
  extras?: { label: string; value: string }[];
  message?: string;
  files: IncomingFile[];
  draftPaperIds?: string[]; // our own form: papers already read while the vendor filled it in
  draftCode?: string; // the form's own draft token. Only its drafts can be attached
  outsideId?: string; // the Google Form's response ID, so the same form is never counted twice
  name?: string | null; // a company name, when there is no case yet
  lab?: CaseRow["lab"];
  sampleKey?: string; // test lab only: which sample vendor this is
  email?: string | null; // where alerts go. Kept from the first form that gives one
}

/** A plain email address, or null. Only for alerts, which carry a link and nothing else. */
export { cleanEmail } from "@/lib/form-fields";
import { cleanEmail } from "@/lib/form-fields";

const clean = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim().slice(0, 200) : null);

/** Only the answers the form actually gave. Empty answers never wipe earlier ones on a reply. */
function given(a: Partial<Answers>): Partial<Answers> {
  const out: Partial<Answers> = {};
  for (const [k, v] of Object.entries(a) as [keyof Answers, unknown][]) {
    if (v === null || v === undefined || v === "") continue;
    (out as Record<string, unknown>)[k] = typeof v === "string" ? clean(v) : v;
  }
  if (out.account1) out.account1 = out.account1.replace(/[\s-]/g, "");
  if (out.account2) out.account2 = out.account2.replace(/[\s-]/g, "");
  return out;
}

async function papersToday(caseRow: Pick<CaseRow, "id" | "contact" | "source">): Promise<number> {
  const db = await sql();
  const rows = caseRow.contact || caseRow.source !== "google"
    ? ((await db`select count(*)::int as n from papers where case_id = ${caseRow.id} and created_at > now() - interval '1 day'`) as { n: number }[])
    : ((await db`select count(*)::int as n from papers p join cases c on c.id = p.case_id
                 where c.contact is null and p.created_at > now() - interval '1 day'`) as { n: number }[]);
  return rows[0]?.n ?? 0;
}

/**
 * Save what arrived, exactly as sent, and start a run. The caller answers the sender at once and runs the
 * work in after(). A second form with a known case code is a reply, so it cannot reset check 12.
 */
export async function receive(i: Incoming): Promise<{ caseId: string; runId: string; round: number }> {
  const db = await sql();
  const found = i.caseId ? await getCase(i.caseId) : i.code ? await caseByCode(i.code) : null;
  if (found && found.status !== "pending") throw new Error("This case is already decided.");
  // A new case is made in the same step as its submission, so a failure never leaves an empty case behind.
  const c = found ?? {
    id: newId(),
    code: newCode(),
    contact: null,
    source: i.source,
    round: 0,
    answers: EMPTY_ANSWERS,
    extras: [] as CaseRow["extras"],
    baseline: { accounts: [], bankCode: null, confirmedWith: null } as CaseRow["baseline"],
  };

  const round = c.round + 1;
  const isReply = c.round > 0;
  const incoming = given(i.answers);
  const answers: Answers = isReply ? { ...EMPTY_ANSWERS, ...c.answers, ...incoming } : { ...EMPTY_ANSWERS, ...incoming };
  if (incoming.nameReason) answers.nameReasonRound = round;

  // Look at every file before anything is saved. Then save it all in one transaction: all of it or none.
  const writes = [];
  if (!found) {
    writes.push(db`insert into cases (id, code, name, contact, source, sample_key, lab, answers)
                   values (${c.id}, ${c.code}, ${clean(i.name)}, null, ${i.source}, ${i.sampleKey ?? null},
                           ${i.lab ? JSON.stringify(i.lab) : null}, ${JSON.stringify(EMPTY_ANSWERS)})`);
  }
  const submissionId = newId();
  writes.push(db`insert into submissions (id, case_id, kind, outside_id, source, answers, message, round, status)
                 values (${submissionId}, ${c.id}, ${isReply ? "reply" : "form"}, ${i.outsideId ?? null}, ${i.source},
                         ${JSON.stringify({ ...i.answers, extras: i.extras ?? [] })}, ${i.message ?? null}, ${round}, 'done')`);

  let used = await papersToday(c);
  const names: string[] = [];
  let refusedForLimit = 0;
  let ord = 0;
  for (const f of i.files) {
    if (used >= DAILY_PAPERS) {
      refusedForLimit += 1;
      continue;
    }
    used += 1;
    ord += 1;
    const look = await inspect(f.bytes, f.size);
    const hash = f.bytes ? await sha256(f.bytes) : null;
    const keep = f.bytes && !look.problem ? Buffer.from(f.bytes).toString("base64") : null;
    writes.push(db`insert into papers (id, case_id, submission_id, part, round, ord, slot, file_name, mime, size, sha256, problem, data)
                   values (${newId()}, ${c.id}, ${submissionId}, ${ord}, ${round}, ${ord}, ${isReply ? null : f.slot}, ${f.name.slice(0, 120)},
                           ${look.mime}, ${f.size}, ${hash}, ${look.problem}, decode(${keep}, 'base64'))`);
    names.push(f.name.slice(0, 60));
  }
  const draftIds = i.draftPaperIds ?? [];
  const drafts = draftIds.length
    ? ((await db`select id, file_name from papers where id = any(${draftIds}) and case_id is null and draft_code = ${i.draftCode ?? ""}`) as {
        id: string;
        file_name: string;
      }[])
    : [];
  for (const d of drafts) {
    ord += 1;
    writes.push(db`update papers set case_id = ${c.id}, submission_id = ${submissionId}, round = ${round}, ord = ${ord},
                        draft_code = null, slot = case when ${isReply} then null else slot end
                   where id = ${d.id} and case_id is null and draft_code = ${i.draftCode ?? ""}`);
    names.push(d.file_name);
  }

  // Questions asked in the chat pane before sending join the case, so the inbox is the same conversation.
  if (i.draftCode) writes.push(db`update messages set case_id = ${c.id}, draft_code = null where draft_code = ${i.draftCode} and case_id is null`);

  const extras = isReply ? [...(c.extras ?? []), ...(i.extras ?? [])] : (i.extras ?? []);
  const baseline = c.round === 0
    ? {
        // Only numbers shaped like an account. A slip such as "12" is asked about by check 5, never kept as the first account.
        accounts: [...new Set([answers.account1, answers.account2].filter((x): x is string => Boolean(x) && accountShape(x!, answers.office ?? answers.country) === "ok"))],
        bankCode: null,
        confirmedWith: null,
      }
    : c.baseline;
  writes.push(db`update cases set round = ${round}, answers = ${JSON.stringify(answers)}, extras = ${JSON.stringify(extras.slice(0, 40))},
                        baseline = ${JSON.stringify(baseline)}, name = coalesce(name, ${clean(i.name)}), email = coalesce(email, ${cleanEmail(i.email)}),
                        waiting_on = null, lab = coalesce(${i.lab ? JSON.stringify(i.lab) : null}::jsonb, lab), updated_at = now()
                 where id = ${c.id}`);

  const where = { google: "Google Form", ours: "Our form", sample: "Sample" }[i.source];
  const count = names.length === 1 ? "1 paper" : `${names.length} papers`;
  const note = (who: string, body: string) => db`insert into history (case_id, who, body) values (${c.id}, ${who}, ${body})`;
  const say = (body: string, files: string[], kind: string | null) =>
    db`insert into messages (case_id, who, body, files, kind) values (${c.id}, ${kind ? "assistant" : "vendor"}, ${body}, ${JSON.stringify(files)}, ${kind})`;
  if (isReply) {
    writes.push(say(i.message?.trim() || (names.length ? "Papers attached." : "Answers updated."), names, null));
    writes.push(note("Vendor", `Reply received with ${count}${i.source === "sample" ? " (test lab)" : ""}`));
  } else {
    writes.push(note("Vendor", `${where === "Sample" ? "Form sent from the test lab" : `${where} received`} with ${count}`));
  }
  if (refusedForLimit) {
    writes.push(say(`We can take at most ${DAILY_PAPERS} papers a day. Please send the rest tomorrow.`, [], "limit"));
    writes.push(note("System", `${refusedForLimit} file${refusedForLimit === 1 ? "" : "s"} not taken: the daily limit of ${DAILY_PAPERS} papers was reached`));
  }
  await db.transaction(writes);

  const runId = await startRun(c.id);
  return { caseId: c.id, runId, round };
}
