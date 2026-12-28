import { connection } from "next/server";
import { Suspense } from "react";
import { labData } from "@/lib/lab-view";
import { LabView } from "@/components/lab-view";
import { DbError } from "@/components/db-error";

export const metadata = { title: "Test lab" };

export default function Page() {
  return (
    <Suspense fallback={<p className="small">Loading the test lab…</p>}>
      <Lab />
    </Suspense>
  );
}

async function Lab() {
  await connection();
  let d;
  try {
    d = await labData();
  } catch (err) {
    return <DbError err={err} />;
  }
  return <LabView d={JSON.parse(JSON.stringify(d))} />;
}
