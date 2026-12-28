import { z } from "zod";
import type { Answers, Kind } from "@/lib/checks/types";
import { newId, sql } from "@/lib/db";
import { NotAllowed } from "@/lib/decide";
import { receive, type IncomingFile } from "@/lib/intake";
import { STORIES, sampleFile, type Expected, type Story } from "@/lib/lab";
import { sample } from "@/lib/data/samples";
import { samplePapers } from "@/lib/samples/papers";
import { addHistory, createCase, getCase } from "@/lib/store";

/**
 * The test form builder. A test is a list of fields, built by hand or by dragging. It is sent through the
 * same intake, reading and checks as a real form. It never changes the vendor's real form.
 */

export const MAX_FIELDS = 30;
export const MAX_VALUE = 2000;

export const ANSWER_KEYS = [
  "company",
  "contact",
  "code",
  "country",
  "office",
  "companyType",
  "account1",
  "account2",
  "group",
  "parentName",
  "nameReason",
  "message",
] as const;
export type AnswerKey = (typeof ANSWER_KEYS)[number];

export const SLOTS = ["pan", "gst", "w9", "bank", "none"] as const;

const Field = z.discriminatedUnion("type", [
  z.object({ id: z.string().max(40), type: z.literal("answer"), key: z.enum(ANSWER_KEYS), value: z.string().max(MAX_VALUE) }),
  z.object({ id: z.string().max(40), type: z.literal("paper"), slot: z.enum(SLOTS), paperId: z.string().max(120) }),
  z.object({ id: z.string().max(40), type: z.literal("upload"), slot: z.enum(SLOTS), fileName: z.string().max(200) }),
  z.object({ id: z.string().max(40), type: z.literal("custom"), label: z.string().max(100), value: z.string().max(MAX_VALUE) }),
]);
export type BuilderField = z.infer<typeof Field>;

const ExpectedSchema = z
  .object({
    next: z.enum(["person", "vendor", "ready"]).optional(),
    ask: z.array(z.number().int().min(1).max(14)).max(14).optional(),
    person: z.array(z.number().int().min(1).max(14)).max(14).optional(),
    recommendReject: z.boolean().optional(),
  })
  .nullable();

export const Spec = z.object({
  name: z.string().max(100),
  sendAs: z.enum(["new", "reply"]),
  replyTo: z.string().max(64).nullable(),
  fields: z.array(Field).max(MAX_FIELDS),
  expected: ExpectedSchema,
});
export type Spec = z.infer<typeof Spec>;

export function parseSpec(raw: unknown): Spec {
  const out = Spec.safeParse(raw);
  if (!out.success) throw new NotAllowed(`This test cannot be sent: ${out.error.issues[0]?.message ?? "it is not valid"}. At most ${MAX_FIELDS} fields and ${MAX_VALUE} characters each.`);
  return out.data;
}

/** Send a built test. Uploaded files come alongside the spec, matched by field ID. */
export async function sendSpec(spec: Spec, uploads: Map<string, IncomingFile> = new Map()) {
  const known = new Set(samplePapers().map((p) => p.id));
  const answers: Partial<Answers> = {};
  const extras: { label: string; value: string }[] = [];
  const files: IncomingFile[] = [];
  let company = "";
  let contact = "";
  let code = "";
  let message = "";
  for (const f of spec.fields) {
    if (f.type === "answer") {
      const v = f.value.trim();
      if (!v) continue; // any field may be left empty
      if (f.key === "company") company = v;
      else if (f.key === "contact") contact = v;
      else if (f.key === "code") code = v;
      else if (f.key === "message") message = v;
      else if (f.key === "group") answers.group = /^y/i.test(v) ? true : /^n/i.test(v) ? false : null;
      else if (f.key === "country" || f.key === "office") answers[f.key] = v === "India" || v === "USA" ? v : null;
      else answers[f.key] = v;
    } else if (f.type === "custom") {
      if (f.label.trim() || f.value.trim()) extras.push({ label: f.label.trim() || "Untitled", value: f.value.trim() });
    } else if (f.type === "paper") {
      if (!known.has(f.paperId)) throw new NotAllowed("One of the sample papers does not exist.");
      files.push(await sampleFile(f.paperId, slotOf(f.slot)));
    } else {
      const u = uploads.get(f.id);
      if (u) files.push({ ...u, slot: slotOf(f.slot) });
    }
  }

  let caseId: string | undefined;
  if (spec.sendAs === "reply") {
    if (!spec.replyTo) throw new NotAllowed("Pick the case this reply is for.");
    const c = await getCase(spec.replyTo);
    if (!c) throw new NotAllowed("That case no longer exists. A reset may have cleared it.");
    caseId = c.id;
  } else if (!code) {
    const c = await createCase({ name: company || null, contact: contact || null, source: "sample", lab: { test: spec.name } });
    await addHistory(c.id, "Test lab", `Started from the test form builder: "${spec.name || "Untitled test"}"${contact ? `, with ${contact} as the trusted contact` : ", with no trusted contact"}`);
    caseId = c.id;
  }
  const out = await receive({ caseId, code: code || null, source: "sample", answers, extras, message: message || undefined, files, name: company || null });
  const db = await sql();
  await db`update cases set lab = coalesce(lab, '{}'::jsonb) || ${JSON.stringify({ test: spec.name, expected: spec.expected })}::jsonb where id = ${out.caseId}`;
  return out;
}

const slotOf = (s: (typeof SLOTS)[number]): Kind | null => (s === "none" ? null : s);

export async function saveTest(spec: Spec, id?: string) {
  const db = await sql();
  const count = ((await db`select count(*)::int as n from lab_tests`) as { n: number }[])[0].n;
  if (!id && count >= 50) throw new NotAllowed("You can keep at most 50 saved tests. Delete one first.");
  const key = id ?? newId();
  const clean = { ...spec, fields: spec.fields.filter((f) => f.type !== "upload") }; // uploaded files are never kept in a test
  await db`insert into lab_tests (id, name, spec, expected) values (${key}, ${spec.name || "Untitled test"}, ${JSON.stringify(clean)}, ${JSON.stringify(spec.expected)})
           on conflict (id) do update set name = excluded.name, spec = excluded.spec, expected = excluded.expected`;
  return key;
}

export interface SavedTest {
  id: string;
  name: string;
  spec: Spec;
  expected: Expected | null;
  last_case_id: string | null;
  last_run_at: string | null;
}

export async function listTests(): Promise<SavedTest[]> {
  const db = await sql();
  return (await db`select id, name, spec, expected, last_case_id, last_run_at from lab_tests order by created_at`) as SavedTest[];
}

export async function runSaved(id: string) {
  const db = await sql();
  const t = ((await db`select spec from lab_tests where id = ${id}`) as { spec: unknown }[])[0];
  if (!t) throw new NotAllowed("That test no longer exists.");
  const spec = parseSpec(t.spec);
  const out = await sendSpec({ ...spec, sendAs: "new", replyTo: null });
  await db`update lab_tests set last_case_id = ${out.caseId}, last_run_at = now() where id = ${id}`;
  return out;
}

export async function deleteTest(id: string) {
  const db = await sql();
  await db`delete from lab_tests where id = ${id}`;
}

/** A sample's first form, as builder fields. Used by "Start from" and by the ready-made saved tests. */
export function storySpec(s: Story): Spec {
  const v = sample(s.vendor);
  const first = s.steps[0];
  const a = first.answers ?? {};
  const fields: BuilderField[] = [];
  let k = 0;
  const id = () => `f${++k}`;
  fields.push({ id: id(), type: "answer", key: "company", value: v.name });
  if (!s.noCode) fields.push({ id: id(), type: "answer", key: "contact", value: v.contact ?? "" });
  for (const key of ["country", "office", "companyType", "account1", "account2"] as const) fields.push({ id: id(), type: "answer", key, value: String(a[key] ?? "") });
  fields.push({ id: id(), type: "answer", key: "group", value: a.group ? "Yes" : "No" });
  for (const p of first.papers) fields.push({ id: id(), type: "paper", slot: p.slot ?? "none", paperId: p.id });
  return { name: `${s.title}: first form`, sendAs: "new", replyTo: null, fields, expected: first.expected };
}

/** The five cases and both normal vendors, ready-made as saved tests: each one's first form. */
export async function ensureDefaultTests() {
  const db = await sql();
  const n = ((await db`select count(*)::int as n from lab_tests`) as { n: number }[])[0].n;
  if (n > 0) return;
  for (const s of STORIES) await saveTest(storySpec(s));
}

export async function getTest(id: string): Promise<Spec | null> {
  const db = await sql();
  const t = ((await db`select spec from lab_tests where id = ${id}`) as { spec: unknown }[])[0];
  return t ? parseSpec(t.spec) : null;
}
