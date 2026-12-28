import { sql } from "@/lib/db";
import type { Reading } from "@/lib/checks/types";
import { samplePapers, savedReadingFor, sha256 } from "@/lib/samples/papers";

/**
 * Known papers: files whose correct fields we already hold, so OCR or Gemini cannot get them wrong.
 * A file is known only by a fingerprint of its exact contents (SHA-256), never by its name: a renamed fake
 * "kaveri-gst.pdf" must never get Kaveri's details (rule 7, case 5). One changed byte and it is not known.
 *
 * Where they come from: our sample papers (copied from lib/data/samples.ts on Reset), and files a tester adds
 * in the test lab with the fields typed by a person. Looked up in the database first; if the database cannot
 * be reached, our sample papers are still known from the code. A reading from here is always "Saved reading".
 */
export interface Known {
  reading: Reading;
  label: string;
  source: "sample" | "lab";
  from: "database" | "code";
}

/**
 * Our sample papers go into the database the first time they are needed, not only on Reset, so the database copy
 * is never empty (as with the bank list in lib/reference.ts). Remembered on globalThis, so it happens once per server.
 */
const g = globalThis as { knownSeeded?: Promise<void> };
async function ensureSamplesKnown() {
  g.knownSeeded ??= (async () => {
    const db = await sql();
    const [row] = (await db`select count(*)::int as n from known_papers where source = 'sample'`) as { n: number }[];
    if (!row.n) await seedSampleKnown();
  })().catch((err) => {
    g.knownSeeded = undefined; // try again next time
    throw err;
  });
  return g.knownSeeded;
}

export async function knownPaper(hash: string): Promise<Known | null> {
  try {
    await ensureSamplesKnown();
    const db = await sql();
    const [row] = (await db`select source, label, reading from known_papers where sha256 = ${hash}`) as { source: string; label: string; reading: Reading }[];
    if (row) return { reading: row.reading, label: row.label, source: row.source === "lab" ? "lab" : "sample", from: "database" };
  } catch (err) {
    console.error("Known papers: the database did not answer, so only our sample papers in the code are known", err);
  }
  const p = await savedReadingFor(hash);
  return p?.reading ? { reading: p.reading, label: p.label, source: "sample", from: "code" } : null;
}

/** Copy every sample paper with a saved reading into the database. Safe to run again: it updates the same rows. */
export async function seedSampleKnown() {
  const db = await sql();
  const rows: { hash: string; label: string; reading: Reading }[] = [];
  for (const p of samplePapers()) if (p.reading) rows.push({ hash: await sha256(await p.draw()), label: p.label, reading: p.reading });
  await db.transaction(
    rows.map(
      (r) => db`insert into known_papers (sha256, source, label, doc_type, reading) values (${r.hash}, 'sample', ${r.label}, ${r.reading.docType}, ${JSON.stringify(r.reading)})
                on conflict (sha256) do update set label = excluded.label, doc_type = excluded.doc_type, reading = excluded.reading where known_papers.source = 'sample'`,
    ),
  );
  return rows.length;
}

export interface KnownRow {
  sha256: string;
  source: "sample" | "lab";
  label: string;
  docType: Reading["docType"];
  reading: Reading;
  createdAt: string;
}

export async function listKnown(): Promise<{ lab: KnownRow[]; samples: number }> {
  await ensureSamplesKnown();
  const db = await sql();
  const rows = (await db`select sha256, source, label, doc_type, reading, created_at from known_papers order by created_at desc`) as {
    sha256: string; source: string; label: string; doc_type: Reading["docType"]; reading: Reading; created_at: string;
  }[];
  return {
    lab: rows.filter((r) => r.source === "lab").map((r) => ({ sha256: r.sha256, source: "lab", label: r.label, docType: r.doc_type, reading: r.reading, createdAt: r.created_at })),
    samples: rows.filter((r) => r.source === "sample").length,
  };
}

/** Add a tester's file with the fields a person typed. A sample paper cannot be replaced this way. */
export async function addKnown(hash: string, label: string, reading: Reading) {
  if (await savedReadingFor(hash)) throw new KnownRefused("This file is already one of our sample papers, so its fields are already known.");
  const db = await sql();
  await db`insert into known_papers (sha256, source, label, doc_type, reading) values (${hash}, 'lab', ${label}, ${reading.docType}, ${JSON.stringify(reading)})
           on conflict (sha256) do update set label = excluded.label, doc_type = excluded.doc_type, reading = excluded.reading, created_at = now()
           where known_papers.source = 'lab'`;
}

export async function removeKnown(hash: string) {
  const db = await sql();
  await db`delete from known_papers where sha256 = ${hash} and source = 'lab'`;
}

export class KnownRefused extends Error {}
