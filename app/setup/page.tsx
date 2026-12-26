import { Suspense } from "react";
import { connection } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { MODEL, gemini, isLimitError } from "@/lib/ai/client";
import { askSetupGemini } from "@/lib/ai/setup-check";
import { MissingSetting } from "@/lib/settings";

/**
 * Build step 0: proves the app can reach Neon and Gemini with the keys in .env.local.
 * It reads one row, saves and loads a 4 MB file, and asks Gemini for one word.
 */

export const metadata = { title: "Setup check · Vendor onboarding" };

type Line = { ok: boolean; title: string; detail: string };

/** Never show a connection string or a key on screen, even inside an error. */
function safe(err: unknown): string {
  if (err instanceof MissingSetting) return err.message;
  let text = err instanceof Error ? err.message : String(err);
  for (const secret of [process.env.GEMINI_API_KEY, process.env.DATABASE_URL]) {
    if (secret) text = text.replaceAll(secret, "[setting hidden]");
  }
  return text
    .replace(/postgres(ql)?:\/\/\S+/gi, "[connection string hidden]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[key hidden]")
    .slice(0, 300);
}

async function neonRow(): Promise<Line> {
  try {
    const rows = await db()`select now() as at, current_database() as name`;
    const row = rows[0] as { at: string | Date; name: string };
    const time = new Date(row.at).toLocaleTimeString("en-GB");
    return { ok: true, title: "Neon read one row", detail: `Database "${row.name}" answered at ${time}.` };
  } catch (err) {
    return { ok: false, title: "Neon did not answer", detail: safe(err) };
  }
}

/** Papers are stored in Neon for up to 48 hours, so check a 4 MB file comes back exactly the same. */
async function neonFile(): Promise<Line> {
  const sql = (() => {
    try {
      return db();
    } catch {
      return null;
    }
  })();
  if (!sql) return { ok: false, title: "Neon could not save a 4 MB file", detail: safe(new MissingSetting("DATABASE_URL")) };
  const id = randomUUID();
  try {
    const bytes = randomBytes(4 * 1024 * 1024);
    const sent = createHash("sha256").update(bytes).digest("hex");
    const started = Date.now();
    await sql`create table if not exists setup_check (id text primary key, data bytea not null)`;
    await sql`insert into setup_check (id, data) values (${id}, decode(${bytes.toString("base64")}, 'base64'))`;
    const rows = await sql`select encode(data, 'base64') as b64 from setup_check where id = ${id}`;
    const back = Buffer.from((rows[0] as { b64: string }).b64, "base64");
    const got = createHash("sha256").update(back).digest("hex");
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    return got === sent
      ? { ok: true, title: "Neon saved and loaded a 4 MB file", detail: `It came back exactly the same, in ${secs} seconds.` }
      : { ok: false, title: "Neon changed the 4 MB file", detail: `It came back as ${back.length} bytes that do not match.` };
  } catch (err) {
    return { ok: false, title: "Neon could not save a 4 MB file", detail: safe(err) };
  } finally {
    await sql`delete from setup_check where id = ${id}`.catch(() => undefined);
  }
}

async function geminiAnswer(): Promise<Line> {
  try {
    const { model, answer, usedBackup } = await askSetupGemini(gemini());
    const note = usedBackup ? ` ${MODEL} was over its limit, so the backup answered.` : "";
    return { ok: true, title: "Gemini answered", detail: `${model} said "${answer}".${note}` };
  } catch (err) {
    if (isLimitError(err)) {
      return { ok: false, title: "Gemini is over its limit", detail: "Both models said the limit is used up. Try again later." };
    }
    return { ok: false, title: "Gemini did not answer", detail: safe(err) };
  }
}

async function Results() {
  await connection(); // run at request time, never while building
  const lines = await Promise.all([neonRow(), neonFile(), geminiAnswer()]);
  const allOk = lines.every((l) => l.ok);
  return (
    <>
      <ul className="mt-6 grid gap-3">
        {lines.map((l) => (
          <li key={l.title} className="rounded-[10px] border border-line bg-sheet px-5 py-4">
            <p className="flex items-center gap-2 font-semibold">
              <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${l.ok ? "bg-pass" : "bg-stop"}`} />
              {l.title}
            </p>
            <p className="mt-1 text-sm text-ink2 [overflow-wrap:anywhere]">{l.detail}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 font-medium" role="status">
        {allOk ? "Step 0 is done. Both services work." : "Fix the lines marked in red, then reload this page."}
      </p>
    </>
  );
}

export default function SetupPage() {
  return (
    <main className="mx-auto max-w-[720px] px-5 py-8">
      <h1 className="text-[27px] font-semibold leading-tight tracking-tight">Setup check</h1>
      <p className="mt-2 max-w-[62ch] text-ink2">
        This page tests the two outside services the app needs. It reads one row from Neon, saves and loads a 4 MB
        test file in Neon, and asks Gemini for one word. It runs again each time you open it.
      </p>
      <Suspense fallback={<p className="mt-6 text-ink2">Checking Neon and Gemini. This takes a few seconds.</p>}>
        <Results />
      </Suspense>
    </main>
  );
}
