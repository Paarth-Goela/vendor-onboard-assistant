import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { BACKUP_MODEL, MODEL } from "@/lib/ai/client";
import { ask, GeminiUnavailable, wakeGemini } from "@/lib/ai/ask";
import { askSetupGemini } from "@/lib/ai/setup-check";

function fakeClient(create: ReturnType<typeof vi.fn>) {
  return { interactions: { create } } as unknown as GoogleGenAI;
}

beforeEach(() => wakeGemini());

describe("Gemini setup check", () => {
  it("asks the main model through the Interactions API, without storing the request", async () => {
    const create = vi.fn().mockResolvedValue({ output_text: "ready" });
    await expect(askSetupGemini(fakeClient(create))).resolves.toEqual({ model: MODEL, answer: "ready", usedBackup: false });
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toMatchObject({ model: MODEL, input: "Reply with exactly one word: ready", store: false });
  });

  it("does not pass an empty answer", async () => {
    const create = vi.fn().mockResolvedValue({ output_text: "  " });
    await expect(askSetupGemini(fakeClient(create))).rejects.toThrow("empty response");
  });

  it("tries the backup once when the limit is hit", async () => {
    const create = vi.fn().mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce({ output_text: "ready" });
    await expect(askSetupGemini(fakeClient(create))).resolves.toEqual({ model: BACKUP_MODEL, answer: "ready", usedBackup: true });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("treats high demand and silence like a limit, and says so instead of pretending to pass", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce({ status: 503, message: "This model is currently experiencing high demand" })
      .mockRejectedValueOnce(new Error("no answer within 40 seconds"));
    await expect(askSetupGemini(fakeClient(create))).rejects.toBeInstanceOf(GeminiUnavailable);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not try again straight away after both models were busy", async () => {
    const busy = vi.fn().mockRejectedValue({ status: 503 });
    await expect(askSetupGemini(fakeClient(busy))).rejects.toBeInstanceOf(GeminiUnavailable);
    const later = vi.fn().mockResolvedValue({ output_text: "ready" });
    await expect(askSetupGemini(fakeClient(later))).rejects.toBeInstanceOf(GeminiUnavailable);
    expect(later).not.toHaveBeenCalled();
  });

  it("stops on a real error rather than hiding it behind the backup", async () => {
    const create = vi.fn().mockRejectedValue({ status: 400, message: "bad request" });
    await expect(askSetupGemini(fakeClient(create))).rejects.toMatchObject({ status: 400 });
    expect(create).toHaveBeenCalledOnce();
  });

  it("turns off the SDK's own retries, so one busy call is one request and does not use up the daily limit", async () => {
    const create = vi.fn().mockResolvedValue({ output_text: "ready" });
    await askSetupGemini(fakeClient(create));
    const options = create.mock.calls[0][1];
    expect(options).toMatchObject({ retries: { strategy: "none" } });
  });

  it("really cancels a call that takes too long, instead of leaving it running in the background", async () => {
    let seen: AbortSignal | undefined;
    const create = vi.fn((_body: unknown, options: { signal?: AbortSignal }) => {
      seen = options?.signal;
      return new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
    });
    await expect(ask({ input: "hi", timeoutMs: 50 }, fakeClient(create))).rejects.toBeInstanceOf(GeminiUnavailable);
    expect(create).toHaveBeenCalledTimes(2); // the main model, then the backup once
    expect(seen?.aborted).toBe(true);
  });
});

