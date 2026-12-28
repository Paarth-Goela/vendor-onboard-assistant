import { GoogleGenAI } from "@google/genai";
import { setting } from "@/lib/settings";

/** The model that reads papers and writes messages, and the one we try once if it is busy. */
// 27 Dec 2026: gemini-4-hydrogen and gemini-3.8-flash gave no answer within 30 s, and gemini-2.5-flash is closed to new users.
// gemini-3.5-flash answered, so it is the main model. gemini-4-hydrogen stays as the backup.
export const MODEL = "gemini-3.5-flash";
export const BACKUP_MODEL = "gemini-4-hydrogen";

/** The Gemini client. Every request is sent with store: false, because Google keeps requests by default. */
export function gemini() {
  return new GoogleGenAI({ apiKey: setting("GEMINI_API_KEY") });
}

const text = (err: unknown) => (err instanceof Error ? `${err.name} ${err.message}` : String(err));

/** True when Gemini says we have used up a limit (HTTP 429, RESOURCE_EXHAUSTED). */
export function isLimitError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 429) return true;
  return /RESOURCE_EXHAUSTED|\b429\b|quota|rate limit/i.test(text(err));
}

/**
 * True when Gemini is out of reach for now: a used-up limit, "high demand" (503), or no answer in time.
 * We treat all of these the same way: try the backup model once, then stop.
 */
export function isBusyError(err: unknown): boolean {
  if (isLimitError(err)) return true;
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 503 || status === 504) return true;
  return /UNAVAILABLE|high demand|overloaded|timed? ?out|TimeoutError|AbortError|aborted|no answer within/i.test(text(err));
}
