import { connection } from "next/server";
import { Suspense } from "react";
import { caseByCode } from "@/lib/store";
import { OurForm } from "@/components/our-form";
import { hideEmail } from "@/lib/email";

export const metadata = { title: "Set up as a vendor" };

export default function Page({ searchParams }: PageProps<"/form">) {
  return (
    <Suspense fallback={<p className="small">Loading the form…</p>}>
      <FormFor searchParams={searchParams} />
    </Suspense>
  );
}

async function FormFor({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const raw = (await searchParams).case;
  const code = typeof raw === "string" ? raw.trim().slice(0, 20) : "";
  const c = code ? await caseByCode(code).catch(() => null) : null;
  if (code && !c)
    return (
      <div className="sheet pad">
        <h2>We could not find that case code</h2>
        <p className="small" style={{ marginTop: 6 }}>
          Check the link we sent you. The code looks like V-ABC23.
        </p>
      </div>
    );
  if (c && c.round > 0)
    return (
      <div className="sheet pad">
        <h2>We already have your form</h2>
        <p className="small" style={{ margin: "6px 0 14px" }}>
          To change something or add a paper, reply in your messages.
        </p>
        <a className="btn main" href={`/inbox/${c.code}`}>
          Open my messages
        </a>
      </div>
    );
  return <OurForm code={c?.code ?? null} name={c?.name ?? null} knownEmail={c?.email ? hideEmail(c.email) : null} />;
}
