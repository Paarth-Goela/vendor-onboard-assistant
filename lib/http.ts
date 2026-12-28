import { NextResponse } from "next/server";
import { NotAllowed } from "@/lib/decide";
import { MissingSetting } from "@/lib/settings";

/** Plain-words answers for every route. Never send a stack trace to a browser. */
export const ok = (body: unknown = { ok: true }) => NextResponse.json(body);
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function guard(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof NotAllowed) return fail(err.message, 409);
    if (err instanceof MissingSetting) return fail("The app is missing a setting. Check .env.local or the Vercel settings.", 500);
    console.error(err);
    const msg = err instanceof Error && /already decided|not a sample|no more steps|No such/.test(err.message) ? err.message : "Something went wrong on our side. Please try again.";
    return fail(msg, 500);
  }
}

/** Read a JSON body with a size cap, so nobody can post a huge answer. */
export async function body<T = Record<string, unknown>>(req: Request, max = 64_000): Promise<T> {
  const text = await req.text();
  if (text.length > max) throw new NotAllowed("That is too much text.");
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new NotAllowed("We could not read that request.");
  }
}

export const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Compare two secrets without leaking how much matched. */
export function sameSecret(a: string | null, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
