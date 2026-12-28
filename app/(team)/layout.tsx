import Link from "next/link";
import { Suspense } from "react";
import { Menu } from "@/components/menu";

/** The team's shell: a light rail with the menu on every team screen, and the page beside it. */
export default function TeamLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="shell">
      <aside className="side">
        <Link className="brand" href="/">
          <svg className="mark" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <rect width="20" height="20" rx="4" fill="currentColor" />
            <rect x="4" y="4" width="5" height="5" rx="1" fill="#fff" />
            <rect x="11" y="4" width="5" height="5" rx="1" fill="#fff" fillOpacity="0.45" />
            <rect x="4" y="11" width="5" height="5" rx="1" fill="#fff" fillOpacity="0.45" />
            <rect x="11" y="11" width="5" height="5" rx="1" fill="#fff" />
          </svg>
          VendorFlow <span className="ps">PS-2</span>
        </Link>
        <Suspense fallback={<nav className="menu" aria-label="Main" />}>
          <Menu />
        </Suspense>
        <p className="sidefoot">
          <b>Demonstration only</b>
          No sign-in · Synthetic data only
        </p>
      </aside>
      <main>
        <Suspense fallback={<p className="small">Loading…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}
