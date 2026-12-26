import type { Answers, BankBaseline, CheckResult, FileProblem, Kind, OtherCase, Paper, Reading } from "@/lib/checks/types";
import type { Next } from "@/lib/checks";
import { newId, sql } from "@/lib/db";

/** Reading and writing what is saved. No checks and no AI here. */

export type Status = "pending" | "approved" | "rejected";
export type Source = "google" | "ours" | "sample";

export interface Accepted {
  who: string;
  why: string;
  at: string;
  sentence: string; // the result it accepted. A new, different result needs a new decision
}

export interface CaseRow {
  id: string;
  code: string;
  name: string | null;
  contact: string | null;
  status: Status;
  waiting_on: "vendor" | "person" | null;
  source: Source;
  sample_key: string | null;
  is_history: boolean;
  answers: Answers;
  extras: { label: string; value: string }[];
  baseline: BankBaseline;
  round: number;
  results: CheckResult[] | null;
  next: Next | null;
  accepted: Record<string, Accepted>;
  tax_ids: { gstin?: string | null; ein?: string | null; pan?: string | null };
  reminders: number;
  handed_over: boolean;
  reg_confirmed_at: string | null;
  bank_confirmed_at: string | null;
  reason: string | null;
  decided_at: string | null;
  last_ask_at: string | null;
  lab: { story?: string; step?: number; test?: string } | null;
  created_at: string;
  updated_at: string;
}

export const EMPTY_ANSWERS: Answers = {
  country: null,
  office: null,
  companyType: null,
  account1: null,
  account2: null,
  group: null,
  parentName: null,
  nameReason: null,
  nameReasonRound: null,
};

/** A short code for a case, easy to read aloud and hard to guess: V- and five letters or digits. */
export function newCode(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return "V-" + Array.from(bytes, (b) => letters[b % letters.length]).join("");
}

export async function getCase(id: string): Promise<CaseRow | null> {
  const db = await sql();
  const rows = (await db`select * from cases where id = ${id}`) as CaseRow[];
  return rows[0] ?? null;
}

export async function caseByCode(code: string): Promise<CaseRow | null> {
  const db = await sql();
  const rows = (await db`select * from cases where upper(code) = upper(${code.trim()})`) as CaseRow[];
  return rows[0] ?? null;
}

export async function createCase(o: { name: string | null; contact: string | null; source: Source; sampleKey?: string | null; lab?: CaseRow["lab"] }) {
  const db = await sql();
  const id = newId();
  const code = newCode();
  await db`insert into cases (id, code, name, contact, source, sample_key, lab, answers)
           values (${id}, ${code}, ${o.name}, ${o.contact}, ${o.source}, ${o.sampleKey ?? null}, ${o.lab ? JSON.stringify(o.lab) : null}, ${JSON.stringify(EMPTY_ANSWERS)})`;
  return (await getCase(id))!;
}

export async function addHistory(caseId: string, who: string, body: string) {
  const db = await sql();
  await db`insert into history (case_id, who, body) values (${caseId}, ${who}, ${body})`;
  await db`update cases set updated_at = now() where id = ${caseId}`;
}

export async function addMessage(
  caseId: string,
  who: "assistant" | "vendor",
  body: string,
  o: { files?: string[]; kind?: string; asks?: string[]; writtenBy?: string } = {},
) {
  const db = await sql();
  await db`insert into messages (case_id, who, body, files, kind, asks, written_by)
           values (${caseId}, ${who}, ${body}, ${JSON.stringify(o.files ?? [])}, ${o.kind ?? null}, ${o.asks ? JSON.stringify(o.asks) : null}, ${o.writtenBy ?? null})`;
}

export interface PaperRow {
  id: string;
  case_id: string | null;
  submission_id: string | null;
  draft_code: string | null;
  round: number | null;
  ord: number;
  slot: Kind | null;
  file_name: string;
  mime: string | null;
  size: number;
  sha256: string | null;
  problem: FileProblem | null;
  refused: boolean;
  has_data: boolean;
  wiped_at: string | null;
  created_at: string;
}

export interface ReadingRow {
  paper_id: string;
  which: number;
  reading: Reading;
  model: string | null;
  saved: boolean;
}

/** A paper as the checks see it, plus what the screens show about it. */
export interface PaperView extends Paper {
  size: number;
  mime: string | null;
  saved: boolean; // a saved reading was used
  model: string | null;
  wiped: boolean;
  createdAt: string;
}

export async function papersFor(caseId: string): Promise<PaperView[]> {
  const db = await sql();
  const rows = (await db`select id, case_id, submission_id, draft_code, round, ord, slot, file_name, mime, size, sha256, problem,
                                refused, data is not null as has_data, wiped_at, created_at
                         from papers where case_id = ${caseId} order by round, ord`) as PaperRow[];
  const readings = (await db`select r.paper_id, r.which, r.reading, r.model, r.saved from readings r
                             join papers p on p.id = r.paper_id where p.case_id = ${caseId}`) as ReadingRow[];
  return rows.map((p) => toView(p, readings));
}

export function toView(p: PaperRow, readings: ReadingRow[]): PaperView {
  const first = readings.find((r) => r.paper_id === p.id && r.which === 1);
  const second = readings.find((r) => r.paper_id === p.id && r.which === 2);
  return {
    id: p.id,
    fileName: p.file_name,
    slot: p.slot,
    round: p.round ?? 1,
    order: p.ord,
    problem: first ? null : (p.problem ?? "not_read"),
    first: first?.reading ?? null,
    second: second?.reading ?? null,
    refused: p.refused,
    size: p.size,
    mime: p.mime,
    saved: Boolean(first?.saved),
    model: first?.model ?? null,
    wiped: Boolean(p.wiped_at),
    createdAt: p.created_at,
  };
}

/** Every other case, for check 13. A case never matches itself. */
export async function otherCases(caseId: string): Promise<OtherCase[]> {
  const db = await sql();
  const rows = (await db`select id, name, status, tax_ids from cases where id <> ${caseId}`) as Pick<CaseRow, "id" | "name" | "status" | "tax_ids">[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? "A vendor with no name yet",
    status: r.status,
    gstin: r.tax_ids?.gstin ?? null,
    ein: r.tax_ids?.ein ?? null,
    pan: r.tax_ids?.pan ?? null,
  }));
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await sql();
  const rows = (await db`select value from app_settings where key = ${key}`) as { value: T }[];
  return rows[0]?.value ?? fallback;
}

export async function setSetting(key: string, value: unknown) {
  const db = await sql();
  await db`insert into app_settings (key, value) values (${key}, ${JSON.stringify(value)})
           on conflict (key) do update set value = excluded.value`;
}

export const readingMode = () => getSetting<"live" | "saved">("reading_mode", "live");
