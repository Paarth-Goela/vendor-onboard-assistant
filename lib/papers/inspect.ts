import { PDFDocument } from "pdf-lib";
import type { FileProblem } from "@/lib/checks/types";

/** Limits from the PRD: PDF, JPG or PNG, up to 4 MB and 5 pages. */
export const MAX_BYTES = 4 * 1024 * 1024;
export const MAX_PAGES = 5;
/** Each case can send this many papers a day. Forms without a case code share one limit. */
export const DAILY_PAPERS = 20;

export interface Inspection {
  mime: string | null;
  problem: FileProblem | null;
  pages: number | null;
}

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  return null;
}

/** Plain code, before any AI sees the file. We go by the file's bytes, never its name. */
export async function inspect(bytes: Uint8Array | null, size: number): Promise<Inspection> {
  if (!bytes || size > MAX_BYTES) return { mime: bytes ? sniff(bytes) : null, problem: "too_big", pages: null };
  const mime = sniff(bytes);
  if (!mime) return { mime: null, problem: "wrong_file_type", pages: null };
  if (mime !== "application/pdf") return { mime, problem: null, pages: 1 };
  const text = new TextDecoder("latin1").decode(bytes);
  if (/\/Encrypt[\s<\d]/.test(text)) return { mime, problem: "locked", pages: null };
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false });
    const pages = doc.getPageCount();
    if (pages > MAX_PAGES) return { mime, problem: "too_many_pages", pages };
    return { mime, problem: null, pages };
  } catch (err) {
    const locked = err instanceof Error && /encrypt/i.test(err.message);
    return { mime, problem: locked ? "locked" : "damaged", pages: null };
  }
}
