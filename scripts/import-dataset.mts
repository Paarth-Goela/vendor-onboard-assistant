/**
 * Puts the user's test dataset into the database as known papers (the user's choice on 28 Dec 2026, "this is an MVP").
 * Run: npx tsx scripts/import-dataset.mts ~/Downloads/vendor_onboarding_test_dataset
 *
 * For each PDF and photo it stores the fingerprint of its exact contents (SHA-256) and its fields. From then on, the
 * same file sent through our form, a reply or the OCR checker is not read at all: its stored fields go straight to the
 * fourteen checks, labelled "Saved reading". The checks still decide; nothing here passes or fails anything.
 *
 * Where the fields come from, and each was checked by a person against the paper's own text:
 * - plain code (the PDF's own text) for the 29 PDFs it is sure of;
 * - HAND below for the 11 it is not sure of, copied from what each paper shows. A value not printed is null, never a guess;
 * - PHOTO below: each phone photo is a picture of one of the PDFs, so it gets that PDF's fields.
 * The files themselves are not stored: only their fingerprints and fields. scripts/dataset-readings.json is the record.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { neon } from "@neondatabase/serverless";
import type { Reading } from "../lib/checks/types";
import { pdfText, readingFromText } from "../lib/papers/read-text";
import { sha256 } from "../lib/samples/papers";

const HAND: Record<string, Reading> = {
  "01_india/invalid/Nilgiri_state_code_mismatch_GST.pdf": {
    docType: "gst_certificate", about: "A GST registration certificate", readable: true,
    fields: { legalName: "Nilgiri Packaging Pvt Ltd", tradeName: null, gstin: "27WWWWW0000W1W0", state: "Tamil Nadu", businessType: null },
  },
  "01_india/invalid/Saffron_wrong_document_electricity_bill.pdf": { docType: "other", about: "An electricity bill", readable: true, fields: {} },
  "01_india/invalid/damaged_unreadable_placeholder.pdf": {
    docType: "pan_card", about: "A PAN card that cannot be read", readable: false, fields: { name: null, pan: null }, unclear: ["name", "pan"],
  },
  "02_usa/invalid/Harbor_Lane_Studio_LLC_W9.pdf": {
    docType: "w9", about: "A W-9 form", readable: true,
    fields: { name: "Harbor Lane Studio LLC", businessName: null, ein: "00-0000000", taxType: "Partnership", signed: false, date: null },
  },
  "02_usa/valid/Cedar_Point_Supply_LLC_W9.pdf": {
    docType: "w9", about: "A W-9 form", readable: true,
    fields: { name: "Cedar Point Supply LLC", businessName: null, ein: "00-0000000", taxType: "LLC - Partnership", signed: true, date: "27/12/2026" },
  },
  "02_usa/valid/Harbor_Lane_Studio_LLC_W9.pdf": {
    docType: "w9", about: "A W-9 form", readable: true,
    fields: { name: "Harbor Lane Studio LLC", businessName: null, ein: "00-0000000", taxType: "LLC - C corporation", signed: true, date: "27/12/2026" },
  },
  "02_usa/valid/Lakeshore_Design_LLC_W9.pdf": {
    docType: "w9", about: "A W-9 form", readable: true,
    fields: { name: "Lakeshore Design LLC", businessName: null, ein: "00-0000000", taxType: "LLC - C corporation", signed: true, date: "27/12/2026" },
  },
  "03_cross_border_branch/Bluepeak_Software_Inc_W9.pdf": {
    docType: "w9", about: "A W-9 form", readable: true,
    fields: { name: "Bluepeak Software Inc", businessName: null, ein: "00-0000000", taxType: "C corporation", signed: true, date: "27/12/2026" },
  },
  "03_cross_border_branch/Bluepeak_subsidiary_contrast.pdf": { docType: "other", about: "A note comparing a branch and a subsidiary", readable: true, fields: {} },
  "04_edge_cases/bank_code_unknown_manual_review.pdf": {
    docType: "bank_letter", about: "A bank letter confirming an account", readable: true,
    fields: { accountName: null, accountNumber: "000000000804", bank: "UNLISTED SAMPLE BANK", ifsc: "UNKN0000001", routing: null },
  },
  // A test record naming a PAN, the same as Kaveri's. Stored as a PAN card so check 13 can compare it.
  "04_edge_cases/same_tax_id_duplicate_vendor.pdf": {
    docType: "pan_card", about: "A record naming a PAN", readable: true, fields: { name: "Demo Copycat Pvt Ltd", pan: "VVVVV0000V" },
  },
};
const PHOTO: Record<string, string> = {
  "06_phone_photo_scans/india_gst_phone_photo.jpg": "01_india/valid/Coromandel_Tiles_Pvt_Ltd_GST_REG06.pdf",
  "06_phone_photo_scans/india_pan_phone_photo.jpg": "01_india/valid/Coromandel_Tiles_Pvt_Ltd_PAN.pdf",
  "06_phone_photo_scans/us_voided_check_phone_photo.jpg": "02_usa/valid/Harbor_Lane_Studio_LLC_VOIDED_CHECK.pdf",
  "06_phone_photo_scans/us_w9_phone_photo.jpg": "02_usa/valid/Harbor_Lane_Studio_LLC_W9.pdf",
};

const root = process.argv[2];
if (!root) throw new Error("Give the dataset folder, for example ~/Downloads/vendor_onboarding_test_dataset");
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^["']|["']$/g, "")]),
);
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(root).filter((f) => /\.(pdf|jpe?g|png)$/i.test(f)).sort();

const byFile = new Map<string, Reading>();
const rows: { file: string; sha256: string; from: string; reading: Reading }[] = [];
for (const f of files.filter((x) => x.endsWith(".pdf"))) {
  const rel = relative(root, f);
  const bytes = new Uint8Array(readFileSync(f));
  const fromText = HAND[rel] ? null : readingFromText((await pdfText(bytes)) ?? "");
  const reading = HAND[rel] ?? fromText;
  if (!reading) throw new Error(`No fields for ${rel}: plain code is not sure of it and it is not in HAND`);
  byFile.set(rel, reading);
  rows.push({ file: rel, sha256: await sha256(bytes), from: HAND[rel] ? "checked by hand" : "plain code, checked by hand", reading });
}
for (const f of files.filter((x) => !x.endsWith(".pdf"))) {
  const rel = relative(root, f);
  const same = PHOTO[rel];
  if (!same || !byFile.get(same)) throw new Error(`No fields for the photo ${rel}`);
  rows.push({ file: rel, sha256: await sha256(new Uint8Array(readFileSync(f))), from: `photo of ${same}`, reading: byFile.get(same)! });
}

const db = neon(env.DATABASE_URL);
await db`create table if not exists known_papers (sha256 text primary key, source text not null, label text not null, doc_type text not null, reading jsonb not null, created_at timestamptz not null default now())`;
await db.transaction(
  rows.map(
    (r) => db`insert into known_papers (sha256, source, label, doc_type, reading) values (${r.sha256}, 'lab', ${"Test dataset: " + r.file}, ${r.reading.docType}, ${JSON.stringify(r.reading)})
              on conflict (sha256) do update set label = excluded.label, doc_type = excluded.doc_type, reading = excluded.reading where known_papers.source = 'lab'`,
  ),
);
writeFileSync("scripts/dataset-readings.json", JSON.stringify(rows, null, 2) + "\n");
const [n] = await db`select count(*)::int as n from known_papers where label like 'Test dataset: %'`;
console.log(`${rows.length} files from the dataset. ${n.n} are now known papers in the database. Record: scripts/dataset-readings.json`);
