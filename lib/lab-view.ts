import { sql } from "@/lib/db";
import { STORIES, compare } from "@/lib/lab";
import { samplePapers } from "@/lib/samples/papers";
import { getSetting, readingMode, type CaseRow } from "@/lib/store";
import { ensureDefaultTests, listTests } from "@/lib/builder";

/** Everything the test lab shows. */
export async function labData() {
  const db = await sql();
  await ensureDefaultTests();
  const [mode, hideSamples, tests] = await Promise.all([readingMode(), getSetting<boolean>("hide_samples", false), listTests()]);
  const cases = (await db`select * from cases where source = 'sample' and not is_history order by updated_at desc limit 50`) as CaseRow[];
  const approved = new Set(cases.filter((c) => c.status === "approved").map((c) => c.sample_key));
  const byId = new Map(cases.map((c) => [c.id, c]));
  return {
    mode,
    hideSamples,
    stories: STORIES.map((s) => ({ key: s.key, title: s.title, steps: s.steps.map((x) => x.says), then: s.then ?? null, approvedBefore: approved.has(s.vendor) })),
    open: cases.filter((c) => c.status === "pending").map((c) => ({ id: c.id, code: c.code, name: c.name ?? "Name not known", round: c.round, waiting: c.waiting_on, reminders: c.reminders, handedOver: c.handed_over })),
    recent: cases.slice(0, 12).map((c) => {
      const story = c.lab?.story ? STORIES.find((s) => s.key === c.lab!.story) : null;
      const expected = story ? story.steps[c.lab?.step ?? 0]?.expected : c.lab?.expected;
      // After a person confirms a bank change or accepts a check, the result changes on purpose. That is not a mismatch.
      const personActed = Boolean(c.baseline?.confirmedWith) || Object.keys(c.accepted ?? {}).length > 0;
      const result = compare(expected, c.results, c.next);
      return {
        id: c.id,
        name: c.name ?? "Name not known",
        what: story ? `${story.title}, step ${(c.lab?.step ?? 0) + 1}` : c.lab?.test ? `Test: ${c.lab.test}` : "Sample",
        status: c.status,
        personActed,
        result: personActed ? { ...result, match: null } : result,
      };
    }),
    faulty: samplePapers()
      .filter((p) => p.faulty)
      .map((p) => ({ id: p.id, label: p.label, expect: p.expect })),
    papers: samplePapers().map((p) => ({ id: p.id, label: p.label, faulty: p.faulty })),
    tests: tests.map((t) => {
      const c = t.last_case_id ? byId.get(t.last_case_id) : null;
      return { id: t.id, name: t.name, lastRun: t.last_run_at, caseId: c?.id ?? null, match: c ? compare(t.expected, c.results, c.next).match : null };
    }),
  };
}
export type LabData = Awaited<ReturnType<typeof labData>>;
