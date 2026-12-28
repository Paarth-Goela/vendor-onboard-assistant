import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { caseDetail } from "@/lib/views";
import { CaseView } from "@/components/case/case-view";
import { TABS, type Tab } from "@/lib/tabs";
import { DbError } from "@/components/db-error";
import { REFUSED_CHANGE, REJECTED } from "@/lib/ai/write-message";

export default function Page({ params, searchParams }: PageProps<"/vendor/[id]">) {
  return (
    <Suspense fallback={<p className="small">Loading this vendor…</p>}>
      <Vendor params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Vendor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { id } = await params;
  const asked = (await searchParams).tab;
  const tab: Tab = TABS.find((t) => t.id === asked)?.id ?? "overview";
  let d;
  try {
    d = await caseDetail(id);
  } catch (err) {
    return <DbError err={err} />;
  }
  if (!d) notFound();
  return (
    <>
      <Link className="link" href="/">
        All vendors
      </Link>
      <CaseView key={`${d.run?.id ?? "none"}-${d.running}`} d={JSON.parse(JSON.stringify(d))} texts={{ rejected: REJECTED, refused: REFUSED_CHANGE }} tab={tab} />
    </>
  );
}
