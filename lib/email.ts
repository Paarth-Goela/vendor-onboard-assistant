import { sql } from "@/lib/db";

/**
 * Email alerts through Resend. Code builds every email from one fixed template: no AI writes it.
 * It carries only a link back to the vendor's messages: never the message, an account number, a tax ID or a reason.
 * A failed send is saved in the history and changes nothing else.
 * Without our own domain, Resend's free plan only delivers to the Resend account owner's own address.
 */

export const ALERT_SUBJECT = "You have a new message about your vendor setup";
export const FORM_SUBJECT = "Please fill in our vendor form";

/** The first email, when our team starts a case: only the link to our form. */
export function formText(link: string): string {
  return [
    "Hello,",
    "",
    "We would like to set up your company as a vendor. Please fill in our short form and add your papers here:",
    link,
    "",
    "For your safety, this email only carries a link. If you have a question, ask it in the form.",
  ].join("\n");
}

/** The whole email. The link is the only thing that changes. */
export function alertText(link: string): string {
  return [
    "Hello,",
    "",
    "You have a new message about setting up your company as a vendor. Open it here:",
    link,
    "",
    "For your safety, this email only carries a link. Please reply in your messages, not to this email.",
  ].join("\n");
}

/** Where the link points: APP_URL if set, else Vercel's own address for this project, else this computer. */
export function appUrl(): string {
  const set = process.env.APP_URL?.trim();
  if (set) return set.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/** Resend's free plan allows 100 a day. We stop a little before that. */
const A_DAY = 90;

export type AlertOutcome = "sent" | "failed" | "no_email" | "not_set_up" | "daily_limit";

/** "v***@example.com": enough for our team to recognise, without writing the whole address into the history. */
export const hideEmail = (e: string) => e.replace(/^(.)[^@]*/, "$1***");

/**
 * Send one alert for a case, and save what happened in the history. Never throws: an alert can never stop a run.
 * fetcher is for tests only.
 */
export async function sendAlert(caseId: string, fetcher: typeof fetch = fetch, to: "inbox" | "form" = "inbox"): Promise<AlertOutcome> {
  try {
    const db = await sql();
    const rows = (await db`select code, email from cases where id = ${caseId}`) as { code: string; email: string | null }[];
    const c = rows[0];
    if (!c?.email) return "no_email";
    const log = async (body: string) => {
      await db`insert into history (case_id, who, body) values (${caseId}, 'System', ${body})`;
    };
    const key = process.env.RESEND_API_KEY?.trim();
    if (!key) {
      await log("Email alert not sent: email alerts are not set up yet (RESEND_API_KEY is empty)");
      return "not_set_up";
    }
    const today = ((await db`select count(*)::int as n from history where body like 'Email alert sent%' and created_at > now() - interval '1 day'`) as { n: number }[])[0].n;
    if (today >= A_DAY) {
      await log("Email alert not sent: the daily limit for alerts was reached. The message is still in the vendor's inbox");
      return "daily_limit";
    }
    const link = to === "form" ? `${appUrl()}/form?case=${encodeURIComponent(c.code)}` : `${appUrl()}/inbox/${encodeURIComponent(c.code)}`;
    const res = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM?.trim() || "Vendor onboarding <onboarding@resend.dev>",
        to: [c.email],
        subject: to === "form" ? FORM_SUBJECT : ALERT_SUBJECT,
        text: to === "form" ? formText(link) : alertText(link),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      await log(`Email alert sent to ${hideEmail(c.email)}, with only ${to === "form" ? "the link to our form" : "a link"}`);
      return "sent";
    }
    // Resend's own reason, with any email address in it partly hidden, because the history has no sign-in.
    const said = await res
      .json()
      .then((j: { message?: unknown }) => (typeof j?.message === "string" ? j.message : ""))
      .catch(() => "");
    const reason = said.replace(/[^\s@<>()",;]+@[^\s@<>()",;]+/g, (e) => hideEmail(e)).replace(/\s+/g, " ").slice(0, 200);
    const why =
      res.status === 403
        ? `Resend refused it (403)${reason ? `: "${reason}"` : ""}. Without a verified domain, EMAIL_FROM must be onboarding@resend.dev and the vendor's email must be the Resend account's own address`
        : `Resend said ${res.status}${reason ? `: "${reason}"` : ""}`;
    await log(`Email alert failed: ${why}. The message is still in the vendor's inbox`);
    return "failed";
  } catch (err) {
    try {
      const db = await sql();
      await db`insert into history (case_id, who, body) values (${caseId}, 'System', ${`Email alert failed: ${err instanceof Error ? err.name : "error"}. The message is still in the vendor's inbox`})`;
    } catch {
      /* the alert must never stop anything */
    }
    return "failed";
  }
}
