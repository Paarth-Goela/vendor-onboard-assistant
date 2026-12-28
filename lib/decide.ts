import { whatNext } from "@/lib/checks";
import { current, read } from "@/lib/checks/papers";
import { sql } from "@/lib/db";
import { APPROVED, REFUSED_CHANGE, REJECTED } from "@/lib/ai/write-message";
import { addHistory, addMessage, getCase, papersFor, type CaseRow } from "@/lib/store";
import { confirmedFacts, startRun } from "@/lib/run";

/** A person decides. Every action here is a person's click, checked again on the server. */

export class NotAllowed extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotAllowed";
  }
}

const WHO = "You";

async function pending(caseId: string): Promise<CaseRow> {
  const c = await getCase(caseId);
  if (!c) throw new NotAllowed("We could not find this case.");
  if (c.status !== "pending") throw new NotAllowed("This case is already decided.");
  return c;
}

async function running(caseId: string) {
  const db = await sql();
  const rows = (await db`select 1 from runs where case_id = ${caseId} and status = 'running'
                         and updated_at > now() - interval '60 seconds' limit 1`) as unknown[];
  return rows.length > 0;
}

/**
 * A decision that changes what the checks use waits for a moving run to finish. That run began with the case as it
 * was: it would save its old copy over the change (the confirmed account, an acceptance), and the new run the
 * decision asks for would be the same moving run.
 */
export async function notWhileRunning(caseId: string) {
  if (await running(caseId)) throw new NotAllowed("The checks are still running. Wait for them to finish, then try again.");
}

/**
 * Why Approve is locked, in plain words. Empty means it may be approved.
 * The same list is shown on the screen and enforced here.
 */
export function approveBlockers(c: CaseRow, isRunning: boolean): string[] {
  const out: string[] = [];
  if (c.status !== "pending") return ["This case is already decided"];
  if (isRunning) out.push("The checks are still running");
  if (!c.results) out.push("The checks have not run yet");
  else {
    const next = whatNext(c.results, new Set(Object.keys(c.accepted ?? {}).map(Number)));
    const amber = c.results.filter((r) => r.result === "ask").length;
    const red = c.results.filter((r) => r.result === "person" && !(r.acceptable && c.accepted?.[r.n]));
    const waiting = c.results.filter((r) => r.result === "waiting").length;
    if (amber) out.push(`${amber === 1 ? "1 check is" : `${amber} checks are`} waiting for the vendor to fix something`);
    if (red.length) out.push(`${red.length === 1 ? "1 check needs" : `${red.length} checks need`} a decision first`);
    if (waiting) out.push(`${waiting === 1 ? "1 check is" : `${waiting} checks are`} waiting for a paper`);
    if (next !== "ready" && !amber && !red.length && !waiting) out.push("Not every check has passed");
  }
  if (c.on_hold) out.push("The case is on hold. Take it off hold first");
  if (c.reply_unread) out.push("The vendor's last reply has not been read yet. Press Run again");
  if (!c.contact) out.push("Add a trusted contact");
  if (!c.reg_confirmed_at) out.push("Confirm the tax registration is active");
  if (!c.bank_confirmed_at) out.push("Confirm the bank account by phone with the trusted contact");
  return out;
}

export async function approve(caseId: string, reason: string) {
  const c = await pending(caseId);
  const why = reason.trim();
  if (!why) throw new NotAllowed("Type a reason first.");
  const blockers = approveBlockers(c, await running(caseId));
  if (blockers.length) throw new NotAllowed(`Approve is locked: ${blockers.join("; ")}.`);
  const db = await sql();
  // Checked again in the same statement, so a second click, a new run or a changed confirmation cannot slip in.
  const done = (await db`update cases set status = 'approved', waiting_on = null, reason = ${why.slice(0, 500)}, decided_at = now(), updated_at = now()
           where id = ${caseId} and status = 'pending' and contact is not null and not reply_unread and not on_hold
           and reg_confirmed_at is not null and bank_confirmed_at is not null
           and not exists (select 1 from runs where case_id = ${caseId} and status = 'running' and updated_at > now() - interval '60 seconds')
           returning id`) as unknown[];
  if (!done.length) throw new NotAllowed("This case changed or was just decided. Reload the page and try again.");
  await addMessage(caseId, "assistant", APPROVED, { kind: "approved", writtenBy: "fixed" });
  await addHistory(caseId, WHO, `Approved: ${why}`);
}

export async function reject(caseId: string, reason: string) {
  await pending(caseId);
  const why = reason.trim();
  if (!why) throw new NotAllowed("Type a reason first.");
  const db = await sql();
  const done = (await db`update cases set status = 'rejected', waiting_on = null, reason = ${why.slice(0, 500)}, decided_at = now(), updated_at = now()
           where id = ${caseId} and status = 'pending' returning id`) as unknown[];
  if (!done.length) throw new NotAllowed("This case was just decided. Reload the page.");
  await addMessage(caseId, "assistant", REJECTED, { kind: "rejected", writtenBy: "fixed" });
  await addHistory(caseId, WHO, `Rejected: ${why}`);
}

/** A red result a person may accept with a reason. Amber never; a tax ID of an approved vendor never. */
export async function accept(caseId: string, n: number, reason: string) {
  const c = await pending(caseId);
  const why = reason.trim();
  if (!why) throw new NotAllowed("Type a reason first.");
  await notWhileRunning(caseId);
  const r = c.results?.find((x) => x.n === n);
  if (!r || r.result !== "person") throw new NotAllowed("Only a check that needs a person can be accepted.");
  if (!r.acceptable || r.recommendReject) throw new NotAllowed("This check cannot be accepted. It can only be fixed, or the vendor rejected.");
  const accepted = { ...c.accepted, [n]: { who: WHO, why: why.slice(0, 300), at: new Date().toISOString(), sentence: r.sentence } };
  const next = whatNext(c.results!, new Set(Object.keys(accepted).map(Number)));
  const db = await sql();
  await db`update cases set accepted = ${JSON.stringify(accepted)}, next = ${next}, waiting_on = ${next === "vendor" ? "vendor" : "person"},
           updated_at = now() where id = ${caseId}`;
  await addHistory(caseId, WHO, `Accepted check ${n}, "${r.title}": ${why}`);
  // If only amber is left, run the checks again so the assistant asks the vendor for it.
  return next === "vendor" ? startRun(caseId) : null;
}

/** The two confirmations made outside the paperwork. Simulated for made-up vendors, and labelled so. */
export async function confirmOutside(caseId: string, which: "reg" | "bank") {
  const c = await pending(caseId);
  if (which === "bank" && !c.contact) throw new NotAllowed("Add a trusted contact first. We only ever call them.");
  const db = await sql();
  const facts = confirmedFacts(await papersFor(caseId), c.answers);
  if (which === "reg") {
    await db`update cases set reg_confirmed_at = now(), reg_confirmed_for = ${facts.tax}, updated_at = now() where id = ${caseId}`;
    await addHistory(caseId, WHO, "Confirmed the tax registration is active (simulated: this vendor is made up)");
  } else {
    await db`update cases set bank_confirmed_at = now(), bank_confirmed_for = ${facts.bank}, updated_at = now() where id = ${caseId}`;
    await addHistory(caseId, WHO, `Confirmed the bank account by phone with ${c.contact} (simulated: this vendor is made up)`);
  }
}

export async function addContact(caseId: string, name: string) {
  const c = await pending(caseId);
  const who = name.trim().slice(0, 80);
  if (!who) throw new NotAllowed("Type the name of someone we already know there.");
  if (who === c.contact) return;
  const db = await sql();
  // A phone call made to the old contact does not count for the new one.
  await db`update cases set contact = ${who}, bank_confirmed_at = null, bank_confirmed_for = null, updated_at = now() where id = ${caseId}`;
  await addHistory(
    caseId,
    WHO,
    c.contact
      ? `Changed the trusted contact from ${c.contact} to ${who}${c.bank_confirmed_at ? ". The bank confirmation was undone, because it was made with the old contact" : ""}`
      : `Added ${who} as the trusted contact`,
  );
}

function bankChange(c: CaseRow) {
  const r = c.results?.find((x) => x.n === 12);
  if (!r || r.result !== "person") throw new NotAllowed("There is no bank change to decide.");
}

/** Case 3: the trusted contact confirmed the new account. Save it, then compare everything with it. */
export async function confirmChange(caseId: string): Promise<string> {
  const c = await pending(caseId);
  bankChange(c);
  await notWhileRunning(caseId);
  const bank = current(await papersFor(caseId), "bank");
  const acc = bank ? read(bank, "accountNumber") : null;
  if (!acc?.ok) throw new NotAllowed("We cannot read the new account number, so we cannot save it.");
  const number = acc.value.replace(/[\s-]/g, "");
  const ifsc = read(bank!, "ifsc");
  const routing = read(bank!, "routing");
  const code = ifsc.ok ? ifsc.value.toUpperCase() : routing.ok ? routing.value : c.baseline.bankCode;
  const baseline = { accounts: [number], bankCode: code, confirmedWith: c.contact };
  const answers = { ...c.answers, account1: number, account2: number };
  const db = await sql();
  await db`update cases set baseline = ${JSON.stringify(baseline)}, answers = ${JSON.stringify(answers)}, updated_at = now() where id = ${caseId}`;
  await addHistory(caseId, WHO, `Confirmed the bank change by phone with ${c.contact}. New account ending ${number.slice(-4)} saved`);
  return startRun(caseId);
}

/** Case 3: the trusted contact did not ask for this. Keep the first account and ask again. */
export async function refuseChange(caseId: string): Promise<string> {
  const c = await pending(caseId);
  bankChange(c);
  await notWhileRunning(caseId);
  const bank = current(await papersFor(caseId), "bank");
  if (!bank) throw new NotAllowed("There is no new bank paper to refuse.");
  const db = await sql();
  // Keep the first account: in the answers too, so a letter for it is not asked about as a different number.
  const first = c.baseline.accounts[0] ?? c.answers.account1;
  const answers = { ...c.answers, account1: first, account2: first };
  await db.transaction([
    db`update papers set refused = true where id = ${bank.id}`,
    db`update cases set answers = ${JSON.stringify(answers)} where id = ${caseId}`,
  ]);
  await addMessage(caseId, "assistant", REFUSED_CHANGE, { kind: "ask", asks: [REFUSED_CHANGE], writtenBy: "fixed" });
  await db`update cases set last_ask_at = now(), reminders = 0, updated_at = now() where id = ${caseId}`;
  await addHistory(caseId, WHO, `${c.contact ?? "The trusted contact"} did not ask for this change. Refused it and kept the first account`);
  return startRun(caseId);
}
