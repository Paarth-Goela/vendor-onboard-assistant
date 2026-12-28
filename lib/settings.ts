/** Settings come from .env.local on this computer and from Vercel's Environment Variables online. */

export type SettingName = "GEMINI_API_KEY" | "DATABASE_URL" | "FORM_SECRET" | "GOOGLE_FORM_LINK" | "CRON_SECRET" | "RESEND_API_KEY" | "EMAIL_FROM" | "APP_URL";

/** Thrown when a setting is empty, so the screen can say exactly which line to fill in. */
export class MissingSetting extends Error {
  constructor(public readonly setting: SettingName) {
    super(`${setting} is not set. Fill in the ${setting} line of .env.local (or Vercel's Environment Variables), then restart the app.`);
    this.name = "MissingSetting";
  }
}

export function setting(name: SettingName): string {
  const value = process.env[name]?.trim();
  if (!value) throw new MissingSetting(name);
  return value;
}
