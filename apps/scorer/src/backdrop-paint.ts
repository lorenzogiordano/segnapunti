import { GOLD, hexRgb, keyLine, keyRing, mix, patternPixels } from "./backdrop";
import type { Backdrop } from "./result-layout";

/** Paints the backgrounds that backdrop.ts and result-layout.ts describe. */

/** Polished gold across a line: dark, light, mid, light, dark, like a metal stripe catching the light. */
export function goldGradient(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, GOLD.dark);
  g.addColorStop(0.3, GOLD.light);
  g.addColorStop(0.52, GOLD.mid);
  g.addColorStop(0.75, GOLD.light);
  g.addColorStop(1, GOLD.dark);
  return g;
}

const rgba = (hex: string, alpha: number): string => `rgba(${hexRgb(hex).join(", ")}, ${alpha})`;

function polyline(ctx: CanvasRenderingContext2D, points: [number, number][]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

/** A ring of the key between two radii, with a thin circle on each side. */
function keyBand(ctx: CanvasRenderingContext2D, cx: number, cy: number, inner: number, outer: number, color: string): void {
  const unit = (outer - inner) / 4;
  const periods = Math.max(8, Math.round((Math.PI * (inner + outer)) / (5 * unit)));
  ctx.strokeStyle = color;
  ctx.lineJoin = "miter";
  ctx.lineWidth = unit * 0.55;
  polyline(ctx, keyRing(cx, cy, inner, outer, periods));
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = unit * 0.32;
  for (const r of [inner - unit * 1.1, outer + unit * 1.1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** "Greca": a round medallion of the key around the score, as at the bottom of a kit. */
function medallion(ctx: CanvasRenderingContext2D, b: Backdrop): void {
  if (!b.medallion) return;
  const { cx, cy, r } = b.medallion;
  const line = mix(b.vein, "#ffffff", 0.06);
  // A wide ring of the key around everything, and a small one around the dash between the sets.
  keyBand(ctx, cx, cy, r * 0.82, r * 0.94, line);
  keyBand(ctx, cx, cy, r * 0.2, r * 0.27, line);
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = goldGradient(ctx, cx - r, cy - r, cx + r, cy + r);
  for (const [k, w] of [[1, 0.008], [0.75, 0.005], [0.315, 0.006]] as const) {
    ctx.lineWidth = Math.max(1.5, r * w);
    ctx.beginPath();
    ctx.arc(cx, cy, r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** "Fasce oro": a black band on each side with a gold key running down it, as on the sides of a kit. */
function bands(ctx: CanvasRenderingContext2D, b: Backdrop, width: number, height: number): void {
  const w = b.band;
  if (!w) return;
  for (const x0 of [0, width - w]) {
    ctx.fillStyle = "#050506";
    ctx.fillRect(x0, 0, w, height);
    const gold = goldGradient(ctx, x0, 0, x0 + w, 0);
    // Thin gold edges.
    ctx.fillStyle = gold;
    ctx.fillRect(x0 + 3, 0, 3, height);
    ctx.fillRect(x0 + w - 6, 0, 3, height);
    // The key, running from top to bottom.
    const across = w - 22;
    const unit = across / 4;
    const periods = Math.ceil(height / (5 * unit)) + 1;
    ctx.save();
    ctx.translate(x0 + 11, -unit * 2);
    ctx.strokeStyle = goldGradient(ctx, 0, 0, across, 0);
    ctx.lineWidth = unit * 0.55;
    ctx.lineJoin = "miter";
    ctx.lineCap = "square";
    polyline(ctx, keyLine(periods).map(([along, side]) => [side * unit, along * unit] as [number, number]));
    ctx.stroke();
    ctx.restore();
  }
  // A soft shadow where the bands meet the middle, so they sit on top.
  for (const [x0, dir] of [[w, 1], [width - w, -1]] as const) {
    const g = ctx.createLinearGradient(x0, 0, x0 + dir * 40, 0);
    g.addColorStop(0, "rgba(0, 0, 0, 0.55)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x0 + dir * 40), 0, 40, height);
  }
}

/** A darker band behind the texts, fading out at the top and bottom. */
function veil(ctx: CanvasRenderingContext2D, b: Backdrop, width: number): void {
  if (!b.veil) return;
  const { top, bottom, feather, alpha } = b.veil;
  const y0 = top - feather;
  const y1 = bottom + feather;
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  const edge = feather / (y1 - y0);
  g.addColorStop(0, rgba(b.base, 0));
  g.addColorStop(edge, rgba(b.base, alpha));
  g.addColorStop(1 - edge, rgba(b.base, alpha));
  g.addColorStop(1, rgba(b.base, 0));
  ctx.fillStyle = g;
  ctx.fillRect(b.band, y0, width - 2 * b.band, y1 - y0);
}

/** A photo filling the picture, darkened so the score reads on top. */
function photoCover(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, width: number, height: number): void {
  const s = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
  const w = photo.naturalWidth * s;
  const h = photo.naturalHeight * s;
  ctx.drawImage(photo, (width - w) / 2, (height - h) / 2, w, h);
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(0, 0, width, height);
}

/**
 * The background of a picture `width`×`height`, painted at `scale` (1: the picture itself;
 * less: a small preview). The canvas must be width×scale by height×scale.
 */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  b: Backdrop,
  width: number,
  height: number,
  scale: number,
  photo: HTMLImageElement | null,
): void {
  const W = Math.round(width * scale);
  const H = Math.round(height * scale);
  ctx.fillStyle = b.base;
  ctx.fillRect(0, 0, W, H);
  const pixels = patternPixels(b.pattern, W, H, scale, b.vein);
  if (pixels) {
    const image = ctx.createImageData(W, H);
    image.data.set(pixels.data);
    ctx.putImageData(image, 0, 0);
  }
  ctx.save();
  ctx.scale(scale, scale);
  if (b.pattern === "foto" && photo) photoCover(ctx, photo, width, height);
  medallion(ctx, b);
  bands(ctx, b, width, height);
  veil(ctx, b, width);
  ctx.restore();
}
