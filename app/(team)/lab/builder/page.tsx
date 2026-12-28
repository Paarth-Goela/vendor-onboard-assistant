import { connection } from "next/server";
import { Suspense } from "react";
import { sql } from "@/lib/db";
import { STORIES } from "@/lib/lab";
import { getTest, storySpec } from "@/lib/builder";
import { samplePapers } from "@/lib/samples/papers";
import { Builder } from "@/components/builder";
import { DbError } from "@/components/db-error";

export const metadata = { title: "Test form builder" };

export default function Page({ searchParams }: PageProps<"/lab/builder">) {
  return (
    <Suspense fallback={<p className="small">Loading the builder…</p>}>
      <Load searchParams={searchParams} />
    </Suspense>
  );
}

async function Load({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const q = await searchParams;
  const testId = typeof q.test === "string" ? q.test : null;
  let data;
  try {
    const db = await sql();
    const open = (await db`select id, code, name from cases where status = 'pending' and round > 0 and source = 'sample' order by updated_at desc limit 30`) as {
      id: string;
      code: string;
      name: string | null;
    }[];
    const editing = testId ? await getTest(testId) : null;
    data = {
      papers: samplePapers().map((p) => ({ id: p.id, label: p.label, faulty: p.faulty })),
      starts: STORIES.map((s) => ({ key: s.key, title: s.title, spec: storySpec(s) })),
      open: open.map((c) => ({ id: c.id, label: `${c.name ?? "Name not known"} (${c.code})` })),
      initial: editing,
      testId: editing ? testId : null,
    };
  } catch (err) {
    return <DbError err={err} />;
  }
  return <Builder {...data} />;
}
