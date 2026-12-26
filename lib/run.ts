import type { CheckInput, CheckResult, Paper } from "@/lib/checks/types";
import { papersToReread, runChecks, taxIds, whatNext, type Next } from "@/lib/checks";
import { current, read } from "@/lib/checks/papers";
import { newId, sql } from "@/lib/db";
import { readPaper } from "@/lib/ai/read-paper";
import { readReply } from "@/lib/ai/read-reply";
import { UNDER_REVIEW, writeMessage } from "@/lib/ai/write-message";
import { KIND_NAME } from "@/lib/checks/papers";
import { addHistory, addMessage, getCase, otherCases, papersFor, readingMode, type CaseRow, type PaperView } from "@/lib/store";

/**
 * One run: read new papers, run the fourteen checks, choose what happens next.
 * It runs in after(), saves every step as it finishes, and is safe to run again.
 */

/** A run that has not moved for this long has stopped. after() does not retry. */
export const STOPPED_AFTER_MS = 60_000;

export interface RunOptions {
  messageSent?: boolean; // a fixed message already went to the vendor (a refused bank change)
}

/** Start a run, unless one is already moving for this case. Returns its ID. */
export async function startRun(caseId: string): Promise<string> {
  const db = await sql();
  const live = (await db`select id from runs where case_id = ${caseId} and status = 'running'
                         and updated_at > now() - interval '60 seconds' order by started_at desc limit 1`) as { id: string }[];
  if (live[0]) return live[0].id;
  await db`update runs set status = 'stopped', finished_at = now() where case_id = ${caseId} and status = 'running'`;
  const c = await getCase(caseId);
  const id = newId();
  await db`insert into runs (id, case_id, round, status) values (${id}, ${caseId}, ${c?.round ?? 0}, 'running')`;
  return id;
}

type Step = { kind: "read" | "reply" | "check" | "note"; title: string; n?: number };

export async function executeRun(runId: string, options: RunOptions = {}): Promise<void> {
  const db = await sql();
  let ord = 0;
  const touch = () => db`update runs set updated_at = now() where id = ${runId}`;
  const begin = async (s: Step) => {
    ord += 1;
    const rows = (await db`insert into run_steps (run_id, ord, kind, n, title, started_at)
                           values (${runId}, ${ord}, ${s.kind}, ${s.n ?? null}, ${s.title}, now()) returning id`) as { id: number }[];
    await touch();
    return rows[0].id;
  };
  const end = async (id: number, o: { result?: string | null; sentence?: string; saved?: boolean } = {}) => {
    await db`update run_steps set finished_at = now(), result = ${o.result ?? null}, sentence = ${o.sentence ?? null},
             saved = ${o.saved ?? false} where id = ${id}`;
    await touch();
  };

  const run = ((await db`select * from runs where id = ${runId}`) as { case_id: string; status: string }[])[0];
  if (!run || run.status !== "running") return;
  const caseId = run.case_id;
  try {
    let c = (await getCase(caseId))!;
    const mode = await readingMode();

    // 1. A reply in words: the AI turns it into set fields only. Code applies them.
    const replies = (await db`select id, message, answers from submissions where case_id = ${caseId} and round = ${c.round}
                              and kind = 'reply' and message is not null and coalesce(answers->>'replyRead', '') = ''`) as {
      id: string;
      message: string;
    }[];
    for (const r of replies) {
      const step = await begin({ kind: "reply", title: "Reading the vendor's reply" });
      const out = await readReply(r.message);
      const a = { ...c.answers };
      const changed: string[] = [];
      if (out.fields.companyType && out.fields.companyType !== a.companyType) {
        a.companyType = out.fields.companyType;
        changed.push(`company type: ${out.fields.companyType}`);
      }
      if (out.fields.country && out.fields.country !== a.country) {
        a.country = out.fields.country;
        changed.push(`country: ${out.fields.country}`);
      }
      if (out.fields.office && out.fields.office !== a.office) {
        a.office = out.fields.office;
        changed.push(`office to pay: ${out.fields.office}`);
      }
      if (out.fields.accountNumber && out.fields.accountNumber !== a.account1) {
        a.account1 = out.fields.accountNumber;
        a.account2 = out.fields.accountNumber;
        changed.push("a new account number");
      }
      if (out.fields.nameReason && !a.nameReason) {
        a.nameReason = out.fields.nameReason;
        a.nameReasonRound = c.round;
        changed.push("a reason for a different name");
      }
      await db`update cases set answers = ${JSON.stringify(a)} where id = ${caseId}`;
      await db`update submissions set answers = answers || '{"replyRead":"yes"}'::jsonb where id = ${r.id}`;
      c = { ...c, answers: a };
      await end(step, {
        sentence: !out.read
          ? "Gemini is busy, so the words were not read. Answers picked in the reply were still used"
          : changed.length
            ? `Updated ${changed.join(", ")}`
            : "Nothing in the words changes an answer",
      });
    }

    // 2. Read each new paper once. Readings from earlier rounds are kept.
    let papers = await papersFor(caseId);
    const unread = await papersNeedingReading(caseId);
    await Promise.all(
      unread.map(async (p) => {
        const step = await begin({ kind: "read", title: `Reading ${p.slot ? `the ${KIND_NAME[p.slot]} file` : "a file from the reply"}` });
        const out = await readPaper({ bytes: p.bytes, mime: p.mime, sha256: p.sha256 }, mode);
        if (out.reading) {
          await db`insert into readings (id, paper_id, which, doc_type, reading, model, saved)
                   values (${newId()}, ${p.id}, 1, ${out.reading.docType}, ${JSON.stringify(out.reading)}, ${out.model}, ${out.saved})
                   on conflict (paper_id, which) do nothing`;
          await db`update papers set problem = null where id = ${p.id}`;
        } else {
          await db`update papers set problem = 'not_read' where id = ${p.id}`;
        }
        await end(step, {
          result: out.reading ? "pass" : "person",
          sentence: out.reading ? `${out.reading.about}. ${out.note}` : out.note,
          saved: out.saved,
        });
      }),
    );
    papers = await papersFor(caseId);

    // 3. The fourteen checks, plain code.
    let input = await checkInput(c, papers);
    let results = runChecks(input);

    // 4. A number failed check 7, 8, 10 or 11: read that paper a second time before it counts.
    const again = papersToReread(results).filter((id) => !papers.find((p) => p.id === id)?.second);
    if (again.length) {
      const files = await filesFor(again);
      for (const f of files) {
        const step = await begin({ kind: "read", title: "Reading a paper again, because a number did not pass" });
        const out = await readPaper({ bytes: f.bytes, mime: f.mime, sha256: f.sha256 }, mode);
        if (out.reading) {
          await db`insert into readings (id, paper_id, which, doc_type, reading, model, saved)
                   values (${newId()}, ${f.id}, 2, ${out.reading.docType}, ${JSON.stringify(out.reading)}, ${out.model}, ${out.saved})
                   on conflict (paper_id, which) do nothing`;
        }
        await end(step, { sentence: out.reading ? "Second reading saved. If it differs, we ask for a clearer copy" : out.note, saved: out.saved });
      }
      papers = await papersFor(caseId);
      input = await checkInput(c, papers);
      results = runChecks(input);
    }

    // Save each result as its own step, with its real time.
    for (const r of results) {
      const step = await begin({ kind: "check", n: r.n, title: r.title });
      await end(step, { result: r.result, sentence: r.sentence });
    }

    // 5. What happens next: red or "cannot check" goes to a person, amber to the vendor, else ready.
    const accepted = keptAcceptances(c, results);
    let next: Next = whatNext(results, new Set(Object.keys(accepted).map(Number)));
    if (c.handed_over && next === "vendor") next = "person";
    const baseline = firstBankDetails(c, papers);
    const ids = taxIds(papers);
    await db`update cases set results = ${JSON.stringify(results)}, next = ${next}, accepted = ${JSON.stringify(accepted)},
                              waiting_on = ${next === "vendor" ? "vendor" : "person"}, tax_ids = ${JSON.stringify(ids)},
                              baseline = ${JSON.stringify(baseline)}, updated_at = now()
             where id = ${caseId}`;

    // 6. Tell the vendor. Amber: one message with everything. Red or ready: only the fixed text.
    if (!options.messageSent) await messageVendor(caseId, next, results, papers, c, begin, end);

    const passed = results.filter((r) => r.result === "pass").length;
    const problems = results.filter((r) => r.result === "ask" || r.result === "person").length;
    const waiting = results.filter((r) => r.result === "waiting").length;
    await addHistory(
      caseId,
      "System",
      `Checks finished: ${passed} passed, ${problems} with a problem${waiting ? `, ${waiting} waiting` : ""}`,
    );
    await db`update runs set status = 'done', next = ${next}, finished_at = now(), updated_at = now() where id = ${runId}`;
  } catch (err) {
    const why = err instanceof Error ? err.message.slice(0, 300) : String(err);
    await db`update runs set status = 'failed', error = ${why}, finished_at = now(), updated_at = now() where id = ${runId}`;
    await addHistory(caseId, "System", "The run stopped before it finished. Press Run again.");
  }
}

async function papersNeedingReading(caseId: string) {
  const db = await sql();
  const rows = (await db`select p.id, p.slot, p.mime, p.sha256, encode(p.data, 'base64') as b64 from papers p
                         where p.case_id = ${caseId} and p.data is not null and (p.problem is null or p.problem = 'not_read')
                         and not exists (select 1 from readings r where r.paper_id = p.id and r.which = 1)
                         order by p.round, p.ord`) as { id: string; slot: PaperView["slot"]; mime: string; sha256: string; b64: string }[];
  return rows.map((r) => ({ ...r, bytes: new Uint8Array(Buffer.from(r.b64, "base64")) }));
}

async function filesFor(ids: string[]) {
  const db = await sql();
  const rows = (await db`select id, mime, sha256, encode(data, 'base64') as b64 from papers where id = any(${ids}) and data is not null`) as {
    id: string;
    mime: string;
    sha256: string;
    b64: string;
  }[];
  return rows.map((r) => ({ ...r, bytes: new Uint8Array(Buffer.from(r.b64, "base64")) }));
}

export async function checkInput(c: CaseRow, papers: Paper[]): Promise<CheckInput> {
  return {
    caseId: c.id,
    caseName: c.contact ? c.name : null, // only a name our own employee typed
    answers: c.answers,
    papers,
    isFirstForm: c.round <= 1,
    baseline: c.baseline,
    others: await otherCases(c.id),
  };
}

/** A person's acceptance still counts only if the check still says exactly what they accepted. */
function keptAcceptances(c: CaseRow, results: CheckResult[]) {
  const out: CaseRow["accepted"] = {};
  for (const [n, a] of Object.entries(c.accepted ?? {})) {
    const r = results.find((x) => x.n === Number(n));
    if (r && r.result === "person" && r.acceptable && r.sentence === a.sentence) out[n] = a;
  }
  return out;
}

/** Check 12 compares with the first form's account and the first bank code we saw. Set them once. */
function firstBankDetails(c: CaseRow, papers: Paper[]) {
  const b = { ...c.baseline, accounts: [...(c.baseline.accounts ?? [])] };
  const bank = current(papers, "bank");
  if (!bank) return b;
  if (!b.accounts.length) {
    const acc = read(bank, "accountNumber");
    if (acc.ok) b.accounts = [acc.value.replace(/[\s-]/g, "")];
  }
  if (!b.bankCode) {
    const code = read(bank, "ifsc");
    const routing = read(bank, "routing");
    if (code.ok) b.bankCode = code.value.toUpperCase().replace(/\s/g, "");
    else if (routing.ok) b.bankCode = routing.value.replace(/\D/g, "");
  }
  return b;
}

async function messageVendor(
  caseId: string,
  next: Next,
  results: CheckResult[],
  papers: Paper[],
  c: CaseRow,
  begin: (s: Step) => Promise<number>,
  end: (id: number, o?: { result?: string | null; sentence?: string; saved?: boolean }) => Promise<void>,
) {
  const db = await sql();
  const last = ((await db`select kind, asks from messages where case_id = ${caseId} and who = 'assistant'
                          order by id desc limit 1`) as { kind: string | null; asks: string[] | null }[])[0];
  if (next === "vendor") {
    const asks = results.flatMap((r) => r.asks);
    const texts = asks.map((a) => a.text);
    if (last?.kind === "ask" && JSON.stringify(last.asks) === JSON.stringify(texts)) return; // already asked, nothing new
    const step = await begin({ kind: "note", title: "Writing to the vendor" });
    const asked = ((await db`select count(*)::int as n from messages where case_id = ${caseId} and kind = 'ask'`) as { n: number }[])[0].n;
    const msg = await writeMessage(asks, asked === 0, secretsOf(c, papers));
    await addMessage(caseId, "assistant", msg.text, { kind: "ask", asks: texts, writtenBy: msg.writtenBy });
    await db`update cases set last_ask_at = now(), reminders = 0 where id = ${caseId}`;
    await addHistory(caseId, "Assistant", `Asked the vendor for ${asks.length === 1 ? "1 thing" : `${asks.length} things`}${msg.writtenBy === "template" ? " (fixed template)" : ""}`);
    await end(step, { sentence: msg.writtenBy === "ai" ? "Written by Gemini, then checked by code" : "Fixed template used, because Gemini is busy or its message failed our check" });
    return;
  }
  if (last?.kind !== "review") {
    await addMessage(caseId, "assistant", UNDER_REVIEW, { kind: "review", writtenBy: "fixed" });
  }
}

/** Numbers the vendor must never be shown in a message we write. */
function secretsOf(c: CaseRow, papers: Paper[]): string[] {
  const out: (string | null | undefined)[] = [c.answers.account1, c.answers.account2, ...c.baseline.accounts];
  for (const p of papers) {
    for (const r of [p.first, p.second]) {
      if (!r) continue;
      const f = r.fields;
      out.push(f.accountNumber, f.gstin, f.pan, f.ein, f.ifsc, f.routing);
    }
  }
  return out.filter((x): x is string => typeof x === "string" && x.length >= 4);
}

/** For the vendor page: the latest run and its steps. */
export async function latestRun(caseId: string) {
  const db = await sql();
  const runs = (await db`select id, status, next, error, started_at, updated_at, finished_at from runs where case_id = ${caseId}
                         order by started_at desc limit 1`) as RunRow[];
  const r = runs[0];
  if (!r) return null;
  const steps = (await db`select ord, kind, n, title, result, sentence, saved, started_at, finished_at from run_steps
                          where run_id = ${r.id} order by ord`) as StepRow[];
  const stopped = r.status === "running" && Date.now() - new Date(r.updated_at).getTime() > STOPPED_AFTER_MS;
  return { ...r, status: stopped ? "stopped" : r.status, steps };
}

export interface RunRow {
  id: string;
  status: "running" | "done" | "failed" | "stopped";
  next: Next | null;
  error: string | null;
  started_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface StepRow {
  ord: number;
  kind: Step["kind"];
  n: number | null;
  title: string;
  result: string | null;
  sentence: string | null;
  saved: boolean;
  started_at: string;
  finished_at: string | null;
}
