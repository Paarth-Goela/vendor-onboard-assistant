/** Send a request and give back the server's plain-words error, if any. */
export async function post(url: string, data: unknown, method: "POST" | "DELETE" = "POST"): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: data instanceof FormData ? undefined : { "content-type": "application/json" },
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: typeof body.error === "string" ? body.error : "Something went wrong. Please try again." };
    return { ok: true, body };
  } catch {
    return { ok: false, error: "We could not reach the app. Check your connection and try again." };
  }
}

export const when = (iso: string) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
