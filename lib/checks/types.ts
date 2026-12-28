import type { Reference } from "@/lib/data/reference";
/**
 * What the fourteen checks read, and what each one gives back.
 * The checks are plain code: no AI, no database, no network. The same papers always give the same result.
 */

export type Country = "India" | "USA";

export type DocType =
  | "pan_card"
  | "gst_certificate"
  | "cancelled_cheque"
  | "bank_letter"
  | "w9"
  | "voided_check"
  | "other";

/** The four kinds of paper we ask for. A cheque, a check and a bank letter are all "bank". */
export type Kind = "pan" | "gst" | "w9" | "bank";

/**
 * pass: green. ask: amber, the vendor fixes it. person: red, or something we could not check.
 * waiting: needs a paper or an answer first. not_needed: an Indian check for a US company.
 */
export type Result = "pass" | "ask" | "person" | "waiting" | "not_needed";

/** What the AI read on one paper. Missing or unclear is null, never a guess. */
export interface Fields {
  name?: string | null; // PAN card, and line 1 of a W-9
  pan?: string | null;
  legalName?: string | null; // GST certificate
  tradeName?: string | null; // GST certificate, if it shows one
  gstin?: string | null;
  state?: string | null;
  businessType?: string | null; // GST certificate: constitution of business
  businessName?: string | null; // line 2 of a W-9
  ein?: string | null;
  taxType?: string | null; // W-9: federal tax classification
  signed?: boolean | null;
  date?: string | null;
  accountName?: string | null; // cheque, check or bank letter
  accountNumber?: string | null;
  bank?: string | null;
  ifsc?: string | null;
  routing?: string | null;
}

/** Every field except "signed", which is yes or no rather than text. */
export type TextField = Exclude<keyof Fields, "signed">;

export interface Reading {
  docType: DocType;
  about: string; // a few words on what the paper is
  readable: boolean;
  fields: Fields;
  unclear?: TextField[]; // fields we need that were there but too blurry, dark or cut off to read. Each is null in fields
}

export type FileProblem =
  | "locked"
  | "damaged"
  | "too_big"
  | "too_many_pages"
  | "wrong_file_type"
  | "not_read"; // our reading limit was reached, so nobody has read it yet

export interface Paper {
  id: string;
  fileName: string;
  slot: Kind | null; // the upload box it came in. null when it came with a reply
  round: number; // 1 for the first form, 2 and up for replies
  order: number; // its place within the round
  problem: FileProblem | null;
  first: Reading | null; // null if the file could not be opened or read
  second: Reading | null; // only after a number failed and we read it again
  refused?: boolean; // a person refused the bank change this paper brought
}

/** The vendor's current answers: the form, then any changes from replies. */
export interface Answers {
  country: Country | null;
  office: Country | null; // the office we will pay
  companyType: string | null;
  account1: string | null;
  account2: string | null; // "Bank account number again"
  group: boolean | null;
  parentName: string | null;
  nameReason: string | null; // the vendor's reason for a different name, from a reply
  nameReasonRound: number | null; // the round it came in. Proof must come in that round or later
}

/** What check 12 compares against. */
export interface BankBaseline {
  accounts: string[]; // typed on the first form, or the first bank paper's number if none was typed
  bankCode: string | null; // the first bank code we saw
  confirmedWith: string | null; // set when a person confirmed a change with this trusted contact
}

/** Another case, for check 13. Tax IDs come from that case's papers. */
export interface OtherCase {
  id: string;
  name: string;
  status: "pending" | "approved" | "rejected";
  gstin: string | null;
  ein: string | null;
  pan: string | null; // the PAN card's, or the PAN inside the GSTIN
  accounts?: string[]; // its bank account numbers: typed on its first form, or on its first bank paper
}

export interface CheckInput {
  caseId: string;
  caseName: string | null; // as our employee typed it. null if the form came without a case code
  typedName?: string | null; // the legal name typed on the form, by our employee or the vendor. Check 4 compares it with the papers
  answers: Answers;
  papers: Paper[];
  isFirstForm: boolean;
  baseline: BankBaseline;
  others: OtherCase[];
  ref?: Reference; // banks and GST state codes, loaded from the database by the run. Missing: the code copy
}

/** One thing to ask the vendor. Safe to show them: no account number, tax ID or red-flag reason. */
export interface VendorAsk {
  text: string;
  mention: string[]; // a written message must contain at least one of these words
}

export interface CheckResult {
  n: number;
  title: string;
  result: Result;
  sentence: string; // one plain sentence for our team
  asks: VendorAsk[]; // only when result is "ask"
  reread: string[]; // papers to read a second time before this result counts
  acceptable: boolean; // a person may accept it with a reason. Only for "person"
  recommendReject: boolean;
}

export type Check = (input: CheckInput, earlier: CheckResult[]) => CheckResult;
