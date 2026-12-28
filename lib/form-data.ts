import type { Answers, Kind } from "@/lib/checks/types";
import { FORM_TYPES } from "@/lib/checks/formats";
import type { IncomingFile } from "@/lib/intake";
import { MAX_BYTES } from "@/lib/papers/inspect";

const KINDS: Kind[] = ["pan", "gst", "w9", "bank"];
const MAX_FILES = 8;

/** Files from a browser form. A file over the limit is recorded by size only, never stored. */
export async function readFiles(form: FormData): Promise<IncomingFile[]> {
  const out: IncomingFile[] = [];
  for (const [key, v] of form.entries()) {
    if (typeof v === "string" || !v.size || out.length >= MAX_FILES) continue;
    const slot = KINDS.find((k) => key === `file_${k}`) ?? null;
    const bytes = v.size > MAX_BYTES ? null : new Uint8Array(await v.arrayBuffer());
    out.push({ name: v.name || "file", bytes, size: v.size, slot });
  }
  return out;
}

/** Only the answers a form may set, each checked against its allowed values. */
export function readAnswers(form: FormData): Partial<Answers> {
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const country = (v: string) => (v === "India" || v === "USA" ? v : null);
  const a: Partial<Answers> = {};
  if (country(get("country"))) a.country = country(get("country"));
  if (country(get("office"))) a.office = country(get("office"));
  const type = get("companyType");
  if ([...FORM_TYPES.India, ...FORM_TYPES.USA].includes(type)) a.companyType = type;
  // An account number is kept as typed (without spaces and dashes), never dropped: check 5 judges its shape
  // and asks if it is wrong. Dropping one would let check 5 pass on the other number alone.
  const acc1 = get("account1").replace(/[\s-]/g, "").slice(0, 34);
  const acc2 = get("account2").replace(/[\s-]/g, "").slice(0, 34);
  if (acc1) a.account1 = acc1;
  if (acc2) a.account2 = acc2;
  if (get("group") === "yes") a.group = true;
  if (get("group") === "no") a.group = false;
  if (get("parentName")) a.parentName = get("parentName").slice(0, 120);
  if (get("nameReason")) a.nameReason = get("nameReason").slice(0, 500);
  return a;
}
