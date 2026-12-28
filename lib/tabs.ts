/** The five tabs on the vendor page. Each has its own link: /vendor/[id]?tab=checks */
export const TABS = [
  { id: "overview", label: "Overview" },
  { id: "checks", label: "Checks" },
  { id: "papers", label: "Papers" },
  { id: "messages", label: "Messages" },
  { id: "history", label: "History" },
] as const;
export type Tab = (typeof TABS)[number]["id"];
