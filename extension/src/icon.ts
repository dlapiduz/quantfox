// Draws the toolbar icon. Coordinates are on a 32-unit grid, scaled to size.
import type { Glyph } from "./visual.ts";

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

// The lattice: 3×3 nodes joined in a grid, with one diagonal, redrawn as
// vectors so it stays sharp from 16 px up.
const AT = [4.5, 16, 27.5];
const NODE = 3.3;
const LINE = 2.3;

export function drawIcon(ctx: Ctx, size: number, color: string, glyph: Glyph): void {
  const k = size / 32;
  ctx.save();
  ctx.scale(k, k);
  ctx.clearRect(0, 0, 32, 32);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (glyph === "open-lock" || glyph === "no-lock") padlock(ctx, color, glyph === "no-lock");
  else lattice(ctx, color, glyph);
  ctx.restore();
}

function lattice(ctx: Ctx, color: string, glyph: Glyph): void {
  ctx.globalAlpha = glyph === "faint" ? 0.55 : 1;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = LINE;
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
  if (glyph === "lattice-check") {
    // A check mark on a disc in the corner, cut out of the lattice.
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(24, 24, 9.6, 0, 2 * Math.PI);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.arc(24, 24, 8, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(19.8, 24.4);
    ctx.lineTo(22.9, 27.4);
    ctx.lineTo(28.2, 21);
    ctx.stroke();
  }
}

/** A white padlock, open, on a red rounded square; struck through when the site has no working HTTPS. */
function padlock(ctx: Ctx, color: string, struck: boolean): void {
  ctx.fillStyle = color;
  roundRect(ctx, 1, 1, 30, 30, 8);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(11, 15);
  ctx.lineTo(11, 9);
  ctx.arc(16, 9, 5, Math.PI, 0);
  ctx.lineTo(21, 10.5);
  ctx.stroke();
  roundRect(ctx, 8, 14.5, 16, 12, 2.5);
  ctx.fill();
  if (struck) {
    ctx.strokeStyle = color; // knock the slash out of the white glyph
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(5, 27);
    ctx.lineTo(27, 5);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(6, 26);
    ctx.lineTo(26, 6);
    ctx.stroke();
  }
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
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
