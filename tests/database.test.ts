import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Bugs that only show with the real database: partial saves, races, reminders, decisions.
 * It needs Neon, so it runs only when asked:  npm run test:db
 * Gemini is never called: papers use their saved readings, and replies are read by a stand-in.
 * Every case made here is deleted at the end. Nothing else in the database is touched.
 */
const READ_REPLY = vi.hoisted(() => vi.fn(async () => ({ fields: {}, read: true }) as { fields: Record<string, string>; read: boolean }));

// A test can make reading slow, as a busy Gemini is (up to 60 s a model).
const SLOW = vi.hoisted(() => ({ ms: 0 }));
vi.mock("@/lib/ai/read-paper", async (orig) => {
  const real = await orig<typeof import("@/lib/ai/read-paper")>();
  return {
    ...real,
    readPaper: async (file: Parameters<typeof real.readPaper>[0]) => {
      if (SLOW.ms) await new Promise((r) => setTimeout(r, SLOW.ms));
      return real.readPaper(file, "saved");
    },
  };
});
vi.mock("@/lib/ai/write-message", async (orig) => {
  const real = await orig<typeof import("@/lib/ai/write-message")>();
  return {
    ...real,
    writeMessage: async (asks: Parameters<typeof real.templateMessage>[0], first: boolean) => ({ text: real.templateMessage(asks, first), writtenBy: "template" }),
  };
});
// Other cases already in the database must not change these results (check 13 compares with them).
// The test lab's "Use saved readings" is on, as in the screen tests.
vi.mock("@/lib/store", async (orig) => ({ ...(await orig<object>()), otherCases: async () => [], readingMode: async () => "saved" }));
vi.mock("@/lib/ai/read-reply", async (orig) => ({ ...(await orig<object>()), readReply: READ_REPLY }));

const { sql } = await import("@/lib/db");
const { receive } = await import("@/lib/intake");
const { executeRun, startRun } = await import("@/lib/run");
const { approve, reject, confirmOutside, confirmChange, refuseChange, addContact } = await import("@/lib/decide");
const { chase } = await import("@/lib/chase");
const { createCase, getCase } = await import("@/lib/store");
const { sampleFile } = await import("@/lib/lab");
const { startPart, filePart, finishParts } = await import("@/lib/google");
const { sample } = await import("@/lib/data/samples");

const made = new Set<string>();
const tag = `DBTEST-${Date.now().toString(36)}`;

async function track<T extends { caseId: string }>(p: Promise<T>): Promise<T> {
  const out = await p;
  made.add(out.caseId);
  return out;
}

function form(key: string, extra: Record<string, unknown> = {}) {
  const v = sample(key);
  return { country: v.country, office: v.office, companyType: v.companyType, account1: v.bank.account, account2: v.bank.account, group: false, ...extra };
}

/** A case that has had its first form and first run, like a sample button press. */
async function firstForm(key: "coromandel" | "nilgiri") {
  const c = await createCase({ name: sample(key).name, contact: sample(key).contact, source: "sample" });
  made.add(c.id);
  const files = await Promise.all([
    sampleFile(`${key}/pan-card.pdf`, "pan"),
    sampleFile(`${key}/gst-certificate.pdf`, "gst"),
    sampleFile(`${key}/cheque.pdf`, "bank"),
  ]);
  const out = await receive({ caseId: c.id, source: "sample", answers: form(key), files });
  await executeRun(out.runId);
  return c.id;
}

async function reply(caseId: string, o: { message?: string; papers?: string[]; answers?: Record<string, unknown>; source?: "sample" | "ours" }) {
  const files = await Promise.all((o.papers ?? []).map((id) => sampleFile(id)));
  const out = await receive({ caseId, source: o.source ?? "sample", answers: o.answers ?? {}, message: o.message, files });
  await executeRun(out.runId);
  return out;
}

const runAgain = async (caseId: string) => executeRun(await startRun(caseId));
const count = async (q: Promise<unknown>) => ((await q) as { n: number }[])[0].n;

describe.skipIf(!process.env.DATABASE_URL)("with the real database", { timeout: 90_000 }, () => {
  beforeEach(() => {
    SLOW.ms = 0;
    READ_REPLY.mockReset();
    READ_REPLY.mockResolvedValue({ fields: {}, read: true });
  });

  afterAll(async () => {
    const db = await sql();
    if (made.size) await db`delete from cases where id = any(${[...made]})`;
  });

  it("a reply Gemini could not read is not marked as read, goes to a person, and is read on the next run", async () => {
    const id = await firstForm("coromandel");
    READ_REPLY.mockResolvedValue({ fields: {}, read: false });
    await reply(id, { message: "That's our Mumbai branch.", source: "ours" });
    const db = await sql();
    const unread = await count(db`select count(*)::int as n from submissions where case_id = ${id} and kind = 'reply'
                                  and coalesce(answers->>'replyRead', '') = ''`);
    expect(unread).toBe(1);
    expect((await getCase(id))!.next).toBe("person");

    READ_REPLY.mockResolvedValue({ fields: { office: "India" }, read: true });
    await runAgain(id);
    expect(READ_REPLY).toHaveBeenLastCalledWith("That's our Mumbai branch.");
    expect((await getCase(id))!.answers.office).toBe("India");
  });

  it("with saved readings on, a test lab reply uses its picked answers, labelled Saved reading, and never waits for Gemini", async () => {
    const id = await firstForm("coromandel");
    READ_REPLY.mockResolvedValue({ fields: {}, read: false });
    const out = await reply(id, { message: "Sorry, wrong option. We are a private limited company.", answers: { companyType: "Private limited" } });
    expect(READ_REPLY).not.toHaveBeenCalled();
    const c = (await getCase(id))!;
    expect(c.reply_unread).toBe(false);
    expect(c.answers.companyType).toBe("Private limited");
    const db = await sql();
    const steps = (await db`select s.sentence, s.saved from run_steps s join runs r on r.id = s.run_id
                            where r.id = ${out.runId} and s.kind = 'reply'`) as { sentence: string; saved: boolean }[];
    expect(steps[0]).toMatchObject({ saved: true });
    expect(steps[0].sentence).toMatch(/^Saved reading/);
  });

  it("refusing a bank change puts the first account back in the answers", async () => {
    const v = sample("nilgiri");
    const id = await firstForm("nilgiri");
    await reply(id, { papers: ["nilgiri/bank-letter-new-account.pdf"], answers: { account1: v.laterAccount, account2: v.laterAccount } });
    expect((await getCase(id))!.results![11].result).toBe("person");
    await executeRun(await refuseChange(id), { messageSent: true });
    const c = (await getCase(id))!;
    expect(c.answers.account1).toBe(v.bank.account);
    expect(c.answers.account2).toBe(v.bank.account);
    expect(c.results![4].result).not.toBe("ask"); // check 5 does not ask which number is right
  });

  it("a confirmation made for one bank account or tax ID stops counting when it changes", async () => {
    const v = sample("nilgiri");
    const id = await firstForm("nilgiri");
    await confirmOutside(id, "reg");
    await confirmOutside(id, "bank");
    await reply(id, { papers: ["nilgiri/bank-letter-new-account.pdf"], answers: { account1: v.laterAccount, account2: v.laterAccount } });
    await executeRun(await confirmChange(id));
    let c = (await getCase(id))!;
    expect(c.bank_confirmed_at).toBeNull(); // the new account has not been confirmed yet
    expect(c.reg_confirmed_at).not.toBeNull(); // the tax ID did not change

    await reply(id, { papers: ["meridian/gst-certificate.pdf"] }); // a different GSTIN arrives
    c = (await getCase(id))!;
    expect(c.reg_confirmed_at).toBeNull();
  });

  it("a new trusted contact undoes the bank phone check, whichever button changed it", async () => {
    const id = await firstForm("coromandel");
    await confirmOutside(id, "bank");
    expect((await getCase(id))!.bank_confirmed_at).not.toBeNull();
    await addContact(id, "Someone Else");
    const c = (await getCase(id))!;
    expect(c.contact).toBe("Someone Else");
    expect(c.bank_confirmed_at).toBeNull();
  });

  it("a mistyped account number is asked about, and never kept as the first account for check 12", async () => {
    const v = sample("coromandel");
    const c = await createCase({ name: v.name, contact: v.contact, source: "sample" });
    made.add(c.id);
    const files = [await sampleFile("coromandel/cheque.pdf", "bank")];
    const out = await receive({ caseId: c.id, source: "sample", answers: form("coromandel", { account2: "12" }), files });
    await executeRun(out.runId);
    const after = (await getCase(c.id))!;
    expect(after.baseline.accounts).toEqual([v.bank.account]);
    expect(after.results!.find((r) => r.n === 5)!.result).toBe("ask");
  });

  it("confirming a bank change while a run is going waits, so the run cannot save its old copy over it", async () => {
    const v = sample("nilgiri");
    const id = await firstForm("nilgiri");
    await reply(id, { papers: ["nilgiri/bank-letter-new-account.pdf"], answers: { account1: v.laterAccount, account2: v.laterAccount } });
    expect((await getCase(id))!.results!.find((r) => r.n === 12)!.result).toBe("person");
    // Another reply arrives, and its words take a while to read.
    READ_REPLY.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 4_000));
      return { fields: {}, read: true };
    });
    const out = await receive({ caseId: id, source: "ours", answers: {}, message: "Any news?", files: [] });
    const going = executeRun(out.runId);
    await new Promise((r) => setTimeout(r, 1_500));
    await expect(confirmChange(id)).rejects.toThrow(/still running/);
    await going;
    // Once it has finished, the same click works, and the new account is what check 12 compares with.
    READ_REPLY.mockResolvedValue({ fields: {}, read: true });
    await executeRun(await confirmChange(id));
    const c = (await getCase(id))!;
    expect(c.baseline.accounts).toEqual([v.laterAccount]);
    expect(c.results!.find((r) => r.n === 12)!.result).toBe("pass");
  });

  it("a person takes over on day 10, even if the daily job missed the reminders", async () => {
    const c = await createCase({ name: tag, contact: "Asha", source: "sample" });
    made.add(c.id);
    const db = await sql();
    await db`update cases set waiting_on = 'vendor', reminders = 0, last_ask_at = now() - interval '11 days' where id = ${c.id}`;
    expect(await chase(c.id)).toBe("Handed to a person");
    expect((await getCase(c.id))!.waiting_on).toBe("person");
  });

  it("approve and reject clicked at the same time: only one decision and one message", async () => {
    const c = await createCase({ name: tag, contact: "Asha", source: "sample" });
    made.add(c.id);
    const results = Array.from({ length: 14 }, (_, i) => ({ n: i + 1, title: `Check ${i + 1}`, result: "pass", sentence: "", asks: [], reread: [], acceptable: false, recommendReject: false }));
    const db = await sql();
    await db`update cases set results = ${JSON.stringify(results)}, next = 'ready', round = 1,
             reg_confirmed_at = now(), bank_confirmed_at = now() where id = ${c.id}`;
    const out = await Promise.allSettled([approve(c.id, "All good"), reject(c.id, "Not needed")]);
    expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const decided = await count(db`select count(*)::int as n from messages where case_id = ${c.id} and kind in ('approved', 'rejected')`);
    expect(decided).toBe(1);
  });

  it("a form that fails halfway saves nothing, so the Google Form's retry still counts", async () => {
    const outsideId = `${tag}-half`;
    const good = await sampleFile("coromandel/pan-card.pdf", "pan");
    const broken = { name: "broken.pdf", size: 10, slot: null, get bytes(): Uint8Array { throw new Error("connection lost"); } };
    await expect(receive({ source: "google", code: null, name: `${tag}-half`, outsideId, answers: form("coromandel"), files: [good, broken] })).rejects.toThrow();
    const db = await sql();
    expect(await count(db`select count(*)::int as n from submissions where outside_id = ${outsideId}`)).toBe(0);
    expect(await count(db`select count(*)::int as n from cases where name = ${`${tag}-half`}`)).toBe(0);

    const again = await track(receive({ source: "google", code: null, name: `${tag}-half`, outsideId, answers: form("coromandel"), files: [good] }));
    expect(again.caseId).toBeTruthy();
  });

  it("two finish calls for the same Google Form at once make one case, not an extra empty one", async () => {
    const responseId = `${tag}-race`;
    const db = await sql();
    const empty = () => count(db`select count(*)::int as n from cases c where c.source = 'google'
                                 and not exists (select 1 from submissions s where s.case_id = c.id)`);
    const before = await empty();
    await startPart(responseId, JSON.stringify({ "Which country is your company in?": "India", "Which office will we pay?": "India" }));
    const pan = await sampleFile("coromandel/pan-card.pdf");
    await filePart(responseId, 0, "PAN card", "pan.pdf", false, pan.bytes);
    const outs = await Promise.allSettled([finishParts(responseId), finishParts(responseId)]);
    for (const o of outs) if (o.status === "fulfilled" && o.value) made.add(o.value.caseId);
    expect(outs.every((o) => o.status === "fulfilled")).toBe(true);
    const cases = new Set(outs.flatMap((o) => (o.status === "fulfilled" && o.value ? [o.value.caseId] : [])));
    expect(cases.size).toBe(1); // both answers point at the same one case
    expect(await empty()).toBe(before);
  });

  it("a Google Form saved but never run is run when the script sends finish again", async () => {
    const responseId = `${tag}-norun`;
    const db = await sql();
    await startPart(responseId, JSON.stringify({ "Which country is your company in?": "India" }));
    const first = await finishParts(responseId);
    made.add(first!.caseId);
    await db`delete from runs where case_id = ${first!.caseId}`; // as if starting the run had failed
    const second = await finishParts(responseId);
    expect(second?.caseId).toBe(first!.caseId);
  });

  it("a run waiting on a slow reader keeps saying it is alive, so it never looks stopped", async () => {
    const { HEARTBEAT_MS } = await import("@/lib/run");
    const v = sample("coromandel");
    const c = await createCase({ name: v.name, contact: v.contact, source: "sample" });
    made.add(c.id);
    const files = [await sampleFile("coromandel/cheque.pdf", "bank")];
    const out = await receive({ caseId: c.id, source: "sample", answers: form("coromandel"), files });
    SLOW.ms = HEARTBEAT_MS + 6_000;
    const going = executeRun(out.runId);
    await new Promise((r) => setTimeout(r, HEARTBEAT_MS + 3_000)); // the paper is still being read
    const db = await sql();
    const age = ((await db`select extract(epoch from now() - updated_at)::float as s from runs where id = ${out.runId}`) as { s: number }[])[0].s;
    await going;
    expect(age * 1000).toBeLessThan(HEARTBEAT_MS);
  });

  it('"Run again" pressed twice at once: one run, carried out once', async () => {
    const id = await firstForm("coromandel");
    const db = await sql();
    await db`update runs set updated_at = now() - interval '2 minutes', status = 'running' where case_id = ${id}`; // a run that stopped
    const [a, b] = await Promise.all([startRun(id), startRun(id)]);
    expect(a).toBe(b);
    await Promise.all([executeRun(a), executeRun(b)]);
    expect(await count(db`select count(*)::int as n from runs where case_id = ${id} and status = 'running'`)).toBe(0);
    expect(await count(db`select count(*)::int as n from run_steps where run_id = ${a} and kind = 'check'`)).toBe(14);
  });

  it("a form that arrives while a run is going is still checked, by a run that follows", async () => {
    const id = await firstForm("nilgiri");
    const db = await sql();
    const runId = await startRun(id);
    await db`update cases set round = round + 1 where id = ${id}`; // something new arrived after this run began
    await executeRun(runId);
    const runs = (await db`select round, status from runs where case_id = ${id} order by started_at desc limit 1`) as { round: number; status: string }[];
    expect(runs[0]).toMatchObject({ round: (await getCase(id))!.round, status: "done" });
  });

  it("after a reminder, running again does not send the same ask a second time", async () => {
    const id = await firstForm("nilgiri");
    expect(await chase(id, true)).toBe("Day 3 reminder sent");
    await runAgain(id);
    const db = await sql();
    expect(await count(db`select count(*)::int as n from messages where case_id = ${id} and kind = 'ask'`)).toBe(1);
  });

  it("email alerts: sent with only a link, or failed and saved, and nothing else changes (Resend is a stand-in here)", async () => {
    const { sendAlert } = await import("@/lib/email");
    const c = await createCase({ name: `Email test ${tag}`, contact: "Ann Alert", source: "ours" });
    made.add(c.id);
    const db = await sql();
    expect(await sendAlert(c.id)).toBe("no_email");
    await db`update cases set email = 'ann@example.test' where id = ${c.id}`;
    const before = process.env.RESEND_API_KEY;
    try {
      delete process.env.RESEND_API_KEY;
      expect(await sendAlert(c.id)).toBe("not_set_up");
      process.env.RESEND_API_KEY = "test-key-not-real";
      let sentBody = "";
      const okFetch = (async (_url: string, init: RequestInit) => {
        sentBody = String(init.body);
        return new Response('{"id":"x"}', { status: 200 });
      }) as unknown as typeof fetch;
      expect(await sendAlert(c.id, okFetch)).toBe("sent");
      const sent = JSON.parse(sentBody) as { to: string[]; text: string; subject: string };
      expect(sent.to).toEqual(["ann@example.test"]);
      expect(sent.text).toContain(`/inbox/${c.code}`);
      expect(sent.text).not.toContain("Email test");
      const failFetch = (async () =>
        new Response('{"statusCode":403,"message":"You can only send testing emails to your own email address (owner@example.test)."}', { status: 403 })) as unknown as typeof fetch;
      expect(await sendAlert(c.id, failFetch)).toBe("failed");
      const last = ((await db`select body from history where case_id = ${c.id} order by id desc limit 1`) as { body: string }[])[0].body;
      expect(last).toContain("only send testing emails to your own email address");
      expect(last).toContain("o***@example.test");
      expect(last).not.toContain("owner@example.test");
      expect(last).toContain("onboarding@resend.dev");
    } finally {
      if (before === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = before;
    }
    const hist = (await db`select body from history where case_id = ${c.id} order by id`) as { body: string }[];
    expect(hist.map((h) => h.body).join("\n")).toMatch(/not set up yet[\s\S]*Email alert sent to a\*\*\*@example.test[\s\S]*Email alert failed/);
    expect((await getCase(c.id))!.status).toBe("pending");
  });
  it("reset clears chat questions from forms that were never sent", async () => {
    const { reset } = await import("@/lib/lab");
    const db = await sql();
    const draft = `test-draft-${Date.now()}`;
    await db`insert into messages (draft_code, who, body, kind) values (${draft}, 'vendor', 'A question from a form never sent', 'question')`;
    await reset();
    const left = (await db`select count(*)::int as n from messages where draft_code = ${draft}`) as { n: number }[];
    expect(left[0].n).toBe(0);
  });
  it("setting up the tables takes one request to the database, not one per table", async () => {
    const { ensureSchema, forgetSchemaForTests } = await import("@/lib/db");
    forgetSchemaForTests();
    const calls = vi.spyOn(globalThis, "fetch");
    try {
      const t = Date.now();
      await ensureSchema();
      console.log(`setup: ${calls.mock.calls.length} request(s) in ${Date.now() - t} ms`);
      expect(calls.mock.calls.length).toBe(1);
      await ensureSchema(); // already done: no request at all
      expect(calls.mock.calls.length).toBe(1);
    } finally {
      calls.mockRestore();
    }
  });
  it("setting up the tables never makes other queries wait, even while a slow query is running", async () => {
    const { db, ensureSchema, forgetSchemaForTests } = await import("@/lib/db");
    const other = db();
    const slow = other`select pg_sleep(6), (select count(*) from cases)`; // holds a read lock on cases for 6 s, however many rows
    await new Promise((r) => setTimeout(r, 500));
    forgetSchemaForTests();
    const setup = ensureSchema(); // a fresh process starting, such as a Vercel cold start
    await new Promise((r) => setTimeout(r, 1000));
    const t = Date.now();
    await other`select count(*) from runs`;
    const waited = Date.now() - t;
    await Promise.all([slow, setup]);
    console.log(`a plain query waited ${waited} ms during setup`);
    expect(waited).toBeLessThan(3000);
  });
});
