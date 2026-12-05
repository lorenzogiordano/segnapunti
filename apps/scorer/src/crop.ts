/**
 * How a logo sits in its round badge, as numbers only: the logo editor moves them, the result
 * pictures and the small previews read them. No DOM here, so every rule can be tested.
 *
 * `cx`, `cy`: the point of the picture (0…1 of its width and height) that sits in the middle
 * of the circle. `zoom`: 1 means the short side of the picture just fills the circle ("cover");
 * more means closer.
 */
export interface Crop {
  cx: number;
  cy: number;
  zoom: number;
}

export const MAX_ZOOM = 6;

/** Centred and filling the circle: how every logo starts, old ones included. */
export const startCrop = (): Crop => ({ cx: 0.5, cy: 0.5, zoom: 1 });

/** Side, in picture pixels, of the square around the circle. */
export const cropSide = (w: number, h: number, zoom: number): number => Math.min(w, h) / zoom;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Never zoomed out past "fills the circle", never moved so far that an edge of the picture
 * shows inside it. A circle stays inside the picture exactly when its square does.
 */
export function clampCrop(crop: Crop, w: number, h: number): Crop {
  const zoom = clamp(Number.isFinite(crop.zoom) ? crop.zoom : 1, 1, MAX_ZOOM);
  const side = cropSide(w, h, zoom);
  const hx = side / 2 / w;
  const hy = side / 2 / h;
  return {
    zoom,
    cx: clamp(Number.isFinite(crop.cx) ? crop.cx : 0.5, hx, 1 - hx),
    cy: clamp(Number.isFinite(crop.cy) ? crop.cy : 0.5, hy, 1 - hy),
  };
}

/** The square of the picture to paint into the circle's box: drawImage(img, sx, sy, side, side, …). */
export function cropSource(crop: Crop, w: number, h: number): { sx: number; sy: number; side: number } {
  const c = clampCrop(crop, w, h);
  const side = cropSide(w, h, c.zoom);
  return { sx: c.cx * w - side / 2, sy: c.cy * h - side / 2, side };
}

/** The finger moved by (dx, dy) screen pixels over a circle `view` pixels wide: the picture follows it. */
export function panCrop(crop: Crop, w: number, h: number, dx: number, dy: number, view: number): Crop {
  const perPixel = cropSide(w, h, crop.zoom) / view;
  return clampCrop({ ...crop, cx: crop.cx - (dx * perPixel) / w, cy: crop.cy - (dy * perPixel) / h }, w, h);
}

/**
 * New zoom, keeping still the point of the picture under (ax, ay): screen pixels from the
 * circle's centre, such as the middle of a pinch or the mouse pointer.
 */
export function zoomCrop(crop: Crop, w: number, h: number, zoom: number, ax: number, ay: number, view: number): Crop {
  const next = clamp(zoom, 1, MAX_ZOOM);
  const before = cropSide(w, h, crop.zoom) / view;
  const after = cropSide(w, h, next) / view;
  // The picture point under the anchor, before and after, must be the same.
  return clampCrop(
    { zoom: next, cx: crop.cx + (ax * (before - after)) / w, cy: crop.cy + (ay * (before - after)) / h },
    w,
    h,
  );
}

/**
 * The picture as a CSS box inside a round frame, in % of the frame: for the small previews,
 * whatever their size.
 */
export function cropBox(crop: Crop, w: number, h: number): { left: number; top: number; width: number; height: number } {
  const c = clampCrop(crop, w, h);
  const k = c.zoom / Math.min(w, h); // frame widths per picture pixel
  return { width: w * k * 100, height: h * k * 100, left: (0.5 - c.cx * w * k) * 100, top: (0.5 - c.cy * h * k) * 100 };
}
