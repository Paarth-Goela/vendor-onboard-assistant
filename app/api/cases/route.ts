import { after } from "next/server";
import { body, guard, ok, str } from "@/lib/http";
import { NotAllowed } from "@/lib/decide";
import { addHistory, createCase } from "@/lib/store";
import { cleanEmail, cleanPhone, emailProblem, nameProblem } from "@/lib/form-fields";

/**
 * Start a case: our employee types the company, someone they already know there and that person's phone,
 * and the vendor's email. The same plain-code checks as the screen run here, so nothing skips them.
 * With an email, the vendor gets the link to our form by email: only the link.
 */
export async function POST(req: Request) {
  return guard(async () => {
    const b = await body(req);
    const name = str(b.name, 120);
    const contact = str(b.contact, 80);
    const rawEmail = str(b.email, 254);
    const rawPhone = str(b.phone, 30);
    if (!name) throw new NotAllowed("Type the company's name.");
    const bad = nameProblem(name);
    if (bad) throw new NotAllowed(bad);
    if (!contact) throw new NotAllowed("Type the name of someone you already know there. We only ever call them.");
    const phone = cleanPhone(rawPhone);
    if (phone && "problem" in phone) throw new NotAllowed(`Trusted contact's phone: ${phone.problem}`);
    if (emailProblem(rawEmail)) throw new NotAllowed(`Vendor's email: ${emailProblem(rawEmail)}`);
    const email = cleanEmail(rawEmail);

    const c = await createCase({ name, contact, source: "ours", email, phone: phone?.phone ?? null });
    await addHistory(c.id, "You", `Started the case with ${contact}${phone ? `, ${phone.phone},` : ""} as the trusted contact`);
    if (email) {
      after(async () => {
        const { sendAlert } = await import("@/lib/email");
        await sendAlert(c.id, fetch, "form");
      });
    }
    return ok({ id: c.id, code: c.code, emailed: Boolean(email) });
  });
}
