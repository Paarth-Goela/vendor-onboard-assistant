/**
 * The fixed help text the chat pane answers from. Nothing else.
 * The AI only picks which entry fits a question, and the vendor sees that entry word for word,
 * so an answer can never say how a check went, explain a red flag, or show a number.
 * Each entry is about the form and the papers only.
 */
export interface HelpEntry {
  id: string;
  topic: string; // what the entry is about, for the AI to match questions to
  words: string[]; // plain words that point to it, used when Gemini is busy
  answer: string;
}

export const HELP: HelpEntry[] = [
  {
    id: "cancelled-cheque",
    topic: "What a cancelled cheque is and how to make one",
    words: ["cancelled cheque", "canceled cheque", "cancel a cheque", "cheque"],
    answer:
      "A cancelled cheque is a blank cheque from your company's bank account with the word CANCELLED written across it, so it cannot be used to pay. It shows your account name, account number and IFSC code. Take a clear photo of it, or send a bank letter that shows the same details instead.",
  },
  {
    id: "voided-check",
    topic: "What a voided check is (USA)",
    words: ["voided check", "void check", "void a check", "check"],
    answer:
      "A voided check is a blank check from your company's bank account with VOID written across it, so it cannot be used to pay. It shows your account name, account number and routing number. You can send a bank letter that shows the same details instead.",
  },
  {
    id: "bank-letter",
    topic: "What a bank letter is, as bank proof instead of a cheque",
    words: ["bank letter", "bank proof", "no cheque", "no check", "bank statement"],
    answer:
      "A bank letter is a letter from your bank, on its letterhead, that confirms the account is yours. It should show the account name, which must be your company's legal name, the account number, and the IFSC code (India) or routing number (USA). It can replace a cancelled cheque or voided check.",
  },
  {
    id: "pan-card",
    topic: "What a PAN card is and which one to send",
    words: ["pan card", "pan", "permanent account number"],
    answer:
      "The PAN card is your company's Permanent Account Number card from the Income Tax Department. Send the company's own PAN card, not a director's personal one. The name on it should be your company's legal name.",
  },
  {
    id: "gst-certificate",
    topic: "What a GST certificate is",
    words: ["gst certificate", "gst", "gstin", "gst registration"],
    answer:
      "The GST certificate is your registration certificate from the GST portal (form REG-06). It shows your legal name, GSTIN, state and type of business. Send the certificate for the office we will pay.",
  },
  {
    id: "w9",
    topic: "What a W-9 is and how to fill it in",
    words: ["w-9", "w9", "ein", "taxpayer identification"],
    answer:
      "The W-9 is the IRS form that gives us your company's name, tax classification and Employer Identification Number (EIN). Fill in your legal name, tick your tax classification, add your EIN, then sign and date it. An unsigned W-9 cannot be used.",
  },
  {
    id: "which-papers",
    topic: "Which papers to send, by country",
    words: ["which papers", "what papers", "which documents", "what documents", "what do i need", "documents needed"],
    answer:
      "For a company in India: the PAN card, the GST certificate, and a cancelled cheque or bank letter. For a company in the USA: a signed W-9, and a voided check or bank letter. If a US company wants to be paid through its office in India, send the W-9 and the Indian papers too. Choose your country at the top of the form to see the list.",
  },
  {
    id: "office",
    topic: "What 'Which office will we pay?' means: branch or subsidiary in another country",
    words: ["which office", "office", "branch", "subsidiary", "india office", "other country"],
    answer:
      "Choose the country of the bank account we will pay. If your company is in the USA but we will pay your branch in India, choose India: we then ask for the branch's Indian papers as well. A subsidiary, such as a separate Indian company, signs up as its own vendor with its own form.",
  },
  {
    id: "company-type",
    topic: "Which company type to choose",
    words: ["company type", "type of company", "private limited", "llp", "sole proprietor", "partnership", "llc", "corporation"],
    answer:
      "Choose the type that is written on your GST certificate (India) or ticked on your W-9 (USA). If they are different, the form and the papers will not match and we will ask which is right.",
  },
  {
    id: "account-twice",
    topic: "Why the bank account number is asked twice",
    words: ["twice", "again", "account number", "bank account"],
    answer:
      "We ask for your bank account number twice so that a typing mistake is caught. Both must be the same number that is on your cheque or bank letter.",
  },
  {
    id: "photo",
    topic: "How to take a good photo of a paper, blurry or dark photos",
    words: ["photo", "picture", "blurry", "scan", "camera", "dark", "clear"],
    answer:
      "Lay the paper flat on a table, use good light with no shadow or glare, and fit the whole page in the frame. A PDF from your bank or the tax portal is even better than a photo.",
  },
  {
    id: "files",
    topic: "Which file types and sizes are allowed",
    words: ["file type", "pdf", "jpg", "png", "size", "too big", "password", "locked"],
    answer:
      "Send PDF, JPG or PNG files, up to 4 MB and 5 pages each. Please send files that open without a password: we never ask for one.",
  },
  {
    id: "group",
    topic: "What 'part of a group of companies' means",
    words: ["group", "parent company", "holding", "sister company"],
    answer:
      "Say yes if your company belongs to a larger group, and give the parent company's name. Each company in a group signs up as its own vendor, and the bank account should be in your own company's name.",
  },
  {
    id: "name-different",
    topic: "The name on the bank account or papers is different, a brand name or a renamed company",
    words: ["different name", "brand name", "trade name", "renamed", "name change", "name on the cheque"],
    answer:
      "The legal name must be the same on your tax papers and your bank proof. If your cheque shows a brand name, send a bank letter in the legal name instead. If your company was renamed, tell us in your reply and add the proof of the change.",
  },
  {
    id: "after-sending",
    topic: "What happens after sending the form, how long it takes",
    words: ["after", "next", "how long", "when", "what happens", "status"],
    answer:
      "After you send the form, we check your papers. If anything is missing, our assistant asks for it in your messages, and we send you a short email with a link. A person on our team makes the final decision.",
  },
  {
    id: "missing",
    topic: "Can the form be sent with something missing",
    words: ["missing", "later", "don't have", "do not have", "without"],
    answer:
      "Yes. You can send the form with something missing. Our assistant will ask you for the rest in your messages, and you can add papers there.",
  },
  {
    id: "privacy",
    topic: "Who can see the papers, privacy, made-up documents",
    words: ["privacy", "who can see", "safe", "secure", "data", "google"],
    answer:
      "This is a demo: please use made-up documents only. Google can use what is sent to improve its products, people may read it, and anyone with our link can see what you send.",
  },
];

/** What the vendor sees when the help text has no answer. The question is saved for a person. */
export const NO_ANSWER = "Our team will see your question.";
