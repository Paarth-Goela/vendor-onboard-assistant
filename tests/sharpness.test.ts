import { describe, expect, it } from "vitest";
import { judge } from "@/lib/papers/sharpness";

/** A grey test picture: a white page with lines of dark "text" on a brown desk. */
export function photo(o: { shift?: number; blur?: number; dim?: number; fullPage?: boolean } = {}) {
  const w = 600;
  const h = 800;
  const g = new Uint8ClampedArray(w * h);
  const left = o.fullPage ? 0 : 60 - (o.shift ?? 0);
  const [x0, x1, y0, y1] = o.fullPage ? [0, w, 0, h] : [left, left + 480, 60, 740];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const onPaper = x >= x0 && x < x1 && y >= y0 && y < y1;
      let v = onPaper ? 245 : 110;
      // "text": short dark strokes in rows, from 40px inside the page, or from the page's edge when it is cut off
      const textStart = o.shift ? Math.max(0, x0 + 40) : x0 + 40;
      if (onPaper && y > y0 + 80 && y % 50 < 14 && x >= textStart && x < x1 - 60 && x % 9 < 5) v = 25;
      g[y * w + x] = v;
    }
  }
  let out = g;
  for (let pass = 0; pass < (o.blur ?? 0); pass++) {
    const next = new Uint8ClampedArray(out);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        next[i] = (out[i] * 4 + out[i - 1] + out[i + 1] + out[i - w] + out[i + w] + out[i - w - 1] + out[i - w + 1] + out[i + w - 1] + out[i + w + 1]) / 12;
      }
    out = next;
  }
  if (o.dim) out = out.map((v) => v * o.dim!);
  return [out, w, h] as const;
}

describe("The sharpness check on photos (plain code, in the browser)", () => {
  it("passes a sharp photo of a whole page", () => {
    expect(judge(...photo()).problems).toEqual([]);
  });

  it("passes a full-page scan with white margins, which is not cut off", () => {
    expect(judge(...photo({ fullPage: true })).problems).toEqual([]);
  });

  it("catches a blurry photo", () => {
    const r = judge(...photo({ blur: 20 }));
    expect(r.problems).toEqual(["blurry"]);
  });

  it("does not call a slightly soft photo blurry", () => {
    expect(judge(...photo({ blur: 2 })).problems).toEqual([]);
  });

  it("catches a dark photo", () => {
    expect(judge(...photo({ dim: 0.22 })).problems).toEqual(["dark"]);
  });

  it("catches a page whose text runs off the edge", () => {
    const r = judge(...photo({ shift: 200 }));
    expect(r.problems).toEqual(["cut_off"]);
    expect(r.cutSides).toBe(1);
  });

  it("unknown: an empty or flat picture does not crash and is not called sharp", () => {
    const flat = new Uint8ClampedArray(100 * 100).fill(200);
    expect(judge(flat, 100, 100).problems).toEqual(["blurry"]);
    expect(judge(new Uint8ClampedArray(0), 0, 0).problems).toContain("dark");
  });
});
