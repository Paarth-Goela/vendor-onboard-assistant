import { neon, neonConfig } from "@neondatabase/serverless";
import { setting } from "@/lib/settings";

/**
 * Retry a database request only when the connection failed before anything was sent
 * (host unreachable, refused, name lookup). A request that may have reached the database is never sent twice.
 */
const BEFORE_SEND = /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|EAI_AGAIN|UND_ERR_CONNECT_TIMEOUT/;
neonConfig.fetchFunction = async (url: string, init: RequestInit) => {
  for (let tries = 1; ; tries++) {
    try {
      // A stalled request fails after 20 s, so a run stops cleanly and can be run again.
      const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000);
      return await fetch(url, { ...init, cache: "no-store", signal });
    } catch (err) {
      const code = String((err as { cause?: { code?: string } })?.cause?.code ?? "");
      if (tries >= 3 || !BEFORE_SEND.test(code)) throw err;
      await new Promise((r) => setTimeout(r, 400 * tries));
    }
  }
};

/**
 * The Neon database, over HTTP. Use it as a tagged template: await db()`select ...`.
 * Changes that belong together go in one db().transaction([...]) so they all happen or none do.
 */
export function db() {
  return neon(setting("DATABASE_URL"));
}

/** Everything we save. Created on first use, so a fresh Neon project needs no setup. */
const SCHEMA = [
  `create table if not exists cases (
    id text primary key,
    code text unique not null,
    name text,
    contact text,
    status text not null default 'pending',
    waiting_on text,
    source text not null,
    sample_key text,
    is_history boolean not null default false,
    answers jsonb not null default '{}',
    extras jsonb not null default '[]',
    baseline jsonb not null default '{"accounts":[],"bankCode":null,"confirmedWith":null}',
    round int not null default 0,
    results jsonb,
    next text,
    accepted jsonb not null default '{}',
    tax_ids jsonb not null default '{}',
    reminders int not null default 0,
    handed_over boolean not null default false,
    reg_confirmed_at timestamptz,
    bank_confirmed_at timestamptz,
    reason text,
    decided_at timestamptz,
    last_ask_at timestamptz,
    lab jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists submissions (
    id text primary key,
    case_id text references cases(id) on delete cascade,
    kind text not null,
    outside_id text unique,
    source text not null,
    answers jsonb not null default '{}',
    message text,
    expected_files int,
    status text not null default 'receiving',
    round int,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists papers (
    id text primary key,
    case_id text references cases(id) on delete cascade,
    submission_id text references submissions(id) on delete cascade,
    draft_code text,
    part int,
    round int,
    ord int not null default 0,
    slot text,
    file_name text not null,
    mime text,
    size int not null,
    sha256 text,
    problem text,
    refused boolean not null default false,
    data bytea,
    wiped_at timestamptz,
    created_at timestamptz not null default now(),
    unique (submission_id, part)
  )`,
  `create table if not exists readings (
    id text primary key,
    paper_id text not null references papers(id) on delete cascade,
    which int not null,
    doc_type text not null,
    reading jsonb not null,
    model text,
    saved boolean not null default false,
    created_at timestamptz not null default now(),
    unique (paper_id, which)
  )`,
  `create table if not exists runs (
    id text primary key,
    case_id text not null references cases(id) on delete cascade,
    round int not null,
    status text not null,
    next text,
    error text,
    started_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    finished_at timestamptz
  )`,
  `create table if not exists run_steps (
    id bigserial primary key,
    run_id text not null references runs(id) on delete cascade,
    ord int not null,
    kind text not null,
    n int,
    title text not null,
    result text,
    sentence text,
    saved boolean not null default false,
    started_at timestamptz not null,
    finished_at timestamptz
  )`,
  `create table if not exists messages (
    id bigserial primary key,
    case_id text not null references cases(id) on delete cascade,
    who text not null,
    body text not null,
    files jsonb not null default '[]',
    kind text,
    asks jsonb,
    written_by text,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists history (
    id bigserial primary key,
    case_id text not null references cases(id) on delete cascade,
    who text not null,
    body text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists lab_tests (
    id text primary key,
    name text not null,
    spec jsonb not null,
    expected jsonb,
    last_case_id text,
    last_run_at timestamptz,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists app_settings (key text primary key, value jsonb not null)`,
  // A Google Form arrives in parts (start, one call per file, finish). They wait here until finish.
  `create table if not exists google_parts (
    response_id text not null,
    idx int not null,
    question text,
    name text,
    too_big boolean not null default false,
    data bytea,
    answers jsonb,
    created_at timestamptz not null default now(),
    primary key (response_id, idx)
  )`,
  `create index if not exists papers_case on papers(case_id)`,
  `create index if not exists steps_run on run_steps(run_id, ord)`,
  `create index if not exists messages_case on messages(case_id, id)`,
  `create index if not exists history_case on history(case_id, id)`,
  // A run is carried out by one caller only: the first to claim it.
  `alter table runs add column if not exists claimed_at timestamptz`,
  // What each outside confirmation was for. If the tax IDs or the bank account change, it stops counting.
  `alter table cases add column if not exists reg_confirmed_for text`,
  `alter table cases add column if not exists bank_confirmed_for text`,
  // The vendor's last reply could not be read yet (Gemini was busy). Approve stays locked until it is.
  `alter table cases add column if not exists reply_unread boolean not null default false`,
  // At most one moving run per case. Older duplicates are stopped first so the index can be made.
  `update runs r set status = 'stopped', finished_at = now() where r.status = 'running' and exists
     (select 1 from runs o where o.case_id = r.case_id and o.status = 'running' and (o.started_at, o.id) > (r.started_at, r.id))`,
  // What the browser's sharpness check said about a photo, before it was read. Never decides a check.
  `alter table papers add column if not exists sharpness jsonb`,
  // Files are kept until a person deletes one, with a reason. The row and its readings always stay.
  `alter table papers add column if not exists deleted_at timestamptz`,
  `alter table papers add column if not exists deleted_by text`,
  `alter table papers add column if not exists deleted_reason text`,
  // The vendor's email, for alerts that carry only a link.
  `alter table cases add column if not exists email text`,
  `alter table cases add column if not exists contact_phone text`, // the trusted contact's number, typed by our team
  // The chat pane: questions asked before the form is sent wait with the form's draft, then join the case.
  `alter table messages alter column case_id drop not null`,
  `alter table messages add column if not exists draft_code text`,
  `alter table messages add column if not exists for_person boolean not null default false`,
  `create index if not exists messages_draft on messages(draft_code) where draft_code is not null`,
  // Managing vendors: hold, and notes for the team only.
  `alter table cases add column if not exists on_hold boolean not null default false`,
  `alter table cases add column if not exists hold_reason text`,
  `create table if not exists notes (
    id bigserial primary key,
    case_id text not null references cases(id) on delete cascade,
    body text not null,
    created_at timestamptz not null default now()
  )`,
  `create unique index if not exists runs_one_live on runs(case_id) where status = 'running'`,
  // Built-in data in the database (28 Dec 2026, the user's choice). Filled from lib/data on first use; each run loads it.
  `create table if not exists ref_banks (name text primary key, country text not null)`,
  `create table if not exists ref_bank_codes (code text primary key, kind text not null, bank text not null, branch text)`,
  `create table if not exists ref_gst_states (code text primary key, state text not null)`,
  // Known papers: a file's exact fingerprint and its correct fields. Our sample papers, and ones added in the test lab.
  // A file is known only by its exact contents, never by its name (rule 7, case 5).
  `create table if not exists known_papers (
    sha256 text primary key,
    source text not null,
    label text not null,
    doc_type text not null,
    reading jsonb not null,
    created_at timestamptz not null default now()
  )`,
];

// Kept on globalThis, so the dev server remembers it across code reloads instead of setting up again each time.
const g = globalThis as { vendorSchemaReady?: Promise<void> | null };
let ready: Promise<void> | null = g.vendorSchemaReady ?? null;

/**
 * Make sure every table exists. All statements go in one request, as one transaction: one round trip
 * instead of one per statement (34 took 4.4 s on a good connection, much longer on a shaky one).
 * Free after the first call in a process.
 */
export function ensureSchema(): Promise<void> {
  ready ??= g.vendorSchemaReady = (async () => {
    const sql = db();
    await sql.transaction(SCHEMA.map((statement) => sql.query(statement)));
  })().catch((err) => {
    ready = g.vendorSchemaReady = null;
    throw err;
  });
  return ready;
}

/** Tests only: forget that the tables were set up, so the next call sets them up again. */
export function forgetSchemaForTests() {
  ready = g.vendorSchemaReady = null;
}

/** db() after the tables exist. Use this everywhere except the setup page. */
export async function sql() {
  await ensureSchema();
  return db();
}

export const newId = () => crypto.randomUUID();
