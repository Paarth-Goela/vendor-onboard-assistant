import type { GoogleGenAI } from "@google/genai";
import { ask } from "@/lib/ai/ask";

/** One real, stateless Gemini request for the setup page. An empty answer is never a pass. */
export async function askSetupGemini(client?: GoogleGenAI) {
  const { model, text, usedBackup } = await ask({ input: "Reply with exactly one word: ready", timeoutMs: 40_000 }, client);
  return { model, answer: text.slice(0, 80), usedBackup };
}
