// Draws the toolbar icon. Coordinates are on a 32-unit grid, scaled to size.
import type { Glyph } from "./visual.ts";

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function drawIcon(ctx: Ctx, size: number, color: string, glyph: Glyph): void {
  const k = size / 32;
  ctx.save();
  ctx.scale(k, k);
  ctx.clearRect(0, 0, 32, 32);

  ctx.fillStyle = color;
  roundRect(ctx, 1, 1, 30, 30, 8);
  ctx.fill();

  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  switch (glyph) {
    case "lock":
    case "open-lock": {
      // Shackle: both legs reach the body when closed; the right one lifts when open.
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (glyph === "lock") {
        ctx.moveTo(11, 15);
        ctx.lineTo(11, 11.5);
        ctx.arc(16, 11.5, 5, Math.PI, 0);
        ctx.lineTo(21, 15);
      } else {
        ctx.moveTo(11, 15);
        ctx.lineTo(11, 9);
        ctx.arc(16, 9, 5, Math.PI, 0);
        ctx.lineTo(21, 10.5);
      }
      ctx.stroke();
      roundRect(ctx, 8, 14.5, 16, 12, 2.5);
      ctx.fill();
      break;
    }
    case "no-lock": {
      // An open padlock struck through: no HTTPS at all.
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(11, 15);
      ctx.lineTo(11, 9);
      ctx.arc(16, 9, 5, Math.PI, 0);
      ctx.lineTo(21, 10.5);
      ctx.stroke();
      roundRect(ctx, 8, 14.5, 16, 12, 2.5);
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = color; // knock the slash out of the white glyph
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(5, 27);
      ctx.lineTo(27, 5);
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(6, 26);
      ctx.lineTo(26, 6);
      ctx.stroke();
      break;
    }
    case "question":
      ctx.font = "bold 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 16, 17.5);
      break;
    case "dots":
      for (const x of [9, 16, 23]) {
        ctx.beginPath();
        ctx.arc(x, 16, 2.6, 0, 2 * Math.PI);
        ctx.fill();
      }
      break;
    case "dash":
      roundRect(ctx, 9, 14.5, 14, 3, 1.5);
      ctx.fill();
      break;
  }
  ctx.restore();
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
