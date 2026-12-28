"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "./icons";

/** The menu on every team screen. Each item has its own link, so back and refresh land in the same place. */
const ITEMS: { label: string; href: string; group: string | null; icon: IconName }[] = [
  { label: "Vendors", href: "/", group: null, icon: "list" },
  { label: "Needs you", href: "/?group=you", group: "you", icon: "flag" },
  { label: "Waiting", href: "/?group=vendor", group: "vendor", icon: "clock" },
  { label: "Done", href: "/?group=done", group: "done", icon: "done" },
  { label: "Test lab", href: "/lab", group: null, icon: "flask" },
  { label: "About", href: "/about", group: null, icon: "info" },
];

export function Menu() {
  const path = usePathname();
  const group = useSearchParams().get("group");
  const current = (i: (typeof ITEMS)[number]) => {
    if (i.href === "/lab" || i.href === "/about") return path.startsWith(i.href);
    if (path === "/") return i.group === (group === "hold" ? null : group);
    return i.href === "/" && path.startsWith("/vendor"); // a vendor page sits under Vendors
  };
  return (
    <nav className="menu" aria-label="Main">
      {ITEMS.map((i) => (
        <Link key={i.label} href={i.href} aria-current={current(i) ? "page" : undefined}>
          <Icon name={i.icon} />
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
