import type { Kind } from "@/lib/checks/types";
import { PHOTO_SAYS, PHOTO_TIPS, type PhotoProblem } from "@/lib/papers/sharpness";

/**
 * The form guide. Plain code, fixed wording, no AI.
 * It says the vendor's next step and adds a short note when a paper is caught or read.
 * It talks about filling in the form and about the papers, never about how a check went,
 * and it never repeats a number, a tax ID or a field it read.
 */

export interface GuideState {
  needName: boolean; // no case code, so the vendor types the legal name
  name: string;
  country: string;
  office: string;
  companyType: string;
  group: string;
  parentName: string;
  account1: string;
  account2: string;
  slots: { kind: Kind; label: string; state: SlotState }[];
  leftCount: number | null; // things left after the checks; null while unknown
}

export type SlotState = "empty" | "reading" | "doubt" | "problem" | "wrong" | "unreadable" | "read";

/** The one next step. The order follows the form, top to bottom. */
export function nextStep(s: GuideState): string {
  if (s.needName && !s.name.trim()) return "Type your company's legal name, exactly as it is on your papers.";
  if (!s.country) return "Choose which country your company is in.";
  if (!s.office) return "Choose which office we will pay. If it is a branch in another country, choose that country.";
  if (!s.companyType) return "Choose your type of company.";
  if (!s.group) return "Tell us if you are part of a group of companies.";
  if (s.group === "Yes" && !s.parentName.trim()) return "Type your parent company's name.";
  if (!s.account1.trim() || !s.account2.trim()) return "Type your bank account number twice. Copy it from your cheque or bank letter.";
  for (const p of s.slots) {
    const l = lower(p.label);
    if (p.state === "reading") return `We are reading your ${l}. One moment.`;
    if (p.state === "doubt") return `Retake the photo of your ${l}, or use it anyway.`;
    if (p.state === "empty") return `Add your ${l}.`;
    if (p.state === "problem") return `Add another copy of your ${l}.`;
    if (p.state === "wrong") return `Add your ${l}. The file you added looks like a different paper.`;
    if (p.state === "unreadable") return `Add a sharper copy of your ${l}.`;
  }
  if (s.leftCount === null) return "One moment while we look over your form.";
  if (s.leftCount > 0) return LEFT_STEP;
  return "Everything is here. Press \"Send my form\".";
}

/** The last step when something is left. Reaching it is when Gemini may write its note. */
export const LEFT_STEP = "Look at the list at the end of the form. You can send now, and we will ask you for the rest.";

export interface Note {
  text: string;
  tips?: string[];
  by?: "ai"; // written by Gemini and checked by code, shown as "Our assistant"
}

/** A note for the guide's conversation, when something happens to a paper. */
export function paperNote(
  label: string,
  what:
    | { type: "photo"; problems: PhotoProblem[] }
    | { type: "problem"; text: string }
    | { type: "wrong"; looksLike: string | null }
    | { type: "unreadable" }
    | { type: "read" },
): Note {
  const l = lower(label);
  switch (what.type) {
    case "photo":
      return {
        text: `Your ${l}: ${what.problems.map((p) => PHOTO_SAYS[p]).join(" ")} We may not be able to read it. To retake it:`,
        tips: PHOTO_TIPS,
      };
    case "problem":
      return { text: `Your ${l}: ${what.text}` };
    case "wrong":
      return {
        text: `The file in "${label}" looks like ${what.looksLike ?? "a different paper"}, not your ${l}. Please add the right one.`,
      };
    case "unreadable":
      return { text: `We could not read your ${l} clearly. Please add a sharper copy.` };
    case "read":
      return { text: `We read your ${l}. Check what we found under it on the form.` };
  }
}

// "PAN card" and "GST certificate" keep their capitals; "Cancelled cheque" does not need one mid-sentence.
function lower(label: string) {
  return /^(PAN|GST|W-9)/.test(label) || /^Signed W-9/.test(label) ? label.replace(/^Signed/, "signed") : label[0].toLowerCase() + label.slice(1);
}
