import type { CheckInput, Kind, Paper } from "./types";
import { gstType, nameScore, NEAR_NAME, sameName, w9Type } from "./formats";
import { clearer, current, isProof, neededFor, read, waitFor } from "./papers";

/** The names that checks 4 and 14 compare. */
export interface NameFacts {
  legal: string | null; // the vendor's legal name
  legalFrom: "tax" | "case" | null; // from the tax papers, or, until they arrive, the name our employee typed
  taxNames: { kind: Kind; value: string }[];
  allowed: string[]; // names the bank account may be in
  taxWait: string | null; // why we do not have every tax paper's name yet
  bank: Paper | null;
  bankName: string | null;
  bankWait: string | null;
  bankMatches: boolean | null; // null while there is nothing to compare with
  bankScore: number | null; // how alike the bank name is to the closest allowed name, 0 to 100
  bankNear: boolean; // different, but alike enough that a person compares them
  group: boolean; // the vendor said it is part of a group
  explained: boolean; // the vendor gave a reason for a different name
  proof: boolean; // and sent a paper to prove it
}

export function nameFacts(input: CheckInput): NameFacts {
  const need = neededFor(input);
  // The home country's tax paper gives the legal name.
  const order: Kind[] = input.answers.country === "USA" ? ["w9", "gst", "pan"] : ["gst", "pan", "w9"];
  const taxNames: NameFacts["taxNames"] = [];
  const extra: string[] = [];
  const missing: Kind[] = [];
  let unclear: Paper | null = null;

  for (const kind of order.filter((k) => need.includes(k))) {
    const p = current(input.papers, kind);
    if (!p) {
      missing.push(kind);
      continue;
    }
    const v = read(p, kind === "gst" ? "legalName" : "name");
    if (!v.ok) {
      unclear ??= p;
      continue;
    }
    taxNames.push({ kind, value: v.value });
    // A sole proprietor, or a US company with one owner, may bank in the owner's name or the business name.
    if (kind === "gst") {
      const type = read(p, "businessType");
      const trade = read(p, "tradeName");
      if (type.ok && trade.ok && gstType(type.value)?.allows.includes("Sole proprietor")) extra.push(trade.value);
    }
    if (kind === "w9") {
      const type = read(p, "taxType");
      const business = read(p, "businessName");
      if (type.ok && business.ok && w9Type(type.value)?.allows.includes("Sole proprietor")) extra.push(business.value);
    }
  }

  const caseName = input.caseName?.trim() || null;
  const legalFrom = taxNames.length ? "tax" : caseName ? "case" : null;
  const legal = legalFrom === "tax" ? taxNames[0].value : caseName;
  const allowed = legal ? [legal, ...extra] : [];

  const bank = current(input.papers, "bank");
  let bankName: string | null = null;
  let bankWait: string | null = null;
  if (!bank) bankWait = "Waiting for the bank paper";
  else {
    const v = read(bank, "accountName");
    if (v.ok) bankName = v.value;
    else bankWait = clearer(bank);
  }

  const name = bankName;
  const bankMatches = name && allowed.length ? allowed.some((n) => sameName(n, name)) : null;
  const bankScore = name && allowed.length ? Math.max(...allowed.map((n) => nameScore(n, name))) : null;
  const explained = !!input.answers.nameReason?.trim();
  return {
    legal,
    legalFrom,
    taxNames,
    allowed,
    taxWait: missing.length ? waitFor(missing) : unclear ? clearer(unclear) : null,
    bank,
    bankName,
    bankWait,
    bankMatches,
    bankScore,
    // Only against the tax papers' name: the name typed on our side is not proof of anything.
    bankNear: bankMatches === false && legalFrom === "tax" && bankScore !== null && bankScore >= NEAR_NAME,
    group: input.answers.group === true,
    explained,
    proof: explained && input.papers.some((p) => isProof(input, p)),
  };
}
