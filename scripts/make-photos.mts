/**
 * MADE UP. Makes the sample phone photos: Coromandel's papers lying on a desk, sharp, blurry, dark and cut off.
 * The values come from lib/data/samples.ts, the same file as every other sample paper, so they can never disagree.
 * Run once with: node scripts/make-photos.mts   (it writes lib/samples/photos.generated.ts)
 * These are drawn by code, not taken with a phone. Real phone photos are still worth trying by hand.
 */
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { readingFor, sample } from "../lib/data/samples.ts";

type Look = "sharp" | "blurry" | "dark" | "cut_off";
const cor = sample("coromandel");

const papers = {
  pan: { title: "Permanent Account Number card", rows: [["Name", cor.name], ["Permanent Account Number", cor.pan!]] },
  gst: {
    title: "Certificate of GST registration",
    rows: [["Legal name of business", cor.name], ["GSTIN", cor.gstin!], ["State", cor.state!], ["Constitution of business", cor.gstType!]],
  },
  cheque: {
    title: "Cheque",
    stamp: "CANCELLED",
    rows: (() => {
      const f = readingFor(cor, "cancelled_cheque").fields;
      return [["Account name", f.accountName!], ["Account number", f.accountNumber!], ["Bank", f.bank!], ["IFSC", f.ifsc!], ["Branch", "Hyderabad"]];
    })(),
  },
} as const;

const PHOTOS: { id: string; paper: keyof typeof papers; look: Look }[] = [
  { id: "coromandel/pan-card-photo.jpg", paper: "pan", look: "sharp" },
  { id: "coromandel/pan-card-photo-blurry.jpg", paper: "pan", look: "blurry" },
  { id: "coromandel/gst-certificate-photo.jpg", paper: "gst", look: "sharp" },
  { id: "coromandel/cheque-photo.jpg", paper: "cheque", look: "sharp" },
  { id: "coromandel/cheque-photo-dark.jpg", paper: "cheque", look: "dark" },
  { id: "coromandel/cheque-photo-cut-off.jpg", paper: "cheque", look: "cut_off" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function html(p: (typeof papers)[keyof typeof papers], look: Look) {
  const rows = p.rows.map(([k, v]) => `<div class="row"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join("");
  const stamp = "stamp" in p ? `<div class="stamp">${p.stamp}</div>` : "";
  const photo = look === "blurry" ? "filter: blur(9px);" : look === "dark" ? "filter: brightness(0.2) contrast(0.8);" : "";
  const shift = look === "cut_off" ? "transform: translateX(-34%) rotate(-1.2deg);" : "transform: rotate(-1.2deg);";
  return `<!doctype html><html><head><style>
  html,body{margin:0;width:900px;height:1200px;overflow:hidden}
  .photo{width:900px;height:1200px;position:relative;overflow:hidden;${photo}
    background:radial-gradient(circle at 30% 20%,#8a6a4c,#5b412c 70%)}
  .grain{position:absolute;inset:0;opacity:.25;background:repeating-linear-gradient(95deg,#00000022 0 3px,#ffffff11 3px 9px)}
  .paper{position:absolute;left:70px;top:80px;width:760px;height:1040px;background:#fbfaf6;box-shadow:0 10px 30px #0008;${shift}
    font-family:Helvetica,Arial,sans-serif;color:#141a2e}
  .band{background:#ab241c;color:#fff;padding:18px 40px;font-weight:700;font-size:26px}
  .band span{font-weight:400;font-size:14px;margin-left:16px}
  h1{margin:56px 40px 40px;font-size:30px}
  .row{margin:0 40px 26px;border-bottom:1px solid #d9dde6;padding-bottom:12px}
  .k{font-size:16px;color:#56607a}.v{font-size:26px;font-weight:700;margin-top:6px}
  .stamp{position:absolute;left:170px;top:640px;font-size:96px;font-weight:700;color:#ab241c;opacity:.3;transform:rotate(-24deg)}
  </style></head><body><div class="photo"><div class="grain"></div><div class="paper">
  <div class="band">SAMPLE, MADE UP<span>Invented for a demo. Not a real government or bank document.</span></div>
  <h1>${esc(p.title)}</h1>${rows}${stamp}</div></div></body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
const out: string[] = [];
for (const ph of PHOTOS) {
  await page.setContent(html(papers[ph.paper], ph.look));
  const jpg = await page.screenshot({ type: "jpeg", quality: 72 });
  out.push(`  ${JSON.stringify(ph.id)}: ${JSON.stringify(jpg.toString("base64"))},`);
  console.log(ph.id, `${Math.round(jpg.length / 1024)} KB`);
}
await browser.close();

writeFileSync(
  new URL("../lib/samples/photos.generated.ts", import.meta.url),
  `/* MADE UP. Written by scripts/make-photos.mts. Do not edit by hand: run the script again. */\n` +
    `export const PHOTO_JPEGS: Record<string, string> = {\n${out.join("\n")}\n};\n`,
);
