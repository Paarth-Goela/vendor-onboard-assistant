import { neon } from "@neondatabase/serverless";
import { setting } from "@/lib/settings";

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
  `create index if not exists papers_case on papers(case_id)`,
  `create index if not exists steps_run on run_steps(run_id, ord)`,
  `create index if not exists messages_case on messages(case_id, id)`,
  `create index if not exists history_case on history(case_id, id)`,
];

let ready: Promise<void> | null = null;

/** Make sure every table exists. Cheap after the first call in a process. */
export function ensureSchema(): Promise<void> {
  ready ??= (async () => {
    const sql = db();
    for (const statement of SCHEMA) await sql.query(statement);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

/** db() after the tables exist. Use this everywhere except the setup page. */
export async function sql() {
  await ensureSchema();
  return db();
}

export const newId = () => crypto.randomUUID();
