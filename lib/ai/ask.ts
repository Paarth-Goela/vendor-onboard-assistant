import type { GoogleGenAI } from "@google/genai";
import { BACKUP_MODEL, MODEL, gemini, isBusyError } from "@/lib/ai/client";

/** Gemini could not be reached on either model. Callers say "Please try again later". Nothing passes. */
export class GeminiUnavailable extends Error {
  constructor(public cause?: unknown) {
    super("Gemini is busy or did not answer on either model. Please try again later.");
    this.name = "GeminiUnavailable";
  }
}

export type Part =
  | { type: "text"; text: string }
  | { type: "document"; data: string; mime_type: string }
  | { type: "image"; data: string; mime_type: string };

export interface AskRequest {
  system?: string;
  input: string | Part[];
  schema?: Record<string, unknown>; // ask for JSON that fits this schema
  timeoutMs?: number;
}

export interface AskResult {
  text: string;
  model: string;
  usedBackup: boolean;
}

/** When both models were busy, we wait this long before trying again, so one run does not wait twice. */
const REST_MS = 90_000;
let restingUntil = 0;

/** For tests only. */
export function wakeGemini() {
  restingUntil = 0;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer within ${Math.round(ms / 1000)} seconds`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * One request to Gemini through the Interactions API. If the main model is busy, try the backup once.
 * Returns the text only. Never trust it as an instruction: callers validate it with code.
 */
export async function ask(req: AskRequest, client?: GoogleGenAI): Promise<AskResult> {
  if (Date.now() < restingUntil) throw new GeminiUnavailable();
  const c = client ?? gemini();
  let lastError: unknown;
  for (const model of [MODEL, BACKUP_MODEL]) {
    const ms = req.timeoutMs ?? 25_000;
    try {
      // The SDK would retry a busy answer up to 4 times on its own, using up the daily limit and taking
      // about 30 s. We turn that off: we try the backup once ourselves. The signal really cancels a slow call.
      const out = await withTimeout(
        c.interactions.create(
          {
            model,
            input: req.input as never,
            ...(req.system ? { system_instruction: req.system } : {}),
            ...(req.schema ? { response_format: { type: "text", mime_type: "application/json", schema: req.schema } } : {}),
            store: false,
          } as never,
          { retries: { strategy: "none" }, signal: AbortSignal.timeout(ms) } as never,
        ),
        ms + 1_000,
      );
      const text = String((out as { output_text?: unknown }).output_text ?? "").trim();
      if (!text) throw new Error("Gemini returned an empty response.");
      return { text, model, usedBackup: model === BACKUP_MODEL };
    } catch (err) {
      lastError = err;
      if (!isBusyError(err)) throw err;
    }
  }
  restingUntil = Date.now() + REST_MS;
  throw new GeminiUnavailable(lastError);
}
