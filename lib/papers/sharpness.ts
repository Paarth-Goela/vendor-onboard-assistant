/**
 * The sharpness check on photos, in the vendor's browser, before any AI is asked. Plain code: no AI, no network.
 * It looks at a small grey copy of the photo and says if it looks blurry, dark or cut off.
 * It only gives the vendor tips. It never decides a check: check 3 still runs on the reading.
 */

export type PhotoProblem = "blurry" | "dark" | "cut_off";

export interface Sharpness {
  problems: PhotoProblem[];
  sharpness: number; // strongest edges, against the photo's contrast. Under BLURRY is blurry
  brightness: number; // 0 to 255
  cutSides: number; // sides where the paper and its text run off the edge
}

/** The long side of the small copy we look at, in pixels. */
export const SMALL = 800;

/* Set on our sample photos (scripts/make-photos.mts), sharp and not. Real phone photos may need them moved. */
const BLURRY = 0.12;
const DARK = 70;
const BAND = 0.015; // the outer 1.5% of each side
const PAPER_AT_EDGE = 0.5; // half a side is paper-white
const TEXT_AT_EDGE = 0.01; // and 1% of that band is sharp edges, which means text runs off it

function percentile(values: Float32Array | Uint8ClampedArray, p: number): number {
  const counts = new Uint32Array(1025);
  let max = 0;
  for (const v of values) if (v > max) max = v;
  if (max === 0) return 0;
  for (const v of values) counts[Math.min(1024, Math.round((v / max) * 1024))]++;
  let target = values.length * p;
  for (let i = 0; i <= 1024; i++) {
    target -= counts[i];
    if (target <= 0) return (i / 1024) * max;
  }
  return max;
}

/** Judge one grey photo: one value per pixel, 0 (black) to 255 (white), row by row. */
export function judge(grey: Uint8ClampedArray, w: number, h: number): Sharpness {
  const problems: PhotoProblem[] = [];
  let sum = 0;
  for (const v of grey) sum += v;
  const brightness = grey.length ? sum / grey.length : 0;

  // How sharp the strongest edges are: the Laplacian, against the photo's contrast.
  const lap = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      lap[i] = Math.abs(4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w]);
    }
  }
  const contrast = Math.max(20, percentile(grey, 0.98) - percentile(grey, 0.02));
  const sharpness = percentile(lap, 0.997) / contrast;
  const strong = contrast * 0.5;

  // Cut off: a side where the paper reaches the edge of the photo, with text running off it.
  const paper = percentile(grey, 0.9) * 0.85;
  const band = Math.max(2, Math.round(Math.min(w, h) * BAND));
  const side = (x0: number, x1: number, y0: number, y1: number) => {
    let white = 0;
    let edges = 0;
    let n = 0;
    for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
      for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
        const i = y * w + x;
        n++;
        if (grey[i] >= paper) white++;
        if (lap[i] >= strong) edges++;
      }
    }
    return n > 0 && white / n >= PAPER_AT_EDGE && edges / n >= TEXT_AT_EDGE;
  };
  const sides = [side(0, band, 0, h), side(w - band, w, 0, h), side(0, w, 0, band), side(0, w, h - band, h)];
  const cutSides = sides.filter(Boolean).length;

  if (brightness < DARK) problems.push("dark");
  else if (sharpness < BLURRY) problems.push("blurry");
  if (cutSides > 0 && !problems.includes("dark")) problems.push("cut_off");
  return { problems, sharpness: Math.round(sharpness * 1000) / 1000, brightness: Math.round(brightness), cutSides };
}

/** What the vendor is told. The three tips are always the same. */
export const PHOTO_SAYS: Record<PhotoProblem, string> = {
  blurry: "This photo looks blurry.",
  dark: "This photo looks too dark.",
  cut_off: "Part of the page looks cut off.",
};
export const PHOTO_TIPS = ["Lay the paper flat on a table.", "Use good light, with no shadow or glare.", "Fit the whole page in the frame."];

/**
 * In the browser: make a small grey copy of a JPG or PNG and judge it. PDFs are not photos, so they are skipped.
 * If the browser cannot open the image, we say nothing and let the reading decide.
 */
export async function checkPhoto(file: Blob): Promise<Sharpness | null> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, SMALL / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const grey = new Uint8ClampedArray(w * h);
    for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    return judge(grey, w, h);
  } catch {
    return null;
  }
}
