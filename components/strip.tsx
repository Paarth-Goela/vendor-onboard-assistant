import type { CheckResult } from "@/lib/checks/types";

const CLS: Record<string, string> = { pass: "g", ask: "a", person: "r", not_needed: "n", waiting: "" };

/** The fourteen checks as bars. Problems stand taller. upto: how many have finished, while a run is going. */
export function Strip({ results, upto = 14 }: { results: (CheckResult | null)[] | null; upto?: number }) {
  const list = results?.length ? results : Array.from({ length: 14 }, () => null);
  const count = (r: string) => list.filter((x) => x?.result === r).length;
  const label = upto < 14 ? "The checks are running" : results?.length ? `${count("pass")} checks passed, ${count("ask") + count("person")} with a problem` : "The checks have not run yet";
  return (
    <span className="strip" role="img" aria-label={label}>
      {list.map((x, i) => (
        <i key={i} className={`${i === 3 || i === 9 ? "gap " : ""}${i < upto ? (x ? CLS[x.result] : "") : i === upto ? "now" : ""}`} />
      ))}
    </span>
  );
}
