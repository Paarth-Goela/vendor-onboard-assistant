import type { CheckResult } from "@/lib/checks/types";
import { sql } from "@/lib/db";
import { approveBlockers } from "@/lib/decide";
import { compare } from "@/lib/lab";
import { latestRun, STOPPED_AFTER_MS } from "@/lib/run";
import { getCase, getSetting, papersFor, type CaseRow, type PaperView } from "@/lib/store";

/** What the screens need, worked out on the server. Same words everywhere. */

export type Group = "you" | "vendor" | "hold" | "done";
export interface CaseState {
  group: Group;
  tag: "g" | "a" | "r" | "b";
  label: string;
  why: string;
  button: "Review" | "Open";
  /** A short word for where the case stands, shown next to its colour on the dashboard. */
  word: string;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function stateOf(c: CaseRow, running: boolean): CaseState {
  const r = c.results ?? [];
  const amber = r.filter((x) => x.result === "ask");
  const red = r.filter((x) => x.result === "person" && !c.accepted?.[x.n]);
  if (c.status === "approved") return { group: "done", tag: "g", word: "Approved", label: "Approved", why: c.is_history ? "Sample history. Approved before the demo started" : "Everything agreed. This vendor can be paid", button: "Open" };
  if (c.status === "rejected") return { group: "done", tag: "r", word: "Rejected", label: "Rejected", why: c.reason ?? "Rejected by a person", button: "Open" };
  if (c.on_hold) return { group: "hold", tag: "b", word: "On hold", label: "On hold", why: c.hold_reason ? `On hold: ${c.hold_reason}` : "On hold", button: "Open" };
  if (c.round < 1) return { group: "vendor", tag: "a", word: "Link sent", label: "Pending", why: "Link sent. Form not filled in yet", button: "Open" };
  if (running || !c.next) return { group: "you", tag: "b", word: "Checks running", label: "Pending", why: "The checks are running", button: "Open" };
  if (c.handed_over) return { group: "you", tag: "a", word: "Handed over", label: "Pending", why: "No reply for 10 days. Please contact them", button: "Review" };
  if (c.next === "vendor") return { group: "vendor", tag: "a", word: "Waiting on vendor", label: "Pending", why: `We asked for ${plural(amber.reduce((n, x) => n + Math.max(1, x.asks.length), 0), "thing")}: ${amber.map((x) => x.sentence).join(". ")}`, button: "Open" };
  if (c.next === "ready" || !red.length) return { group: "you", tag: "b", word: "Ready to approve", label: "Pending", why: "Everything agrees. Ready for you to approve", button: "Review" };
  return { group: "you", tag: "r", word: "Red flag", label: "Pending", why: red.map((x) => x.sentence).join(". "), button: "Review" };
}

export interface Row {
  id: string;
  code: string;
  name: string;
  contact: string | null;
  where: string;
  source: CaseRow["source"];
  sample: boolean;
  updated: string;
  /** When the case was made, and when a person approved or rejected it. Sample history is left out of the average. */
  created: string;
  decided: string | null;
  history: boolean;
  results: CheckResult[] | null;
  state: CaseState;
}

export async function dashboard(): Promise<{ rows: Row[]; hideSamples: boolean }> {
  const db = await sql();
  const hideSamples = await getSetting<boolean>("hide_samples", false);
  const cases = (await db`select * from cases order by updated_at desc limit 200`) as CaseRow[];
  const live = new Set(
    ((await db`select distinct case_id from runs where status = 'running' and updated_at > now() - interval '60 seconds'`) as { case_id: string }[]).map((r) => r.case_id),
  );
  const rows = cases
    .filter((c) => !(hideSamples && c.source === "sample"))
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name ?? "Name not known yet",
      contact: c.contact,
      where: c.answers.country ?? "Country not given",
      source: c.source,
      sample: c.source === "sample",
      updated: c.updated_at,
      created: c.created_at,
      decided: c.decided_at ?? null,
      history: Boolean(c.is_history),
      results: c.results,
      state: stateOf(c, live.has(c.id)),
    }));
  return { rows, hideSamples };
}

export interface Message {
  id: number;
  who: "assistant" | "vendor" | "team";
  body: string;
  files: string[];
  kind: string | null;
  written_by: string | null;
  for_person?: boolean; // a chat question the help text does not cover, saved for a person
  created_at: string;
}
export interface History {
  id: number;
  who: string;
  body: string;
  created_at: string;
}

export async function messagesFor(caseId: string): Promise<Message[]> {
  const db = await sql();
  return (await db`select id, who, body, files, kind, written_by, for_person, created_at from messages where case_id = ${caseId} order by id`) as Message[];
}

export async function caseDetail(id: string) {
  const c = await getCase(id);
  if (!c) return null;
  const db = await sql();
  const [papers, messages, history, run, notes] = await Promise.all([
    papersFor(id),
    messagesFor(id),
    db`select id, who, body, created_at from history where case_id = ${id} order by id` as unknown as Promise<History[]>,
    latestRun(id),
    db`select id, body, created_at from notes where case_id = ${id} order by id desc` as unknown as Promise<{ id: number; body: string; created_at: string }[]>,
  ]);
  const running = run?.status === "running";
  const lab = c.lab?.story ? await import("@/lib/lab").then((m) => m.story(c.lab!.story!)) : null;
  const step = lab && c.lab?.step !== undefined ? lab.steps[c.lab.step] : null;
  const expected = step?.expected ?? c.lab?.expected ?? null;
  return {
    c,
    papers: papers as PaperView[],
    messages,
    history: history as History[],
    run,
    running,
    state: stateOf(c, running),
    blockers: approveBlockers(c, running),
    stoppedAfterMs: STOPPED_AFTER_MS,
    lab: lab ? { story: lab, step: c.lab?.step ?? 0, hasNext: (c.lab?.step ?? 0) + 1 < lab.steps.length, says: step?.says ?? "" } : null,
    expected: expected && !running ? compare(expected, c.results, c.next) : null,
    notes,
  };
}
export type CaseDetail = NonNullable<Awaited<ReturnType<typeof caseDetail>>>;

/** For the vendor: only their own messages. Never a check result, a red flag or a reason. */
export async function inbox(code: string) {
  const db = await sql();
  const rows = (await db`select id, code, name, status, round, waiting_on, next, results, answers from cases where upper(code) = upper(${code.trim()})`) as Pick<
    CaseRow,
    "id" | "code" | "name" | "status" | "round" | "waiting_on" | "next" | "results" | "answers"
  >[];
  const c = rows[0];
  if (!c) return null;
  const messages = await messagesFor(c.id);
  const asking = c.status === "pending" && c.next === "vendor" && c.waiting_on === "vendor";
  // Quick answers are offered only for what the assistant asked about, never for red flags.
  const amber = asking ? (c.results ?? []).filter((r) => r.result === "ask").map((r) => r.n) : [];
  return {
    code: c.code,
    name: c.name,
    status: c.status,
    sentForm: c.round > 0,
    asking,
    quick: { companyType: amber.includes(6), office: amber.includes(9), account: amber.includes(5), nameReason: amber.includes(4) },
    country: c.answers.country,
    messages,
  };
}
