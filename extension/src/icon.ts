// Draws the toolbar icon. Coordinates are on a 32-unit grid, scaled to size.
import type { Glyph } from "./visual.ts";

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

// The lattice: 3×3 nodes joined in a grid, with one diagonal (design: QuantFox
// icons, redrawn as vectors so they stay sharp from 16 px up).
const AT = [4.5, 16, 27.5];
const NODE = 3.3;
const LINE = 2.3;

export function drawIcon(ctx: Ctx, size: number, color: string, glyph: Glyph): void {
  const k = size / 32;
  ctx.save();
  ctx.scale(k, k);
  ctx.clearRect(0, 0, 32, 32);
  ctx.globalAlpha = glyph === "faint" ? 0.55 : 1;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = LINE;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const a of AT) {
    ctx.moveTo(AT[0]!, a);
    ctx.lineTo(AT[2]!, a);
    ctx.moveTo(a, AT[0]!);
    ctx.lineTo(a, AT[2]!);
  }
  ctx.moveTo(AT[0]!, AT[2]!);
  ctx.lineTo(AT[2]!, AT[0]!);
  ctx.stroke();
  for (const x of AT) {
    for (const y of AT) {
      ctx.beginPath();
      ctx.arc(x, y, NODE, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  if (glyph === "struck") {
    // Knock a gap out of the lattice, then draw the slash in it.
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(1, 1); // against the lattice's own diagonal, so it reads as a strike
    ctx.lineTo(31, 31);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2.5, 2.5);
    ctx.lineTo(29.5, 29.5);
    ctx.stroke();
  }
  ctx.restore();
}

const cache = new Map<string, Record<string, ImageData>>();

/** ImageData at 16, 32 and 64 px for browser.action.setIcon (HiDPI toolbars use the larger ones). */
export function iconImages(color: string, glyph: Glyph): Record<string, ImageData> {
  const key = `${color}|${glyph}`;
  let images = cache.get(key);
  if (!images) {
    images = {};
    for (const size of [16, 32, 64]) {
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext("2d")!;
      drawIcon(ctx, size, color, glyph);
      images[String(size)] = ctx.getImageData(0, 0, size, size);
    }
    cache.set(key, images);
  }
  return images;
}
