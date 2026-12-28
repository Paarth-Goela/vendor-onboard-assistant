import { sql } from "@/lib/db";
import { NotAllowed, notWhileRunning } from "@/lib/decide";
import { cleanEmail } from "@/lib/intake";
import { messageIsSafe } from "@/lib/ai/write-message";
import { startRun } from "@/lib/run";
import { addHistory, addMessage, getCase, papersFor, type CaseRow } from "@/lib/store";

/**
 * Managing a vendor, with a person in charge (PRD 3.1, item 8). Every change is saved in the history.
 * None of it can pass a check: the checks stay plain code, and Approve keeps every lock.
 */

const WHO = "You"; // no sign-in, so the same name the decisions use

async function open(caseId: string): Promise<CaseRow> {
  const c = await getCase(caseId);
  if (!c) throw new NotAllowed("We could not find this case.");
  return c;
}

/**
 * Edit the name, trusted contact or alert email. Returns a run to start when the name changed,
 * because the checks compare the name. Changing the trusted contact undoes the bank confirmation,
 * because that phone call was made to the old contact.
 */
export async function editVendor(caseId: string, edit: { name?: string; contact?: string; email?: string }): Promise<string | null> {
  const c = await open(caseId);
  const db = await sql();
  let rerun = false;
  if (edit.name !== undefined) {
    const name = edit.name.trim().slice(0, 120);
    if (!name) throw new NotAllowed("The name cannot be empty.");
    if (name !== c.name) {
      if (c.status !== "pending") throw new NotAllowed("This case is already decided, so its name cannot change.");
      await notWhileRunning(caseId);
      await db`update cases set name = ${name}, updated_at = now() where id = ${caseId}`;
      await addHistory(caseId, WHO, `Changed the name from "${c.name ?? "not known"}" to "${name}". The checks run again`);
      rerun = c.round > 0;
    }
  }
  if (edit.contact !== undefined) {
    const contact = edit.contact.trim().slice(0, 80);
    if (!contact) throw new NotAllowed("Type the name of someone we already know there.");
    if (contact !== c.contact) {
      if (c.status !== "pending") throw new NotAllowed("This case is already decided, so its trusted contact cannot change.");
      await db`update cases set contact = ${contact}, bank_confirmed_at = null, bank_confirmed_for = null, updated_at = now() where id = ${caseId}`;
      await addHistory(
        caseId,
        WHO,
        `Changed the trusted contact from ${c.contact ?? "nobody"} to ${contact}${c.bank_confirmed_at ? ". The bank confirmation was undone, because it was made with the old contact" : ""}`,
      );
    }
  }
  if (edit.email !== undefined) {
    const email = edit.email.trim() ? cleanEmail(edit.email) : null;
    if (edit.email.trim() && !email) throw new NotAllowed("That does not look like an email address.");
    if (email !== c.email) {
      await db`update cases set email = ${email}, updated_at = now() where id = ${caseId}`;
      await addHistory(caseId, WHO, email ? "Changed the email for alerts" : "Removed the email for alerts");
    }
  }
  return rerun ? startRun(caseId) : null;
}

/** A note for our team only. The vendor never sees it. */
export async function addNote(caseId: string, text: string): Promise<void> {
  await open(caseId);
  const body = text.trim().slice(0, 2000);
  if (!body) throw new NotAllowed("Type the note first.");
  const db = await sql();
  await db`insert into notes (case_id, body) values (${caseId}, ${body})`;
  await addHistory(caseId, WHO, "Added a note for the team");
}

const CHECK_TALK = /\bcheck\s*(no\.?\s*)?\d{1,2}\b|\bflag(ged)?\b|\bmismatch\b/i;

/**
 * Why a person's message cannot be sent, in plain words, or null if it can. The same code checks as every
 * message: no long number, no account number or tax ID we hold, no word like "fraud". Also no talk of checks or flags.
 */
export function personMessageProblem(text: string, secrets: string[]): string | null {
  const t = text.trim();
  if (!t) return "Type the message first.";
  if (t.length > 1500) return "Keep the message under 1,500 characters.";
  if (CHECK_TALK.test(t)) return "Do not mention checks or flags. The vendor is never told how a check went.";
  if (!messageIsSafe(t, [], secrets)) {
    if (/\d{5,}/.test(t.replace(/[\s-]/g, ""))) return "Take out the long number. Messages never show an account number or tax ID.";
    return "Take out the tax ID, account number or alarming word. Messages never show these.";
  }
  return null;
}

/** Every account number and tax ID we hold for this case, so a person's message can never show one. */
async function secretsFor(c: CaseRow): Promise<string[]> {
  const papers = await papersFor(c.id);
  const read = papers.flatMap((p) => [p.first, p.second]).flatMap((r) => (r ? [r.fields.accountNumber, r.fields.pan, r.fields.gstin, r.fields.ein, r.fields.ifsc, r.fields.routing] : []));
  const ids = c.tax_ids ? [c.tax_ids.gstin, c.tax_ids.ein, c.tax_ids.pan] : [];
  return [c.answers.account1, c.answers.account2, ...(c.baseline?.accounts ?? []), c.baseline?.bankCode, ...ids, ...read].filter((x): x is string => typeof x === "string" && x.length >= 4);
}

/** A person writes to the vendor in their own words. Checked by code first. It also sends an email alert with a link. */
export async function writeToVendor(caseId: string, text: string): Promise<void> {
  const c = await open(caseId);
  const problem = personMessageProblem(text, await secretsFor(c));
  if (problem) throw new NotAllowed(problem);
  await addMessage(caseId, "team", text.trim(), { kind: "person", writtenBy: "person" });
  const db = await sql();
  await db`update messages set for_person = false where case_id = ${caseId} and for_person`;
  await addHistory(caseId, WHO, "Wrote to the vendor");
}

/** On hold: no reminders, no handover on day 10, and Approve is locked, until a person takes it off hold. */
export async function setHold(caseId: string, hold: boolean, reason: string): Promise<void> {
  const c = await open(caseId);
  if (c.status !== "pending") throw new NotAllowed("This case is already decided.");
  const why = reason.trim().slice(0, 300);
  if (hold && !why) throw new NotAllowed("Type why you are putting it on hold.");
  if (hold === Boolean(c.on_hold)) throw new NotAllowed(hold ? "It is already on hold." : "It is not on hold.");
  const db = await sql();
  await db`update cases set on_hold = ${hold}, hold_reason = ${hold ? why : null}, updated_at = now() where id = ${caseId}`;
  await addHistory(caseId, WHO, hold ? `Put the case on hold: ${why}` : `Took the case off hold${why ? `: ${why}` : ""}`);
}
