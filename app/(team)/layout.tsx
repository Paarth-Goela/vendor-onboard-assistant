import Link from "next/link";
import { Suspense } from "react";
import { StartCase } from "@/components/start-case";
import { Menu } from "@/components/menu";

/** The team's header, with the menu on every team screen. The test lab is its own menu item. */
export default function TeamLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="bar">
        <Link className="brand" href="/">
          Vendor onboarding
        </Link>
        <Suspense fallback={<nav className="menu" aria-label="Main" />}>
          <Menu />
        </Suspense>
        <div className="acts">
          <StartCase />
        </div>
      </header>
      <main>
        <Suspense fallback={<p className="small">Loading…</p>}>{children}</Suspense>
      </main>
    </>
  );
}
