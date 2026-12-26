import type { Answers, Kind } from "@/lib/checks/types";
import { newId, sql } from "@/lib/db";
import { DAILY_PAPERS, inspect } from "@/lib/papers/inspect";
import { sha256 } from "@/lib/samples/papers";
import { EMPTY_ANSWERS, addHistory, addMessage, caseByCode, createCase, getCase, type CaseRow, type Source } from "@/lib/store";
import { startRun } from "@/lib/run";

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
  outsideId?: string; // the Google Form's response ID, so the same form is never counted twice
  name?: string | null; // a company name, when there is no case yet
  lab?: CaseRow["lab"];
}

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

async function papersToday(caseRow: CaseRow): Promise<number> {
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
  let c = i.caseId ? await getCase(i.caseId) : i.code ? await caseByCode(i.code) : null;
  if (!c) c = await createCase({ name: clean(i.name), contact: null, source: i.source, lab: i.lab });
  if (c.status !== "pending") throw new Error("This case is already decided.");

  const round = c.round + 1;
  const isReply = c.round > 0;
  const incoming = given(i.answers);
  const answers: Answers = isReply ? { ...EMPTY_ANSWERS, ...c.answers, ...incoming } : { ...EMPTY_ANSWERS, ...incoming };
  if (incoming.nameReason) answers.nameReasonRound = round;

  const submissionId = newId();
  await db`insert into submissions (id, case_id, kind, outside_id, source, answers, message, round, status)
           values (${submissionId}, ${c.id}, ${isReply ? "reply" : "form"}, ${i.outsideId ?? null}, ${i.source},
                   ${JSON.stringify({ ...i.answers, extras: i.extras ?? [] })}, ${i.message ?? null}, ${round}, 'done')`;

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
    await db`insert into papers (id, case_id, submission_id, part, round, ord, slot, file_name, mime, size, sha256, problem, data)
             values (${newId()}, ${c.id}, ${submissionId}, ${ord}, ${round}, ${ord}, ${isReply ? null : f.slot}, ${f.name.slice(0, 120)},
                     ${look.mime}, ${f.size}, ${hash}, ${look.problem}, decode(${keep}, 'base64'))`;
    names.push(f.name.slice(0, 60));
  }
  for (const id of i.draftPaperIds ?? []) {
    ord += 1;
    const rows = (await db`update papers set case_id = ${c.id}, submission_id = ${submissionId}, round = ${round}, ord = ${ord},
                                draft_code = null, slot = case when ${isReply} then null else slot end
                           where id = ${id} and case_id is null returning file_name`) as { file_name: string }[];
    if (rows[0]) names.push(rows[0].file_name);
  }

  const extras = isReply ? [...(c.extras ?? []), ...(i.extras ?? [])] : (i.extras ?? []);
  const baseline = c.round === 0
    ? { accounts: [...new Set([answers.account1, answers.account2].filter((x): x is string => Boolean(x)))], bankCode: null, confirmedWith: null }
    : c.baseline;
  await db`update cases set round = ${round}, answers = ${JSON.stringify(answers)}, extras = ${JSON.stringify(extras.slice(0, 40))},
                            baseline = ${JSON.stringify(baseline)}, name = coalesce(name, ${clean(i.name)}),
                            waiting_on = null, updated_at = now()
           where id = ${c.id}`;

  const where = { google: "Google Form", ours: "Our form", sample: "Sample" }[i.source];
  const count = names.length === 1 ? "1 paper" : `${names.length} papers`;
  if (isReply) {
    await addMessage(c.id, "vendor", i.message?.trim() || (names.length ? "Papers attached." : "Answers updated."), { files: names });
    await addHistory(c.id, "Vendor", `Reply received with ${count}${i.source === "sample" ? " (test lab)" : ""}`);
  } else {
    await addHistory(c.id, "Vendor", `${where === "Sample" ? "Form sent from the test lab" : `${where} received`} with ${count}`);
  }
  if (refusedForLimit) {
    await addMessage(c.id, "assistant", `We can take at most ${DAILY_PAPERS} papers a day. Please send the rest tomorrow.`, { kind: "limit" });
    await addHistory(c.id, "System", `${refusedForLimit} file${refusedForLimit === 1 ? "" : "s"} not taken: the daily limit of ${DAILY_PAPERS} papers was reached`);
  }
  const runId = await startRun(c.id);
  return { caseId: c.id, runId, round };
}
