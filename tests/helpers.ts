import type { Answers, BankBaseline, CheckInput, CheckResult, DocType, Kind, OtherCase, Paper, Reading } from "@/lib/checks";
import { runChecks, taxIds } from "@/lib/checks";
import { readingFor, sample, type SampleVendor } from "@/lib/data/samples";

export { sample };

const BOX: Record<DocType, Kind | null> = {
  pan_card: "pan",
  gst_certificate: "gst",
  w9: "w9",
  cancelled_cheque: "bank",
  bank_letter: "bank",
  voided_check: "bank",
  other: null,
};

let made = 0;

type PaperOptions = {
  slot?: Kind | null; // the upload box. Defaults to the box for that paper on the first form, none on a reply
  round?: number;
  change?: Parameters<typeof readingFor>[2];
  edit?: (r: Reading) => void; // change what the AI read
  second?: (r: Reading) => void; // add a second reading, starting from the first
  refused?: boolean;
  fileName?: string;
};

/** A sample paper, as a perfect reading of it would come back. */
export function paper(v: SampleVendor, docType: DocType, o: PaperOptions = {}): Paper {
  const round = o.round ?? 1;
  const first = readingFor(v, docType, o.change);
  o.edit?.(first);
  let second: Reading | null = null;
  if (o.second) {
    second = structuredClone(first);
    o.second(second);
  }
  made += 1;
  return {
    id: `paper-${made}`,
    fileName: o.fileName ?? `${docType}.pdf`,
    slot: o.slot !== undefined ? o.slot : round === 1 ? BOX[docType] : null,
    round,
    order: made,
    problem: null,
    first,
    second,
    refused: o.refused,
  };
}

/** A paper that is not one we asked for, such as an electricity bill. */
export function otherPaper(about: string, o: { slot?: Kind | null; round?: number; readable?: boolean } = {}): Paper {
  made += 1;
  return {
    id: `paper-${made}`,
    fileName: "upload.jpg",
    slot: o.slot ?? null,
    round: o.round ?? 1,
    order: made,
    problem: null,
    first: { docType: "other", about, readable: o.readable ?? true, fields: {} },
    second: null,
  };
}

/** A file we could not open or read. */
export function unopenedFile(problem: Paper["problem"], o: { slot?: Kind | null; round?: number } = {}): Paper {
  made += 1;
  return {
    id: `paper-${made}`,
    fileName: "locked-file.pdf",
    slot: o.slot ?? null,
    round: o.round ?? 1,
    order: made,
    problem,
    first: null,
    second: null,
  };
}

/** The papers this vendor should send on its first form. */
export function standardPapers(v: SampleVendor): Paper[] {
  const papers: Paper[] = [];
  if (v.country === "USA") papers.push(paper(v, "w9"));
  if (v.country === "India" || v.office === "India") papers.push(paper(v, "pan_card"), paper(v, "gst_certificate"));
  papers.push(paper(v, /^\d{9}$/.test(v.bank.code) ? "voided_check" : "cancelled_cheque"));
  return papers;
}

export function answersFor(v: SampleVendor, change: Partial<Answers> = {}): Answers {
  return {
    country: v.country,
    office: v.office,
    companyType: v.companyType,
    account1: v.bank.account,
    account2: v.bank.account,
    group: false,
    parentName: null,
    nameReason: null,
    nameReasonRound: null,
    ...change,
  };
}

export function inputFor(
  v: SampleVendor,
  o: {
    papers?: Paper[];
    answers?: Partial<Answers>;
    isFirstForm?: boolean;
    baseline?: Partial<BankBaseline>;
    others?: OtherCase[];
    caseName?: string | null;
    typedName?: string | null;
    caseId?: string;
  } = {},
): CheckInput {
  return {
    caseId: o.caseId ?? v.key,
    caseName: o.caseName !== undefined ? o.caseName : v.name,
    typedName: o.typedName !== undefined ? o.typedName : v.name,
    answers: answersFor(v, o.answers),
    papers: o.papers ?? standardPapers(v),
    isFirstForm: o.isFirstForm ?? true,
    baseline: { accounts: [v.bank.account], bankCode: v.bank.code, confirmedWith: null, ...o.baseline },
    others: o.others ?? [],
  };
}

/** Another case, with its tax IDs taken from its papers the same way the app will. */
export function otherCase(v: SampleVendor, status: OtherCase["status"], id = v.key): OtherCase {
  return { id, name: v.name, status, ...taxIds(standardPapers(v)) };
}

/** The two vendors approved when the demo starts. */
export const history = () => [otherCase(sample("kaveri"), "approved"), otherCase(sample("lakeshore"), "approved")];

export const run = (input: CheckInput) => runChecks(input);
export const check = (input: CheckInput, n: number): CheckResult => runChecks(input)[n - 1];
export const allAsks = (results: CheckResult[]) => results.flatMap((r) => r.asks);
