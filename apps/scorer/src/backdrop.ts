/**
 * Backgrounds of the result pictures, as data and pixels: which ones exist, their colours, the
 * flowing "veins" as an RGBA buffer and the key pattern (greca) as points. No DOM here, so all
 * of it can be tested; backdrop-paint.ts puts it on a canvas.
 *
 * The colours come from the match, never from a fixed team: the veins are the colour of our
 * team brought to a dark, quiet tone, with a gold accent for the details.
 */

export type Pattern = "nero" | "venature" | "pannelli" | "greca" | "fasce" | "foto";

/** The background until one is chosen, and after a photo is removed (chosen on 5 Dec 2026: «Venature»). */
export const DEFAULT_PATTERN: Pattern = "venature";

export const PATTERNS: ReadonlyArray<{ id: Pattern; label: string }> = [
  { id: "nero", label: "Nero" },
  { id: "venature", label: "Venature" },
  { id: "pannelli", label: "Pannelli" },
  { id: "greca", label: "Greca" },
  { id: "fasce", label: "Fasce oro" },
  { id: "foto", label: "Foto" },
];

export const isPattern = (value: unknown): value is Pattern => PATTERNS.some((p) => p.id === value);

/** Proposals for the team colour in the pictures; any other colour works too. */
export const TEAM_COLORS: ReadonlyArray<{ label: string; color: string }> = [
  { label: "Petrolio", color: "#203f45" },
  { label: "Blu notte", color: "#1d3557" },
  { label: "Bordeaux", color: "#6d1f2c" },
  { label: "Verde bosco", color: "#1f4d36" },
  { label: "Viola", color: "#4b2c6b" },
  { label: "Antracite", color: "#3a3f46" },
];

/** Polished gold, from shadow to highlight, and a flat gold for small text. */
export const GOLD = { dark: "#8a6529", mid: "#c9a352", light: "#f0d47c", text: "#e2c46e" };

type RGB = [number, number, number];

export const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function hexRgb(hex: string): RGB {
  const n = parseInt((isHex(hex) ? hex : "#808080").slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbHex = (c: RGB): string =>
  `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [hexRgb(a), hexRgb(b)];
  return rgbHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as RGB);
};

function toHsl([r, g, b]: RGB): RGB {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}

function fromHsl([h, s, l]: RGB): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number): number => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [ch(h + 1 / 3) * 255, ch(h) * 255, ch(h - 1 / 3) * 255];
}

/**
 * The team colour as a vein colour: same hue, but never bright or loud, so the numbers stay
 * on top. A dark petrol stays exactly itself; a bright blue or red becomes its deep version.
 */
export function veinColor(team: string): string {
  const [h, s, l] = toHsl(hexRgb(team));
  const tone: RGB = [h, Math.min(s, 0.55), Math.min(0.22, Math.max(0.13, l))];
  return [s, l].every((v, i) => v === tone[i + 1]) ? team.toLowerCase() : rgbHex(fromHsl(tone));
}

/** Almost black, with a hint of the vein colour. */
export const baseColor = (vein: string): string => mix("#07080a", vein, 0.1);

// ---------------------------------------------------------------------------------------------
// Veins: stripes along the contour lines of a warped noise, like wood grain or a zebra.

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth gradient noise, about −0.7…0.7, the same for the same seed on every device. */
export function noise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const g = (ix: number, iy: number, dx: number, dy: number): number => {
    const a = hash(ix, iy, seed) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fade(xf);
  const v = fade(yf);
  const top = g(xi, yi, xf, yf) + (g(xi + 1, yi, xf - 1, yf) - g(xi, yi, xf, yf)) * u;
  const bottom = g(xi, yi + 1, xf, yf - 1) + (g(xi + 1, yi + 1, xf - 1, yf - 1) - g(xi, yi + 1, xf, yf - 1)) * u;
  return top + (bottom - top) * v;
}

/** Distance between two veins, in pixels of a 1080-wide picture. */
const SPACING = 36;
/** Main direction the veins run along (radians from the horizontal). */
const ANGLE = -0.62;
const SEED = 11;

/** The bendy part of the grain: warp and knots. Smooth, so it is sampled on a grid and blended. */
function bend(x: number, y: number, dx: number, dy: number): number {
  const wx = 150 * noise(x / 520, y / 520, SEED);
  const wy = 150 * noise(x / 520 + 17.3, y / 520 + 4.1, SEED + 1);
  const qx = x + wx;
  const qy = y + wy;
  return (wx * dx + wy * dy) / SPACING + 5.8 * noise(qx / 330, qy / 330, SEED + 2) + 1.6 * noise(qx / 110, qy / 110, SEED + 3);
}

export interface PatternPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const PANEL = 360;
const PANEL_GAP = 12;

/**
 * The veins of a pattern as RGBA pixels, `scale` output pixels per picture pixel (1 for the
 * picture, small for a preview). Nothing for "Nero" and "Foto".
 */
export function patternPixels(pattern: Pattern, width: number, height: number, scale: number, vein: string): PatternPixels | null {
  if (pattern === "nero" || pattern === "foto") return null;
  const base = hexRgb(baseColor(vein));
  const ink = hexRgb(vein);
  const strength = pattern === "greca" ? 0.42 : 1;
  const panels = pattern === "pannelli";
  const data = new Uint8ClampedArray(width * height * 4);

  // The bend for one main direction, on a coarse grid; panels turn the straight part only.
  const dx = Math.cos(ANGLE + Math.PI / 2);
  const dy = Math.sin(ANGLE + Math.PI / 2);
  const step = Math.max(1, Math.round(4 * Math.min(1, scale)));
  const gw = Math.ceil(width / step) + 2;
  const gh = Math.ceil(height / step) + 2;
  const grid = new Float32Array(gw * gh);
  const shade = new Float32Array(gw * gh);
  const duty = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j += 1) {
    for (let i = 0; i < gw; i += 1) {
      const x = (i * step) / scale;
      const y = (j * step) / scale;
      grid[j * gw + i] = bend(x, y, dx, dy);
      shade[j * gw + i] = Math.min(1, Math.max(0.55, 0.86 + 0.5 * noise(x / 700, y / 700, SEED + 5)));
      duty[j * gw + i] = 0.44 + 0.26 * noise(x / 260, y / 260, SEED + 4);
    }
  }
  const sample = (field: Float32Array, px: number, py: number): number => {
    const gx = px / step;
    const gy = py / step;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - i;
    const fy = gy - j;
    const k = j * gw + i;
    const a = field[k]! + (field[k + 1]! - field[k]!) * fx;
    const b = field[k + gw]! + (field[k + gw + 1]! - field[k + gw]!) * fx;
    return a + (b - a) * fy;
  };

  const prevRow = new Float64Array(width);
  for (let py = 0; py < height; py += 1) {
    let prev = 0;
    for (let px = 0; px < width; px += 1) {
      const x = (px + 0.5) / scale;
      const y = (py + 0.5) / scale;
      let along = (x * dx + y * dy) / SPACING;
      let gap = 1;
      let level = strength;
      if (panels) {
        // Diamonds: the picture turned by 45°, each cell with its own vein direction.
        const u = (x + y) / Math.SQRT2 + PANEL * 0.5;
        const v = (x - y) / Math.SQRT2 + PANEL * 0.25;
        const iu = Math.floor(u / PANEL);
        const iv = Math.floor(v / PANEL);
        const du = u - iu * PANEL;
        const dv = v - iv * PANEL;
        const edge = Math.min(du, PANEL - du, dv, PANEL - dv) - PANEL_GAP / 2;
        gap = Math.min(1, Math.max(0, edge * scale + 0.5));
        const turn = Math.floor(hash(iu, iv, SEED + 7) * 4) * (Math.PI / 4) + 0.2;
        along = (x * Math.cos(ANGLE + Math.PI / 2 + turn) + y * Math.sin(ANGLE + Math.PI / 2 + turn)) / SPACING + hash(iv, iu, SEED + 8) * 9;
        if (hash(iu, iv, SEED + 9) < 0.18) level = 0.5;
      }
      const f = along + sample(grid, px, py);
      // How much f changes over one pixel: the width of the soft edge of each vein.
      const soft = Math.max(0.02, Math.abs(f - (px ? prev : f)) + Math.abs(f - (py ? prevRow[px]! : f))) * 0.8;
      prev = f;
      prevRow[px] = f;
      const d = sample(duty, px, py);
      const t = f - Math.floor(f);
      const band = (s: number): number =>
        Math.min(1, Math.max(0, (s + soft / 2) / soft)) - Math.min(1, Math.max(0, (s - d + soft / 2) / soft));
      const cover = Math.min(1, band(t) + band(t - 1)) * level * sample(shade, px, py) * gap;
      const o = (py * width + px) * 4;
      data[o] = base[0] + (ink[0] - base[0]) * cover;
      data[o + 1] = base[1] + (ink[1] - base[1]) * cover;
      data[o + 2] = base[2] + (ink[2] - base[2]) * cover;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

// ---------------------------------------------------------------------------------------------
// Greca: the Greek key, one continuous line with right angles.

/** One period of the key on a grid 5 wide and 4 high; it ends where the next one starts, at (5, 0). */
export const KEY: ReadonlyArray<[number, number]> = [
  [0, 0], [0, 4], [4, 4], [4, 1], [2, 1], [2, 2], [3, 2], [3, 3], [1, 3], [1, 0],
];

/** The key repeated `periods` times along a strip: x runs along, y across (0…4). */
export function keyLine(periods: number): [number, number][] {
  const points: [number, number][] = [];
  for (let k = 0; k < periods; k += 1) for (const [x, y] of KEY) points.push([x + 5 * k, y]);
  points.push([5 * periods, 0]);
  return points;
}

/**
 * The key bent into a ring between radii `inner` and `outer`, as a closed list of points.
 * Straight parts along the ring are split so they follow the curve.
 */
export function keyRing(cx: number, cy: number, inner: number, outer: number, periods: number): [number, number][] {
  const line = keyLine(periods);
  const length = 5 * periods;
  const at = (x: number, y: number): [number, number] => {
    const a = (x / length) * Math.PI * 2 - Math.PI / 2;
    const r = inner + (y / 4) * (outer - inner);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const out: [number, number][] = [];
  for (let i = 0; i < line.length - 1; i += 1) {
    const [x0, y0] = line[i]!;
    const [x1, y1] = line[i + 1]!;
    const parts = y0 === y1 ? Math.max(1, Math.ceil(Math.abs(x1 - x0) * 4)) : 1;
    for (let p = 0; p < parts; p += 1) out.push(at(x0 + ((x1 - x0) * p) / parts, y0 + ((y1 - y0) * p) / parts));
  }
  out.push(at(line[line.length - 1]![0], line[line.length - 1]![1]));
  return out;
}
