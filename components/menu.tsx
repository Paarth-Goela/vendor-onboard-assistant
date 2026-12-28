"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** The menu on every team screen. Each item has its own link, so back and refresh land in the same place. */
const ITEMS = [
  { label: "Vendors", href: "/", group: null },
  { label: "Needs you", href: "/?group=you", group: "you" },
  { label: "Waiting", href: "/?group=vendor", group: "vendor" },
  { label: "Done", href: "/?group=done", group: "done" },
  { label: "Test lab", href: "/lab", group: null },
] as const;

export function Menu() {
  const path = usePathname();
  const group = useSearchParams().get("group");
  const current = (i: (typeof ITEMS)[number]) => {
    if (i.href === "/lab") return path.startsWith("/lab");
    if (path === "/") return i.group === (group === "hold" ? null : group);
    return i.href === "/" && path.startsWith("/vendor"); // a vendor page sits under Vendors
  };
  return (
    <nav className="menu" aria-label="Main">
      {ITEMS.map((i) => (
        <Link key={i.label} href={i.href} aria-current={current(i) ? "page" : undefined} className={i.href === "/lab" ? "lab" : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
