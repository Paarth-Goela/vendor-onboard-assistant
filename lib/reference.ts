import { sql } from "@/lib/db";
import { CODE_REFERENCE, type Reference } from "@/lib/data/reference";
import type { Country } from "@/lib/checks/types";

/**
 * The built-in data for the checks, from the database. The tables are filled from the code files the first time
 * (insert, never overwrite), so the database copy is the one the app uses from then on.
 * If the database cannot be reached, or a table is empty, the code copy is used, and the run says so.
 */
const g = globalThis as { vendorRef?: { at: number; ref: Reference } };
const KEEP_MS = 30_000;

export async function seedReference() {
  const db = await sql();
  const r = CODE_REFERENCE;
  await db.transaction([
    ...r.banks.map((b) => db`insert into ref_banks (name, country) values (${b.name}, ${b.country}) on conflict do nothing`),
    ...Object.entries(r.ifsc).map(([code, x]) => db`insert into ref_bank_codes (code, kind, bank, branch) values (${code}, 'ifsc', ${x.bank}, ${x.branch}) on conflict do nothing`),
    ...Object.entries(r.routing).map(([code, bank]) => db`insert into ref_bank_codes (code, kind, bank, branch) values (${code}, 'routing', ${bank}, null) on conflict do nothing`),
    ...Object.entries(r.states).map(([code, state]) => db`insert into ref_gst_states (code, state) values (${code}, ${state}) on conflict do nothing`),
  ]);
}

async function fromDatabase(): Promise<Reference | null> {
  const db = await sql();
  const [banks, codes, states] = await db.transaction([
    db`select name, country from ref_banks order by name`,
    db`select code, kind, bank, branch from ref_bank_codes order by code`,
    db`select code, state from ref_gst_states order by code`,
  ]);
  if (!banks.length || !codes.length || !states.length) return null;
  const ref: Reference = { banks: [], ifsc: {}, routing: {}, states: {}, source: "database" };
  for (const b of banks as { name: string; country: string }[]) {
    if (b.country === "India" || b.country === "USA") ref.banks.push({ name: b.name, country: b.country as Country });
  }
  for (const c of codes as { code: string; kind: string; bank: string; branch: string | null }[]) {
    if (c.kind === "ifsc") ref.ifsc[c.code] = { bank: c.bank, branch: c.branch ?? "" };
    else if (c.kind === "routing") ref.routing[c.code] = c.bank;
  }
  for (const s of states as { code: string; state: string }[]) ref.states[s.code] = s.state;
  return ref;
}

/** The reference for one run. Kept for 30 s, so a busy minute does not ask the database each time. */
export async function loadReference(): Promise<Reference> {
  if (g.vendorRef && Date.now() - g.vendorRef.at < KEEP_MS) return g.vendorRef.ref;
  let ref: Reference;
  try {
    ref = (await fromDatabase()) ?? (await seedReference(), await fromDatabase()) ?? CODE_REFERENCE;
  } catch (err) {
    console.error("Built-in data: the database did not answer, so the code copy is used", err);
    return CODE_REFERENCE; // not kept, so the next run tries the database again
  }
  g.vendorRef = { at: Date.now(), ref };
  return ref;
}

/** Tests only. */
export function forgetReferenceForTests() {
  g.vendorRef = undefined;
}
