import type { Answers, CheckResult, Kind } from "@/lib/checks/types";
import { runChecks, whatNext, type Next } from "@/lib/checks";
import { newId, sql } from "@/lib/db";
import { SAMPLES, sample, type SampleVendor } from "@/lib/data/samples";
import { sampleHashes, samplePaper, sha256 } from "@/lib/samples/papers";
import { inspect } from "@/lib/papers/inspect";
import { receive, type IncomingFile } from "@/lib/intake";
import { addHistory, addMessage, createCase, getCase, papersFor, type CaseRow } from "@/lib/store";
import { APPROVED } from "@/lib/ai/write-message";
import { checkInput } from "@/lib/run";
import { seedReference } from "@/lib/reference";
import { seedSampleKnown } from "@/lib/known-papers";

/**
 * The test lab. Everything here goes through the same intake, reading and checks as a real form.
 * Cases made here carry source "sample" and a "Sample" label everywhere.
 */

export interface Expected {
  next?: Next;
  ask?: number[]; // the amber checks, exactly
  person?: number[]; // the red checks, exactly
  recommendReject?: boolean;
}

export interface StoryStep {
  label: string; // the button
  message?: string;
  answers?: Partial<Answers>;
  papers: { id: string; slot?: Kind }[];
  expected: Expected;
  says: string; // what should happen, in one line
}

export interface Story {
  key: string;
  vendor: string; // sample key
  title: string;
  noCode?: boolean; // the form came with no case code
  steps: StoryStep[];
  then?: string; // what a person does after the last step
}

function formAnswers(v: SampleVendor, o: Partial<Answers> = {}): Partial<Answers> {
  return {
    country: v.country,
    office: v.office,
    companyType: v.companyType,
    account1: v.bank.account,
    account2: v.bank.account,
    group: false,
    ...o,
  };
}

const p = (id: string, slot?: Kind) => ({ id, slot });

export const STORIES: Story[] = [
  {
    key: "coromandel",
    vendor: "coromandel",
    title: "Indian normal vendor",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("coromandel")),
        papers: [p("coromandel/pan-card.pdf", "pan"), p("coromandel/gst-certificate.pdf", "gst"), p("coromandel/cheque.pdf", "bank")],
        expected: { next: "ready", ask: [], person: [] },
        says: "All fourteen checks pass. Ready for a person to approve",
      },
    ],
    then: "Confirm the two outside checks, type a reason and approve.",
  },
  {
    key: "harbor-lane",
    vendor: "harbor-lane",
    title: "US normal vendor",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("harbor-lane")),
        papers: [p("harbor-lane/w9.pdf", "w9"), p("harbor-lane/voided-check.pdf", "bank")],
        expected: { next: "ready", ask: [], person: [] },
        says: "Twelve checks pass. Two are only for Indian companies",
      },
    ],
    then: "Confirm the two outside checks, type a reason and approve.",
  },
  {
    key: "saffron",
    vendor: "saffron",
    title: "Case 1. The everyday mess",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("saffron")),
        papers: [p("faulty/electricity-bill.pdf", "pan"), p("saffron/cheque.pdf", "bank")],
        expected: { next: "vendor", ask: [1, 2, 4], person: [] },
        says: "One message asks for three things",
      },
      {
        label: "Reply with the two tax papers",
        message: "Here are the two tax papers.",
        papers: [p("saffron/pan-card.pdf"), p("saffron/gst-certificate.pdf")],
        expected: { next: "vendor", ask: [4], person: [] },
        says: "The assistant asks only for what is left: the bank letter",
      },
      {
        label: "Reply with the bank letter",
        message: "Sorry, I missed that one. Here is the bank letter.",
        papers: [p("saffron/bank-letter.pdf")],
        expected: { next: "ready", ask: [], person: [] },
        says: "Same account, legal name. Ready to approve",
      },
    ],
  },
  {
    key: "meridian",
    vendor: "meridian",
    title: "Case 2. Fine until you compare",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("meridian")),
        papers: [p("meridian/pan-card.pdf", "pan"), p("meridian/gst-certificate.pdf", "gst"), p("meridian/cheque.pdf", "bank")],
        expected: { next: "vendor", ask: [6], person: [] },
        says: "The form says sole proprietor, the certificate says private limited. The assistant asks which",
      },
      {
        label: "Reply: we are private limited",
        message: "Sorry, wrong option. We are a private limited company.",
        answers: { companyType: "Private limited" },
        papers: [],
        expected: { next: "ready", ask: [], person: [] },
        says: "Corrected. Ready to approve",
      },
    ],
  },
  {
    key: "nilgiri",
    vendor: "nilgiri",
    title: "Case 3. The changed bank account",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("nilgiri")),
        papers: [p("nilgiri/pan-card.pdf", "pan"), p("nilgiri/gst-certificate.pdf", "gst"), p("nilgiri/cheque.pdf", "bank")],
        expected: { next: "vendor", ask: [4], person: [] },
        says: "The cheque shows a brand name. The assistant asks for a letter in the legal name",
      },
      {
        label: "Reply with a letter for a different account",
        message: "Here is the bank letter.",
        papers: [p("nilgiri/bank-letter-new-account.pdf")],
        expected: { next: "person", person: [12] },
        says: "Right name, different account. The assistant stops and a person calls the trusted contact",
      },
    ],
    then: "On the vendor page, choose \"They confirmed the change\" or \"They did not ask for this\".",
  },
  {
    key: "bluepeak",
    vendor: "bluepeak",
    title: "Case 4. The US company with an Indian office",
    steps: [
      {
        label: "Send the form",
        answers: formAnswers(sample("bluepeak")),
        papers: [p("bluepeak/w9.pdf", "w9"), p("bluepeak/bank-letter.pdf", "bank")],
        expected: { next: "vendor", ask: [9], person: [] },
        says: "The bank is in India, the office is in the USA. The assistant asks why",
      },
      {
        label: "Reply: that's our Mumbai branch",
        message: "That's our Mumbai branch. Please pay that office. Its papers are attached.",
        answers: { office: "India" },
        papers: [p("bluepeak/pan-card.pdf"), p("bluepeak/gst-certificate.pdf")],
        expected: { next: "ready", ask: [], person: [] },
        says: "US and Indian checks together. The bank account never changed",
      },
    ],
  },
  {
    key: "copycat",
    vendor: "copycat",
    title: "Case 5. The copycat",
    noCode: true,
    steps: [
      {
        label: "Send a form with no case code",
        answers: formAnswers(sample("copycat")),
        papers: [p("copycat/pan-card.pdf", "pan"), p("copycat/gst-certificate.pdf", "gst"), p("copycat/cheque.pdf", "bank")],
        expected: { next: "person", person: [13], recommendReject: true },
        says: "Same GSTIN as Kaveri, already approved. The app recommends rejecting",
      },
    ],
    then: "Type a reason and reject it.",
  },
];

export const story = (key: string) => STORIES.find((s) => s.key === key) ?? null;

export async function sampleFile(id: string, slot: Kind | null = null): Promise<IncomingFile> {
  const paper = samplePaper(id);
  const bytes = await paper.draw();
  return { name: id.split("/").pop()!, bytes, size: bytes.length, slot };
}

/** Start a sample story: the employee starts the case, then the vendor sends the first form. */
export async function startStory(key: string): Promise<{ caseId: string; runId: string }> {
  const s = story(key);
  if (!s) throw new Error("No such sample");
  const v = sample(s.vendor);
  // Pressing a sample button again replaces its earlier open copy, so two copies never match each other on check 13.
  const db = await sql();
  await db`delete from cases where source = 'sample' and sample_key = ${v.key} and status = 'pending' and not is_history`;
  const c = s.noCode
    ? null
    : await createCase({ name: v.name, contact: v.contact, source: "sample", sampleKey: v.key });
  if (c) await addHistory(c.id, "You", `Started the case with ${v.contact} as the trusted contact (test lab)`);
  return sendStoryStep(s, 0, c);
}

export async function nextStoryStep(caseId: string): Promise<{ caseId: string; runId: string }> {
  const c = await getCase(caseId);
  const s = c?.lab?.story ? story(c.lab.story) : null;
  if (!c || !s) throw new Error("This case is not a sample story");
  const step = (c.lab?.step ?? 0) + 1;
  if (step >= s.steps.length) throw new Error("This story has no more steps");
  return sendStoryStep(s, step, c);
}

async function sendStoryStep(s: Story, i: number, c: CaseRow | null) {
  const step = s.steps[i];
  const files = await Promise.all(step.papers.map((x) => sampleFile(x.id, x.slot ?? null)));
  const out = await receive({
    caseId: c?.id,
    source: "sample",
    answers: step.answers ?? {},
    message: step.message,
    files,
    name: s.noCode ? null : sample(s.vendor).name,
    lab: { story: s.key, step: i },
    sampleKey: s.vendor,
  });
  return out;
}

/** What a person expected against what happened. Only the parts the tester set are compared. */
export function compare(expected: Expected | null | undefined, results: CheckResult[] | null, next: Next | null) {
  const rows: { what: string; expected: string; actual: string; match: boolean }[] = [];
  if (!expected || !results) return { rows, match: null as boolean | null };
  const list = (r: string) => results.filter((x) => x.result === r).map((x) => x.n);
  const fmt = (ns: number[]) => (ns.length ? ns.join(", ") : "none");
  if (expected.next) rows.push({ what: "Goes to", expected: say(expected.next), actual: next ? say(next) : "not finished", match: expected.next === next });
  if (expected.ask) rows.push({ what: "Amber checks", expected: fmt(expected.ask), actual: fmt(list("ask")), match: fmt(expected.ask) === fmt(list("ask")) });
  if (expected.person) rows.push({ what: "Red checks", expected: fmt(expected.person), actual: fmt(list("person")), match: fmt(expected.person) === fmt(list("person")) });
  if (expected.recommendReject !== undefined) {
    const actual = results.some((x) => x.recommendReject);
    rows.push({ what: "Recommends rejecting", expected: expected.recommendReject ? "yes" : "no", actual: actual ? "yes" : "no", match: actual === expected.recommendReject });
  }
  return { rows, match: rows.every((r) => r.match) };
}

const say = (n: Next) => ({ person: "a person", vendor: "the vendor", ready: "ready to approve" })[n];

/** Send one faulty (or any) sample paper to a case as a reply. */
export async function sendPaperAsReply(caseId: string, paperId: string) {
  return receive({ caseId, source: "sample", answers: {}, message: "Sending another paper (test lab).", files: [await sampleFile(paperId)] });
}

/**
 * Reset: clear every case, then add Kaveri and Lakeshore back as approved, labelled "Sample history".
 * They are read from their saved readings and checked by the same fourteen checks.
 */
/** The cases Reset deletes: sample cases, and any case whose files are all our sample papers. */
export function casesToClear(rows: { id: string; source: string; hashes: string[] }[], sampleFiles: ReadonlySet<string>): string[] {
  return rows.filter((r) => r.source === "sample" || r.hashes.every((h) => sampleFiles.has(h))).map((r) => r.id);
}

/**
 * Reset clears every case made only of our made-up sample papers, from a sample button or sent through a form,
 * with their files. A case holding any file that is not one of ours belongs to a real vendor: it stays, with its files.
 */
export async function reset() {
  const db = await sql();
  const known = await sampleHashes();
  const rows = (await db`select c.id, c.source, coalesce(array_agg(p.sha256) filter (where p.sha256 is not null), '{}') as hashes
                         from cases c left join papers p on p.case_id = c.id group by c.id, c.source`) as { id: string; source: string; hashes: string[] }[];
  const clear = casesToClear(rows, known);
  if (clear.length) await db`delete from cases where id = any(${clear})`;
  await db`delete from submissions where case_id is null or case_id not in (select id from cases)`;
  await db`delete from papers where case_id is null`;
  await db`delete from messages where case_id is null`; // chat questions from forms that were never sent
  await db`delete from google_parts`;
  // The built-in data in the database: banks and state codes are added if missing, and our sample papers are
  // copied into known papers again. Papers a tester added in the test lab are kept, like saved tests.
  await seedReference();
  await seedSampleKnown();
  for (const v of SAMPLES.filter((x) => x.history)) await seedHistory(v);
}

async function seedHistory(v: SampleVendor) {
  const db = await sql();
  const c = await createCase({ name: v.name, contact: v.contact, source: "sample", sampleKey: v.key });
  await db`update cases set is_history = true where id = ${c.id}`;
  const ids = v.country === "USA" ? [`${v.key}/w9.pdf`, `${v.key}/voided-check.pdf`] : [`${v.key}/pan-card.pdf`, `${v.key}/gst-certificate.pdf`, `${v.key}/cheque.pdf`];
  const slots: Kind[] = v.country === "USA" ? ["w9", "bank"] : ["pan", "gst", "bank"];
  const subId = newId();
  await db`insert into submissions (id, case_id, kind, source, answers, round, status) values (${subId}, ${c.id}, 'form', 'sample', ${JSON.stringify(formAnswers(v))}, 1, 'done')`;
  let ord = 0;
  for (const id of ids) {
    const paper = samplePaper(id);
    const bytes = await paper.draw();
    const look = await inspect(bytes, bytes.length);
    const pid = newId();
    ord += 1;
    await db`insert into papers (id, case_id, submission_id, part, round, ord, slot, file_name, mime, size, sha256)
             values (${pid}, ${c.id}, ${subId}, ${ord}, 1, ${ord}, ${slots[ord - 1]}, ${id.split("/").pop()!}, ${look.mime}, ${bytes.length}, ${await sha256(bytes)})`;
    await db`insert into readings (id, paper_id, which, doc_type, reading, saved) values (${newId()}, ${pid}, 1, ${paper.docType}, ${JSON.stringify(paper.reading)}, true)`;
  }
  const answers = { ...(c.answers as Answers), ...formAnswers(v) };
  await db`update cases set round = 1, answers = ${JSON.stringify(answers)},
           baseline = ${JSON.stringify({ accounts: [v.bank.account], bankCode: v.bank.code, confirmedWith: null })} where id = ${c.id}`;
  const fresh = (await getCase(c.id))!;
  const papers = await papersFor(c.id);
  const results = runChecks(await checkInput(fresh, papers));
  const { taxIds } = await import("@/lib/checks");
  await db`update cases set results = ${JSON.stringify(results)}, next = ${whatNext(results)}, tax_ids = ${JSON.stringify(taxIds(papers))},
           status = 'approved', reason = 'Sample history: approved before the demo started', decided_at = now(),
           reg_confirmed_at = now(), bank_confirmed_at = now() where id = ${c.id}`;
  await addMessage(c.id, "assistant", APPROVED, { kind: "approved", writtenBy: "fixed" });
  await addHistory(c.id, "System", "Sample history: approved before the demo started, from saved readings");
}
