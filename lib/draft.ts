import type { Answers, CheckInput, Kind, Paper } from "@/lib/checks/types";
import { runChecks } from "@/lib/checks";
import { loadReference } from "@/lib/reference";
import { KIND_OF } from "@/lib/checks/papers";
import { newId, sql } from "@/lib/db";
import { NotAllowed } from "@/lib/decide";
import { readPaper } from "@/lib/ai/read-paper";
import { DAILY_PAPERS, inspect } from "@/lib/papers/inspect";
import { sha256 } from "@/lib/samples/papers";
import { EMPTY_ANSWERS, readingMode, toView, type PaperRow, type ReadingRow } from "@/lib/store";

/**
 * Our own form reads each paper as it is added. The paper waits as a draft (no case yet) until the form is sent,
 * then intake attaches it and its reading is reused, so it is never read twice.
 */

const DRAFTS_A_DAY = 200; // across everyone, so an open form cannot run up the Gemini bill

export async function addDraft(
  draft: string,
  slot: Kind,
  file: { name: string; bytes: Uint8Array | null; size: number },
  sharpness: Record<string, unknown> | null = null,
) {
  const db = await sql();
  const mine = ((await db`select count(*)::int as n from papers where draft_code = ${draft} and created_at > now() - interval '1 day'`) as { n: number }[])[0].n;
  if (mine >= DAILY_PAPERS) throw new NotAllowed(`You can add at most ${DAILY_PAPERS} papers a day.`);
  const all = ((await db`select count(*)::int as n from papers where case_id is null and created_at > now() - interval '1 day'`) as { n: number }[])[0].n;
  if (all >= DRAFTS_A_DAY) throw new NotAllowed("We are busy today. Please send the form, and we will read the papers after.");

  const look = await inspect(file.bytes, file.size);
  const hash = file.bytes ? await sha256(file.bytes) : null;
  const keep = file.bytes && !look.problem ? Buffer.from(file.bytes).toString("base64") : null;
  const id = newId();
  await db`insert into papers (id, case_id, draft_code, part, round, ord, slot, file_name, mime, size, sha256, problem, data, sharpness)
           values (${id}, null, ${draft}, null, 1, 0, ${slot}, ${file.name.slice(0, 120)}, ${look.mime}, ${file.size}, ${hash}, ${look.problem}, decode(${keep}, 'base64'),
                   ${sharpness ? JSON.stringify(sharpness) : null})`;
  if (keep && file.bytes) {
    const out = await readPaper({ bytes: file.bytes, mime: look.mime ?? "application/pdf", sha256: hash! }, await readingMode());
    if (out.reading) {
      await db`insert into readings (id, paper_id, which, doc_type, reading, model, saved)
               values (${newId()}, ${id}, 1, ${out.reading.docType}, ${JSON.stringify(out.reading)}, ${out.model}, ${out.saved})`;
    } else await db`update papers set problem = 'not_read' where id = ${id}`;
  }
  return id;
}

async function draftPapers(draft: string, ids: string[]): Promise<Paper[]> {
  if (!ids.length) return [];
  const db = await sql();
  const rows = (await db`select * from papers where id = any(${ids}) and draft_code = ${draft} and case_id is null`) as PaperRow[];
  const readings = rows.length ? ((await db`select * from readings where paper_id = any(${rows.map((r) => r.id)})`) as ReadingRow[]) : [];
  // The order they were added counts, so the newest paper of each kind wins.
  return rows
    .map((r) => toView(r, readings))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map((p, i) => ({ ...p, order: i + 1 }));
}

/** What the vendor sees about one paper they added. Never an account number. */
export function paperSummary(p: Paper) {
  const r = p.first;
  if (!r) return { id: p.id, problem: p.problem, kind: null, about: null, readable: false, fields: [] as [string, string][], saved: false };
  const f = r.fields;
  const pick: [string, string | null | undefined][] =
    r.docType === "pan_card"
      ? [["Name", f.name], ["PAN", f.pan]]
      : r.docType === "gst_certificate"
        ? [["Legal name", f.legalName], ["GSTIN", f.gstin], ["State", f.state]]
        : r.docType === "w9"
          ? [["Name", f.name], ["EIN", f.ein], ["Signed and dated", f.signed ? "Yes" : f.signed === false ? "No" : null]]
          : r.docType === "other"
            ? []
            : [["Bank", f.bank], [f.routing ? "Routing number" : "IFSC", f.routing ?? f.ifsc]];
  return {
    id: p.id,
    problem: null,
    kind: KIND_OF[r.docType],
    about: r.about,
    readable: r.readable,
    fields: pick.filter((x): x is [string, string] => Boolean(x[1])),
    saved: (p as Paper & { saved?: boolean }).saved ?? false,
  };
}

export async function draftSummary(draft: string, id: string) {
  const [p] = await draftPapers(draft, [id]);
  if (!p) throw new NotAllowed("We could not find that paper.");
  return paperSummary(p);
}

/**
 * The same fourteen checks, on what the form holds now. Only the amber asks are shown, the things the vendor
 * can fix. A red result is never shown to the vendor.
 */
export async function preview(draft: string, answers: Partial<Answers>, ids: string[], name: string | null) {
  return (await previewAsks(draft, answers, ids, name)).left;
}

/**
 * What is left on an unsent form: only the amber asks, which the vendor can fix. A red result never appears here.
 * The secrets are every number we hold, so the guide's AI note can be checked for them.
 */
/**
 * Something still missing, not something that does not match: check 1 (papers and country), and the fixed questions
 * other checks ask when an answer was left empty. Everything else is a mismatch, shown in red on our form.
 */
export function isMissing(a: { n: number; text: string }) {
  return a.n === 1 || /It was not (attached|filled in|chosen)|not chosen on the form|^Which office will we pay/.test(a.text);
}

export async function previewAsks(draft: string, answers: Partial<Answers>, ids: string[], name: string | null) {
  const papers = await draftPapers(draft, ids.slice(0, 20));
  const input: CheckInput = {
    caseId: "draft",
    caseName: name,
    typedName: name,
    answers: { ...EMPTY_ANSWERS, ...answers },
    papers,
    isFirstForm: true,
    baseline: { accounts: [], bankCode: null, confirmedWith: null },
    others: [],
    ref: await loadReference(),
  };
  const results = runChecks(input);
  const asks = results.filter((r) => r.result === "ask").flatMap((r) => r.asks.map((a) => ({ n: r.n, ...a })));
  const held = [...Object.values(answers), ...papers.flatMap((p) => [p.first, p.second].flatMap((r) => (r ? Object.values(r.fields) : [])))];
  const secrets = held.filter((v): v is string => typeof v === "string" && /\d/.test(v));
  return { asks, secrets, left: asks.map((a) => ({ n: a.n, text: a.text, missing: isMissing(a) })) };
}
