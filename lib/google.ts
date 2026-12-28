import type { Answers, Country, Kind } from "@/lib/checks/types";
import { sql } from "@/lib/db";
import { MAX_BYTES } from "@/lib/papers/inspect";
import { receive, type IncomingFile } from "@/lib/intake";
import { startRun } from "@/lib/run";

/**
 * The Google Form script sends a form in parts: start (the answers), one call per file, then finish.
 * Every part can safely arrive twice. Only finish starts a run, and only once per response.
 */

const SLOT: Record<string, Kind> = { "PAN card": "pan", "GST certificate": "gst", "W-9": "w9", "Bank proof": "bank" };
const country = (v: unknown): Country | null => (v === "India" || v === "USA" ? v : null);
const text = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? "") : typeof v === "string" ? v : "").trim().slice(0, 200);

/** The form's exact question titles, turned into our answers. Anything else is kept as an extra line. */
export function mapAnswers(raw: Record<string, unknown>) {
  const a: Partial<Answers> = {
    country: country(text(raw["Which country is your company in?"])),
    office: country(text(raw["Which office will we pay?"])),
    companyType: text(raw["What type of company are you?"]) || null,
    account1: text(raw["Bank account number"]) || null,
    account2: text(raw["Bank account number again"]) || null,
    group: raw["Are you part of a group of companies?"] === "Yes" ? true : raw["Are you part of a group of companies?"] === "No" ? false : null,
    parentName: text(raw["Parent company name"]) || null,
  };
  const known = new Set([
    "Case code",
    "Which country is your company in?",
    "Which office will we pay?",
    "What type of company are you?",
    "Bank account number",
    "Bank account number again",
    "Are you part of a group of companies?",
    "Parent company name",
  ]);
  const extras = Object.entries(raw)
    .filter(([k]) => !known.has(k))
    .slice(0, 20)
    .map(([label, value]) => ({ label: label.slice(0, 100), value: text(value) }));
  return { answers: a, code: text(raw["Case code"]) || null, extras };
}

export async function startPart(responseId: string, answersJson: string) {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(answersJson);
  } catch {
    raw = {};
  }
  const db = await sql();
  await db`insert into google_parts (response_id, idx, answers) values (${responseId}, -1, ${JSON.stringify(raw)})
           on conflict (response_id, idx) do nothing`;
}

export async function filePart(responseId: string, idx: number, question: string, name: string, tooBig: boolean, bytes: Uint8Array | null) {
  const db = await sql();
  const keep = bytes && bytes.length <= MAX_BYTES ? Buffer.from(bytes).toString("base64") : null;
  await db`insert into google_parts (response_id, idx, question, name, too_big, data)
           values (${responseId}, ${idx}, ${question.slice(0, 100)}, ${name.slice(0, 120)}, ${tooBig || Boolean(bytes && bytes.length > MAX_BYTES)}, decode(${keep}, 'base64'))
           on conflict (response_id, idx) do nothing`;
}

/** Returns the run to start, or null if this response was already counted. */
export async function finishParts(responseId: string): Promise<{ caseId: string; runId: string } | null> {
  const db = await sql();
  const seen = (await db`select s.case_id, s.round, (select max(r.round) from runs r where r.case_id = s.case_id) as run_round
                         from submissions s where s.outside_id = ${responseId}`) as { case_id: string; round: number; run_round: number | null }[];
  if (seen[0]) {
    // Already saved. If its run never started (the connection dropped just after saving), start it now.
    const s = seen[0];
    if (s.run_round === null || s.run_round < s.round) return { caseId: s.case_id, runId: await startRun(s.case_id) };
    return null;
  }
  const parts = (await db`select idx, question, name, too_big, encode(data, 'base64') as b64, answers from google_parts
                          where response_id = ${responseId} order by idx`) as {
    idx: number;
    question: string | null;
    name: string | null;
    too_big: boolean;
    b64: string | null;
    answers: Record<string, unknown> | null;
  }[];
  const head = parts.find((p) => p.idx === -1);
  if (!head) throw new Error("The form's answers never arrived.");
  const { answers, code, extras } = mapAnswers(head.answers ?? {});
  const files: IncomingFile[] = parts
    .filter((p) => p.idx >= 0)
    .map((p) => {
      const bytes = p.b64 ? new Uint8Array(Buffer.from(p.b64, "base64")) : null;
      return { name: p.name ?? "file", bytes, size: bytes ? bytes.length : MAX_BYTES + 1, slot: SLOT[p.question ?? ""] ?? null };
    });
  try {
    const out = await receive({ code, source: "google", answers, extras, files, outsideId: responseId });
    await db`delete from google_parts where response_id = ${responseId}`;
    return out;
  } catch (err) {
    // A second finish racing the first: the unique outside ID stops it. Count it once.
    if (err instanceof Error && /duplicate key|unique/i.test(err.message)) return null;
    throw err;
  }
}
