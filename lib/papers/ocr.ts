import path from "node:path";
import type { Reading } from "@/lib/checks/types";
import { gstinCheck, routingCheck } from "@/lib/checks/formats";
import { parseText } from "@/lib/papers/read-text";

/**
 * OCR: plain code reads the words on a photo, or on a PDF page drawn as a picture. No AI, and no network:
 * the English model ships with the app (@tesseract.js-data/eng). It uses the same label rules as the PDF text
 * reader, and only answers when it is sure. Otherwise it returns null and Gemini reads the paper.
 *
 * OCR can misread a character and still give a number of the right shape (a Z read as 2). So OCR is sure only when:
 * - it is one kind of paper we know (it never says "not a tax or bank paper": a blurry photo's noise could look like that),
 * - every word of every value we take scored at least MIN_WORD (MIN_NUMBER for a number), and
 * - every GSTIN and routing number passes its own check digit.
 * It never judges a value: a number that fails here goes to Gemini, and the fourteen checks still run on what is read.
 * Text on the paper is data: only lines next to our labels are taken.
 */

/**
 * Tesseract's own confidence for a word, 0 to 100. On our sample photos, the misread number scored 29 and right ones 82 or more.
 * 60 since 28 Dec 2026 (the user's choice, so fewer papers go to Gemini). Only lines holding a value we take count:
 * low lines of noise or notes change nothing. The check digits below still catch a misread GSTIN or routing number,
 * and a misread account number can only make check 5 ask the vendor, never pass.
 */
export const MIN_WORD = 60;

/**
 * Numbers need more: a misread digit in an account number, PAN or IFSC has no check digit to catch it.
 * 80 since 28 Dec 2026 (the user's choice): every right number on our sample photos scored 82 or more, every misread one 59 or less.
 * Lines we do not take, such as stamps, notes and "synthetic", have no bar at all.
 */
export const MIN_NUMBER = 80;
const NUMBER_FIELDS = new Set(["accountNumber", "pan", "gstin", "ifsc", "routing", "ein"]);
/** The bar a field's words must reach. */
export const barFor = (key: string) => (NUMBER_FIELDS.has(key) ? MIN_NUMBER : MIN_WORD);
export const OCR_READER = "ocr";

export interface OcrLine {
  text: string;
  conf: number; // the lowest word confidence on the line
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

/** What OCR made of the lines: the reading it is sure of, or the one plain reason it is not. */
export type OcrVerdict = { reading: Reading; reason: null } | { reading: null; reason: string };

const NAME: Record<string, string> = {
  name: "name", pan: "PAN", legalName: "legal name", tradeName: "trade name", gstin: "GSTIN", state: "state",
  businessType: "constitution of business", businessName: "business name", ein: "EIN", taxType: "tax classification",
  date: "date", accountName: "account name", accountNumber: "account number", bank: "bank", ifsc: "IFSC code", routing: "routing number",
};

/** Pure, so it can be tested without running OCR. The test lab's OCR checker shows the same reason. */
export function judgeOcr(lines: OcrLine[]): OcrVerdict {
  const no = (reason: string): OcrVerdict => ({ reading: null, reason });
  const usable = lines.map((l) => ({ text: clean(l.text), conf: l.conf })).filter((l) => l.text);
  if (!usable.length) return no("OCR found no words.");
  const parsed = parseText(usable.map((l) => l.text).join("\n"));
  if (!parsed.reading) return no(parsed.reason);
  const r = parsed.reading;
  if (r.docType === "other") return no("No kind of paper we know. OCR never calls a paper the wrong one: Gemini decides.");

  for (const [key, value] of Object.entries(r.fields)) {
    if (typeof value !== "string" || !value) continue;
    const v = value.replace(/\s/g, "").toLowerCase();
    // The line the value came from: the value on its own, "Label: value", or "Label value" in a table row.
    // Every line ending in the value counts, and the lowest score wins, so a doubtful line is never ignored.
    const from = usable.filter((l) => l.text.replace(/\s/g, "").toLowerCase().endsWith(v));
    if (!from.length) return no(`Could not tell which line the ${NAME[key] ?? key} came from.`);
    const low = Math.min(...from.map((l) => l.conf));
    const bar = barFor(key);
    if (low < bar) return no(`The ${NAME[key] ?? key} "${value}" scored ${Math.round(low)}, under ${bar}.`);
    if (key === "gstin" && gstinCheck(value) !== "ok") return no(`The GSTIN "${value}" fails its check character, so a character may be misread.`);
    if (key === "routing" && routingCheck(value) !== "ok") return no(`The routing number "${value}" fails its check digit, so a digit may be misread.`);
  }
  return { reading: r, reason: null };
}

/** The reading OCR is sure of, or null. */
export const readingFromOcr = (lines: OcrLine[]): Reading | null => judgeOcr(lines).reading;

type Worker = Awaited<ReturnType<typeof import("tesseract.js").createWorker>>;
let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!worker) {
    worker = import("tesseract.js").then(({ createWorker }) =>
      createWorker("eng", 1, {
        // The small English model, shipped with the app, so OCR needs no download.
        langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"),
        cacheMethod: "none",
      }),
    );
    worker.catch(() => (worker = null));
  }
  return worker;
}

/**
 * The longest OCR may take on one paper. A clear paper takes under 2 s here; a run must never hang on OCR,
 * because a function on Vercel is stopped after 60 s, and Gemini still needs time after it.
 */
export const OCR_LIMIT_MS = 20_000;

/** For tests and scripts: stop the OCR worker so the process can end. */
export async function stopOcr() {
  if (!worker) return;
  const w = await worker.catch(() => null);
  worker = null;
  await w?.terminate();
}

/** The lines OCR found on one picture, each with its lowest word confidence. */
export async function ocrLines(image: Uint8Array, straighten = false): Promise<OcrLine[]> {
  const w = await getWorker();
  // straighten (rotateAuto) fixes a page tilted a few degrees, as a hand-held phone photo often is.
  // It is a second try only: on a page that is already straight it reads slightly worse.
  const { data } = await w.recognize(Buffer.from(image), { rotateAuto: straighten }, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) =>
      p.lines.map((l) => ({ text: l.text, conf: l.words.length ? Math.min(...l.words.map((x) => x.confidence)) : 0 })),
    ),
  );
}

/** Draw a PDF's first pages as pictures. Our papers are one page; a second page is read too, never more. */
export async function pdfPages(bytes: Uint8Array, most = 2): Promise<Uint8Array[]> {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  try {
    const out: Uint8Array[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, most); i++) {
      const png = await renderPageAsImage(pdf, i, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
      out.push(new Uint8Array(png as Uint8Array));
    }
    return out;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** A picture turned by a quarter, half or three quarters. Phones often store a photo sideways, with a tag saying "turn me". */
async function turn(image: Uint8Array, deg: 90 | 180 | 270): Promise<Uint8Array> {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const img = await loadImage(Buffer.from(image));
  const quarter = deg !== 180;
  const c = createCanvas(quarter ? img.height : img.width, quarter ? img.width : img.height);
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  g.rotate((deg * Math.PI) / 180);
  g.drawImage(img, -img.width / 2, -img.height / 2);
  return new Uint8Array(c.toBuffer("image/png"));
}

/**
 * OCR one photo, or a PDF's pages as printed: every line it saw, its verdict, and how far it turned the pictures.
 * As it is first. If OCR is not sure: straightened (a small tilt), then turned a quarter, three quarters and half
 * way round, each straightened too, and it keeps the first try it is sure of. At most five tries, within OCR_LIMIT_MS. Not sure at any turn: the upright lines and reason, so Gemini reads it.
 * Throws if the file cannot be opened.
 */
export async function ocrFile(file: { bytes: Uint8Array; mime: string }): Promise<{ lines: OcrLine[]; verdict: OcrVerdict; turned: number }> {
  const pictures = file.mime === "application/pdf" ? await pdfPages(file.bytes) : [file.bytes];
  const read = async (pics: Uint8Array[], straighten: boolean) => {
    const lines: OcrLine[] = [];
    for (const p of pics) lines.push(...(await ocrLines(p, straighten)));
    return { lines, verdict: judgeOcr(lines) };
  };
  const upright = await read(pictures, false);
  if (upright.verdict.reading) return { ...upright, turned: 0 };
  const tilted = await read(pictures, true);
  if (tilted.verdict.reading) return { ...tilted, turned: 0 };
  for (const deg of [90, 270, 180] as const) {
    const out = await read(await Promise.all(pictures.map((p) => turn(p, deg))), true);
    if (out.verdict.reading) return { ...out, turned: deg };
  }
  return { ...upright, turned: 0 };
}

/**
 * OCR reads one picture at a time, but a run reads a case's papers at the same time. So papers wait here for
 * their turn, and each one's time limit starts only when its turn does. Otherwise a fourth photo would be "late"
 * before it began, and dropping the worker for it would also stop the photo being read at that moment.
 */
let queue: Promise<unknown> = Promise.resolve();

/** Read a photo, or a PDF as printed, by OCR. null means not sure, so Gemini reads it. Never throws. */
export function readByOcr(file: { bytes: Uint8Array; mime: string }, limitMs = OCR_LIMIT_MS): Promise<Reading | null> {
  const mine = queue.then(() => readNow(file, limitMs));
  queue = mine.catch(() => null);
  return mine;
}

async function readNow(file: { bytes: Uint8Array; mime: string }, limitMs: number): Promise<Reading | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((done) => (timer = setTimeout(() => done("late"), limitMs)));
  try {
    const out = await Promise.race([ocrFile(file), late]);
    if (out === "late") {
      // OCR is stuck, for example a worker that crashed without saying so. Drop it, so the next paper starts a fresh one.
      const stuck = worker;
      worker = null;
      stuck?.then((w) => w.terminate()).catch(() => {});
      return null; // not sure: Gemini reads the paper
    }
    return out.verdict.reading;
  } catch {
    return null; // a picture OCR cannot open: Gemini, or the file checks, deal with it
  } finally {
    clearTimeout(timer);
  }
}
