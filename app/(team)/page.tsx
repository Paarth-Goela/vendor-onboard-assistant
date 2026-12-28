import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Strip } from "@/components/strip";
import { when } from "@/components/post";
import { dashboard, type Group, type Row } from "@/lib/views";
import { DbError } from "@/components/db-error";
import { PageHead } from "@/components/page-head";
import { StartCase } from "@/components/start-case";

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="small">Loading the vendors…</p>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
const GROUPS: { group: Group; title: string; none: string }[] = [
  { group: "you", title: "Needs you", none: "Nothing right now." },
  { group: "vendor", title: "Waiting for the vendor", none: "No one is being chased." },
  { group: "hold", title: "On hold", none: "Nothing is on hold." },
  { group: "done", title: "Done", none: "No decisions yet." },
];
const SORTS = { updated: "Last change, newest first", oldest: "Last change, oldest first", name: "Name, A to Z" } as const;

/** The dot beside each status word. Green only when every check agrees; grey while nothing has been judged yet. */
const DOT: Record<string, string> = { "Ready to approve": "g", "Link sent": "b", "Checks running": "b" };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const SOURCE = { google: "the parked Google Form", ours: "our AI form", sample: "test lab" };

async function Dashboard({ searchParams }: { searchParams: Params }) {
  await connection();
  const sp = await searchParams;
  const q = one(sp.q);
  const country = one(sp.country);
  const sort = (one(sp.sort) in SORTS ? one(sp.sort) : "updated") as keyof typeof SORTS;
  const only = GROUPS.find((g) => g.group === one(sp.group))?.group ?? null;
  let data;
  try {
    data = await dashboard();
  } catch (err) {
    return <DbError err={err} />;
  }
  const { hideSamples } = data;
  const you = data.rows.filter((r) => r.state.group === "you").length;
  // Search, filter and sort happen here on the server, so every view has its own link.
  const needle = q.toLowerCase();
  const rows = data.rows
    .filter((r) => !needle || [r.name, r.code, r.contact ?? "", r.where].some((x) => x.toLowerCase().includes(needle)))
    .filter((r) => !country || r.where === country)
    .sort((a, b) => {
      const t = (r: Row) => new Date(r.updated).getTime();
      return sort === "name" ? a.name.localeCompare(b.name) : sort === "oldest" ? t(a) - t(b) : t(b) - t(a);
    });
  const filtered = Boolean(q || country || sort !== "updated");
  return (
    <>
      <AutoRefresh seconds={5} />
      <PageHead title={you ? `${plural(you, "vendor")} ${you === 1 ? "needs" : "need"} you` : "You're all caught up"} action={<StartCase />}>
        <p>From submission to a decision you can explain. The assistant chases missing papers, so you only step in when a person has to decide.</p>
        {hideSamples && <p className="small">Sample cases from the test lab are hidden. Turn this off in the test lab.</p>}
      </PageHead>
      <Numbers rows={data.rows} />
      <section className="sheet panel" aria-labelledby="apps-t">
      <div className="panelhead">
        <h2 id="apps-t">Applications</h2>
      <form className="finder" action="/" role="search">
        {only && <input type="hidden" name="group" value={only} />}
        <label className="field grow">
          <span className="sr">Search by name, case code or contact</span>
          <input name="q" defaultValue={q} maxLength={80} autoComplete="off" placeholder="Search name, code or contact" />
        </label>
        <label className="field">
          <span className="sr">Country</span>
          <select name="country" defaultValue={country}>
            <option value="">Any country</option>
            <option>India</option>
            <option>USA</option>
          </select>
        </label>
        <label className="field">
          <span className="sr">Sort by</span>
          <select name="sort" defaultValue={sort}>
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button className="btn sm" type="submit">
          Show
        </button>
        {filtered && (
          <Link className="link small" href={only ? `/?group=${only}` : "/"}>
            Clear
          </Link>
        )}
      </form>
      </div>
      {GROUPS.filter((g) => (only ? g.group === only : g.group !== "hold" || rows.some((r) => r.state.group === "hold"))).map((g) => (
        <Section key={g.group} rows={rows} group={g.group} title={g.title} none={filtered ? "No vendor matches." : g.none} />
      ))}
      {!data.rows.length && (
        <p className="small" style={{ marginTop: 18 }}>
          No vendors yet. Press &ldquo;Start a case&rdquo; above, or open the <Link className="link" href="/lab">test lab</Link> to run a sample vendor.
        </p>
      )}
      </section>
      <p className="small foot">Every number here is counted from saved cases. Made-up vendors, banks and papers only.</p>
    </>
  );
}

/** The numbers at the top. Each one is counted from the saved cases, never made up. */
function Numbers({ rows }: { rows: Row[] }) {
  const count = (f: (r: Row) => boolean) => rows.filter(f).length;
  const approved = count((r) => r.state.label === "Approved");
  const rejected = count((r) => r.state.label === "Rejected");
  const items: [string, number, string?][] = [
    ["Total vendors", rows.length],
    ["Needs you", count((r) => r.state.group === "you")],
    ["Waiting", count((r) => r.state.group === "vendor"), "For the vendor"],
    ["Completed", approved + rejected, `${approved} approved, ${rejected} rejected`],
  ];
  return (
    <dl className="numbers" aria-label="Numbers, counted from saved cases">
      {items.map(([k, v, note]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
          {note && <dd className="small">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Section({ rows, group, title, none }: { rows: Row[]; group: Group; title: string; none: string }) {
  const list = rows.filter((r) => r.state.group === group);
  return (
    <section className="sec grp">
      <h2>
        {title} <span>{list.length}</span>
      </h2>
      <div className="rows">
        {list.length > 0 && (
          <div className="rowh" aria-hidden="true">
            <span>Vendor</span>
            <span>Status</span>
            <span className="st">14 checks</span>
            <span>Next</span>
          </div>
        )}
        {list.length ? (
          list.map((r) => (
            <Link className="rowv" key={r.id} href={`/vendor/${r.id}`}>
              <span>
                <span className="nm">
                  {r.name} <span className="code">{r.code}</span>
                  {r.sample && <span className="label-sample">Sample</span>}
                </span>
                <span className="why">{r.state.why}</span>
                <span className="small">
                  {r.where}, {r.state.why.startsWith("Link sent") ? "no form yet" : SOURCE[r.source]}, {when(r.updated)}
                </span>
              </span>
              <span className={`dot ${DOT[r.state.word] ?? r.state.tag}`}>{r.state.word}</span>
              <span className="st">
                <Strip results={r.results} />
              </span>
              <span className={`fake ${r.state.button === "Review" ? "main" : ""}`}>{r.state.button}</span>
            </Link>
          ))
        ) : (
          <p className="none">{none}</p>
        )}
      </div>
    </section>
  );
}
