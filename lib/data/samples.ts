import type { Country, DocType, Fields, Reading } from "@/lib/checks/types";

/**
 * MADE UP. Every vendor, person, bank, number and paper here is invented.
 * The sample papers are drawn from this same list (build step 2), so the papers and what we expect
 * the AI to read on them can never disagree.
 */
export interface SampleVendor {
  key: string;
  name: string; // the legal name on its tax papers
  contact: string | null; // the trusted contact our employee already knows
  country: Country;
  office: Country; // the office we pay, on the first form
  companyType: string; // what the vendor picks on the first form
  pan?: string;
  gstin?: string;
  state?: string;
  gstType?: string; // constitution of business on the GST certificate
  ein?: string;
  w9Type?: string; // tax classification ticked on the W-9
  bank: { name: string; code: string; account: string };
  chequeName?: string; // a brand name printed on the first cheque (cases 1 and 3)
  laterAccount?: string; // the different account on the later bank letter (case 3)
  history?: boolean; // already approved when the demo starts, shown as "Sample history"
  usedFor: string;
}

export const SAMPLES: SampleVendor[] = [
  {
    key: "coromandel",
    name: "Coromandel Tiles Pvt Ltd",
    contact: "Asha Pillai",
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AAECC6142P",
    gstin: "37AAECC6142P1Z9",
    state: "Andhra Pradesh",
    gstType: "Private Limited Company",
    bank: { name: "Deccan Union Bank", code: "ZZDU0004106", account: "50200048113370" },
    usedFor: "The Indian normal vendor",
  },
  {
    key: "harbor-lane",
    name: "Harbor Lane Studio LLC",
    contact: "Owen Barrett",
    country: "USA",
    office: "USA",
    companyType: "LLC",
    ein: "84-6201953",
    w9Type: "Limited liability company",
    bank: { name: "First Prairie Bank", code: "990000013", account: "700418826204" },
    usedFor: "The US normal vendor",
  },
  {
    key: "saffron",
    name: "Saffron Home Foods Pvt Ltd",
    contact: "Imran Sheikh",
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AADCS9154R",
    gstin: "27AADCS9154R1ZH",
    state: "Maharashtra",
    gstType: "Private Limited Company",
    bank: { name: "Deccan Union Bank", code: "ZZDU0000317", account: "50200031773158" },
    chequeName: "Saffron Home",
    usedFor: "Case 1. The everyday mess",
  },
  {
    key: "meridian",
    name: "Meridian Paper Works Pvt Ltd",
    contact: "Farah Qureshi",
    country: "India",
    office: "India",
    companyType: "Sole proprietor", // the mistake: its GST certificate says private limited
    pan: "AAFCM5530J",
    gstin: "36AAFCM5530J1ZE",
    state: "Telangana",
    gstType: "Private Limited Company",
    bank: { name: "Deccan Union Bank", code: "ZZDU0004106", account: "50200062905194" },
    usedFor: "Case 2. Fine until you compare",
  },
  {
    key: "nilgiri",
    name: "Nilgiri Packaging Pvt Ltd",
    contact: "Meera Krishnan",
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AAHCN7306Q",
    gstin: "33AAHCN7306Q1Z1",
    state: "Tamil Nadu",
    gstType: "Private Limited Company",
    bank: { name: "Deccan Union Bank", code: "ZZDU0002290", account: "50200017734471" },
    chequeName: "Nilgiri Packs",
    laterAccount: "50200090219082",
    usedFor: "Case 3. The changed bank account",
  },
  {
    key: "bluepeak",
    name: "Bluepeak Software Inc",
    contact: "Jordan Ellis",
    country: "USA",
    office: "USA", // the first form says the US office. The reply says the Mumbai branch.
    companyType: "Corporation",
    ein: "94-2750816",
    w9Type: "C corporation",
    pan: "AAGCB2678L",
    gstin: "27AAGCB2678L1Z8",
    state: "Maharashtra",
    gstType: "Foreign Company",
    bank: { name: "Konkan Trade Bank", code: "ZZKT0000112", account: "61180025378045" },
    usedFor: "Case 4. The US company with an Indian office",
  },
  {
    key: "kaveri",
    name: "Kaveri Textiles Pvt Ltd",
    contact: "Ravi Menon",
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AAKCK4821M",
    gstin: "29AAKCK4821M1Z0",
    state: "Karnataka",
    gstType: "Private Limited Company",
    bank: { name: "Deccan Union Bank", code: "ZZDU0001842", account: "50200055612206" },
    history: true,
    usedFor: "Already approved at the start. Case 5 copies it",
  },
  {
    key: "copycat",
    name: "Kaveri Textiles Pvt Ltd",
    contact: null, // the form came with no case code
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AAKCK4821M",
    gstin: "29AAKCK4821M1Z0",
    state: "Karnataka",
    gstType: "Private Limited Company",
    bank: { name: "Konkan Trade Bank", code: "ZZKT0000458", account: "61180074027715" },
    usedFor: "Case 5. The copycat",
  },
  {
    key: "lakeshore",
    name: "Lakeshore Design LLC",
    contact: "Dana Whitfield",
    country: "USA",
    office: "USA",
    companyType: "LLC",
    ein: "84-3019275",
    w9Type: "Limited liability company",
    bank: { name: "First Prairie Bank", code: "990000013", account: "700433196630" },
    history: true,
    usedFor: "Already approved at the start, so the history is not empty",
  },
  {
    key: "malwa",
    name: "Malwa Print House Pvt Ltd",
    contact: "Rohan Verma",
    country: "India",
    office: "India",
    companyType: "Private limited",
    pan: "AAJCM2947H",
    gstin: "23AAJCM2947H1ZF",
    state: "Madhya Pradesh",
    gstType: "Private Limited Company",
    bank: { name: "Konkan Trade Bank", code: "ZZKT0000731", account: "61180046514826" },
    usedFor: "Papers for the interviewer to try, India",
  },
  {
    key: "cedar-point",
    name: "Cedar Point Supply LLC",
    contact: "Nora Whitman",
    country: "USA",
    office: "USA",
    companyType: "LLC",
    ein: "47-5518302",
    w9Type: "Limited liability company",
    bank: { name: "First Prairie Bank", code: "990000013", account: "700429059513" },
    usedFor: "Papers for the interviewer to try, USA",
  },
];

export function sample(key: string): SampleVendor {
  const v = SAMPLES.find((s) => s.key === key);
  if (!v) throw new Error(`No sample vendor called ${key}`);
  return v;
}

const ABOUT: Record<DocType, string> = {
  pan_card: "A PAN card",
  gst_certificate: "A GST registration certificate",
  w9: "A W-9 tax form",
  cancelled_cheque: "A cancelled cheque",
  bank_letter: "A letter from a bank about an account",
  voided_check: "A voided check",
  other: "A paper we did not ask for",
};

/**
 * What a perfect reading of a sample paper says. The paper drawn in step 2 prints exactly these values,
 * so a live reading can be scored against this, field by field.
 */
export function readingFor(
  v: SampleVendor,
  docType: DocType,
  change: { accountName?: string; account?: string; signed?: boolean } = {},
): Reading {
  const isIfsc = !/^\d{9}$/.test(v.bank.code);
  const byType: Record<DocType, Fields> = {
    pan_card: { name: v.name, pan: v.pan ?? null },
    gst_certificate: {
      legalName: v.name,
      tradeName: null,
      gstin: v.gstin ?? null,
      state: v.state ?? null,
      businessType: v.gstType ?? null,
    },
    w9: {
      name: v.name,
      businessName: null,
      ein: v.ein ?? null,
      taxType: v.w9Type ?? null,
      signed: change.signed ?? true,
      date: change.signed === false ? null : "12/20/2026",
    },
    cancelled_cheque: {},
    bank_letter: {},
    voided_check: {},
    other: {},
  };
  const bank: Fields = {
    accountName: change.accountName ?? v.name,
    accountNumber: change.account ?? v.bank.account,
    bank: v.bank.name,
    ifsc: isIfsc ? v.bank.code : null,
    routing: isIfsc ? null : v.bank.code,
  };
  const isBank = docType === "cancelled_cheque" || docType === "bank_letter" || docType === "voided_check";
  return { docType, about: ABOUT[docType], readable: true, fields: isBank ? bank : byType[docType] };
}
