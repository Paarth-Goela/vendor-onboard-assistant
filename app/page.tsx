import Link from "next/link";

/** A placeholder until build step 3 adds the dashboard. */
export default function Home() {
  return (
    <main className="mx-auto max-w-[1120px] px-5 py-8">
      <h1 className="text-[27px] font-semibold leading-tight tracking-tight">Vendor onboarding</h1>
      <p className="mt-2 max-w-[62ch] text-ink2">
        The dashboard comes in build step 3. For now, the setup check shows whether Neon and Gemini are connected.
      </p>
      <Link href="/setup" className="mt-4 inline-block font-medium text-carbon underline underline-offset-4">
        Open the setup check
      </Link>
    </main>
  );
}
