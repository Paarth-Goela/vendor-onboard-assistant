import { describe, it } from "vitest";
import { writeFileSync } from "node:fs";
import { readPaper } from "@/lib/ai/read-paper";
import { wakeGemini } from "@/lib/ai/ask";
import { samplePapers, sha256 } from "@/lib/samples/papers";
import type { Fields, Reading } from "@/lib/checks/types";

/**
 * Build step 2: read every sample paper live with Gemini and compare each field with samples.ts.
 * It calls Gemini, so it only runs when asked:  READ_LIVE=1 npx vitest run tests/reading-score.test.ts
 * A saved reading never counts as a pass. A field Gemini left out counts as wrong.
 */
const live = process.env.READ_LIVE === "1";

const norm = (v: unknown) =>
  v === null || v === undefined ? null : typeof v === "boolean" ? v : String(v).toLowerCase().replace(/[\s.,]+/g, " ").trim();

describe.skipIf(!live)("reading score (live Gemini)", () => {
  it(
    "reads every sample paper and reports the real score, field by field",
    async () => {
      const papers = samplePapers().filter((p) => p.reading);
      const byField = new Map<string, { right: number; total: number }>();
      const tally = (k: string, ok: boolean) => {
        const t = byField.get(k) ?? { right: 0, total: 0 };
        t.total += 1;
        if (ok) t.right += 1;
        byField.set(k, t);
      };
      const lines: string[] = [];
      let read = 0;
      for (const p of papers) {
        wakeGemini(); // each paper gets a fair try, even if the one before it timed out
        const bytes = await p.draw();
        const t = Date.now();
        const out = await readPaper({ bytes, mime: "application/pdf", sha256: await sha256(bytes) }, "live", undefined, { scoring: true });
        const secs = ((Date.now() - t) / 1000).toFixed(1);
        const want = p.reading as Reading;
        if (!out.reading || out.saved) {
          lines.push(`FAILED  ${p.id} (${secs} s): ${out.note}`);
          tally("docType", false);
          for (const k of Object.keys(want.fields)) tally(k, false);
          continue;
        }
        read += 1;
        const got = out.reading;
        const wrong: string[] = [];
        tally("docType", got.docType === want.docType);
        if (got.docType !== want.docType) wrong.push(`type ${got.docType} (want ${want.docType})`);
        tally("readable", got.readable === want.readable);
        if (got.readable !== want.readable) wrong.push(`readable ${got.readable}`);
        for (const [k, v] of Object.entries(want.fields) as [keyof Fields, unknown][]) {
          const ok = norm(got.fields[k]) === norm(v);
          tally(k, ok);
          if (!ok) wrong.push(`${k}: "${got.fields[k] ?? "null"}" (want "${v ?? "null"}")`);
        }
        lines.push(`${wrong.length ? "WRONG " : "OK    "}  ${p.id} (${secs} s, ${out.model})${wrong.length ? ": " + wrong.join("; ") : ""}`);
      }
      const table = [...byField.entries()].map(([k, t]) => `${k.padEnd(14)} ${t.right}/${t.total}`);
      const total = [...byField.values()].reduce((a, t) => ({ right: a.right + t.right, total: a.total + t.total }), { right: 0, total: 0 });
      const report = [
        `Reading score, ${new Date().toISOString()}`,
        `Papers read live: ${read} of ${papers.length}`,
        `All fields: ${total.right}/${total.total} (${((100 * total.right) / total.total).toFixed(1)}%)`,
        "",
        "By field:",
        ...table,
        "",
        "By paper:",
        ...lines,
      ].join("\n");
      writeFileSync(process.env.REPORT ?? "reading-score.txt", report);
      console.log(report);
    },
    60 * 60 * 1000,
  );
});
