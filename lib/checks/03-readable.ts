import type { Check, FileProblem, Kind, Paper, TextField, VendorAsk } from "./types";
import { allOf, ask, cap, list, pass, person, waiting } from "./result";
import { KIND_NAME, current, fileLabel, fullName, neededFor, read, typeDisagrees, unopened, wrongInSlot, ssnInstead } from "./papers";

/** The fields every later check needs from each kind of paper. */
const REQUIRED: Record<Kind, TextField[]> = {
  pan: ["name", "pan"],
  gst: ["legalName", "gstin", "state", "businessType"],
  w9: ["name", "ein", "taxType"],
  bank: ["accountName", "accountNumber", "bank"], // plus an IFSC code or a routing number
};

const LABEL: Partial<Record<TextField, string>> = {
  name: "name",
  pan: "PAN",
  legalName: "legal name",
  gstin: "GSTIN",
  state: "state",
  businessType: "type of business",
  ein: "EIN",
  taxType: "tax classification",
  accountName: "account name",
  accountNumber: "account number",
  bank: "bank name",
  ifsc: "IFSC code",
  routing: "routing number",
  date: "date",
};

/** Every field a check reads from this kind of paper, for naming the unclear ones. */
const wanted = (kind: Kind): TextField[] => (kind === "bank" ? [...REQUIRED.bank, "ifsc", "routing"] : kind === "w9" ? [...REQUIRED.w9, "date"] : REQUIRED[kind]);

/** What we tell our team, and what we ask the vendor. We never ask for a password. */
const PROBLEM: Record<Exclude<FileProblem, "not_read">, { said: string; asked: string }> = {
  locked: { said: "is locked with a password", asked: "is locked. Please send a copy that opens without a password." },
  damaged: { said: "is damaged and will not open", asked: "will not open. Please send a new copy." },
  too_big: { said: "is over 4 MB", asked: "is over 4 MB. Please send a smaller copy." },
  too_many_pages: { said: "has more than 5 pages", asked: "has more than 5 pages. Please send only the pages we need." },
  wrong_file_type: { said: "is not a PDF, JPG or PNG", asked: "is not a PDF, JPG or PNG. Please send it as one of those." },
};

/**
 * Check 3. Each file opens, every field we need is found, no two readings disagree,
 * and a W-9 is signed and dated. If not, we ask for a copy we can use.
 */
export const check03: Check = (input) => {
  const said: string[] = [];
  const asks: VendorAsk[] = [];
  const unread: string[] = [];

  // Files we could not open, that nothing newer has replaced.
  for (const p of unopened(input)) {
    const ours = p.slot ? `The ${KIND_NAME[p.slot]} file` : `The file ${fileLabel(p.fileName)} in the reply`;
    const theirs = p.slot ? `Your ${KIND_NAME[p.slot]} file` : "One of the files in your last reply";
    const problem = p.problem ?? "not_read";
    if (problem === "not_read") {
      unread.push(`${ours} has not been read yet`);
      continue;
    }
    said.push(`${ours} ${PROBLEM[problem].said}`);
    asks.push({ text: `${theirs} ${PROBLEM[problem].asked}`, mention: [p.slot ? KIND_NAME[p.slot] : "file"] });
  }

  // The papers that count: every field found, and the readings agree.
  const counted: Paper[] = [];
  for (const kind of neededFor(input)) {
    const p = current(input.papers, kind);
    if (!p) continue;
    counted.push(p);
    const name = fullName(p);
    // The fields the reading said were there but unclear, named so the vendor knows what to fix.
    const unclear = (p.first?.unclear ?? []).filter((f) => wanted(kind).includes(f)).map((f) => LABEL[f] ?? f);
    if (!p.first?.readable) {
      if (unclear.length) {
        said.push(`The ${name} cannot be read: the ${list(unclear)} ${unclear.length === 1 ? "is" : "are"} unclear`);
        asks.push({ text: `We could not read the ${list(unclear)} on your ${name}. Please send a clearer copy.`, mention: [name] });
      } else {
        said.push(`The ${name} cannot be read`);
        asks.push({ text: `Your ${name} is hard to read. Please send a clearer copy.`, mention: [name] });
      }
      continue;
    }
    if (typeDisagrees(p)) {
      said.push(`Two readings of the ${name} disagree on what kind of paper it is`);
      asks.push({ text: `Your ${name} is hard to read. Please send a clearer copy.`, mention: [name] });
      continue;
    }
    const notFound: string[] = [];
    const disagree: string[] = [];
    for (const f of REQUIRED[kind]) {
      if (kind === "w9" && f === "ein" && ssnInstead(p)) continue; // check 10 sends this to a person
      const v = read(p, f);
      if (!v.ok) (v.why === "disagree" ? disagree : notFound).push(LABEL[f] ?? f);
    }
    if (kind === "bank") {
      const ifsc = read(p, "ifsc");
      const routing = read(p, "routing");
      if (!ifsc.ok && !routing.ok) {
        const label = input.answers.office === "USA" ? "routing number" : "IFSC code";
        const differs = (!ifsc.ok && ifsc.why === "disagree") || (!routing.ok && routing.why === "disagree");
        (differs ? disagree : notFound).push(label);
      }
    }
    if (notFound.length) {
      said.push(`We could not find the ${list(notFound)} on the ${name}`);
      asks.push({ text: `We could not read the ${list(notFound)} on your ${name}. Please send a clearer copy.`, mention: [name] });
    }
    if (disagree.length) {
      said.push(`Two readings of the ${name} disagree on the ${list(disagree)}`);
      asks.push({ text: `Your ${name} is hard to read. Please send a clearer copy.`, mention: [name] });
    }
    if (kind === "w9") {
      const issues: string[] = [];
      const signed = p.first.fields.signed;
      if (signed === false) issues.push("not signed");
      else if (signed !== true) issues.push("not clearly signed");
      if (!read(p, "date").ok) issues.push("not dated");
      if (issues.length) {
        said.push(`The W-9 is ${list(issues)}`);
        asks.push({ text: `Your W-9 is ${list(issues)}. Please sign and date it.`, mention: ["W-9"] });
      }
    }
  }

  if (asks.length) return ask(3, [...said, ...unread].join(". "), asks);
  if (unread.length) {
    return person(3, `${unread.join(". ")}. Our reading limit was reached, so run the checks again later`, { acceptable: false });
  }

  const wrong = neededFor(input)
    .map((k) => wrongInSlot(input, k))
    .filter((p): p is Paper => p !== null && p.first?.readable === true);
  if (!counted.length && !wrong.length) return waiting(3, input.papers.length ? "Waiting for papers we can open" : "No papers yet");
  if (counted.length === neededFor(input).length) {
    return pass(3, neededFor(input).includes("w9") ? "Every field found. The W-9 is signed and dated" : "We found every field we need");
  }
  const n = counted.length + wrong.length;
  return pass(3, n === 1 ? "The file sent can be read" : `${cap(allOf(n))} files can be read`);
};
