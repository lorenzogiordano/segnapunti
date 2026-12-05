import { describe, expect, it } from "vitest";
import { MAX_ZOOM, clampCrop, cropBox, cropSource, panCrop, startCrop, zoomCrop, type Crop } from "../src/crop";

const SIZES: [number, number][] = [[1200, 600], [500, 900], [800, 800]];

/** The square painted into the circle lies inside the picture: no empty corner shows in the disc. */
function noHoles(crop: Crop, w: number, h: number): void {
  const { sx, sy, side } = cropSource(crop, w, h);
  expect(sx).toBeGreaterThanOrEqual(-1e-9);
  expect(sy).toBeGreaterThanOrEqual(-1e-9);
  expect(sx + side).toBeLessThanOrEqual(w + 1e-9);
  expect(sy + side).toBeLessThanOrEqual(h + 1e-9);
}

describe("ritaglio del logo", () => {
  it("di partenza il logo è centrato e riempie il cerchio, largo o alto che sia", () => {
    for (const [w, h] of SIZES) {
      const { sx, sy, side } = cropSource(startCrop(), w, h);
      expect(side).toBe(Math.min(w, h));
      expect(sx + side / 2).toBeCloseTo(w / 2);
      expect(sy + side / 2).toBeCloseTo(h / 2);
    }
    // As a CSS box: a picture twice as wide as tall is twice the frame, half of it out on each side.
    expect(cropBox(startCrop(), 1200, 600)).toEqual({ width: 200, height: 100, left: -50, top: 0 });
  });

  it("lo zoom minimo riempie il cerchio, il massimo ha un limite", () => {
    for (const [w, h] of SIZES) {
      expect(clampCrop({ cx: 0.5, cy: 0.5, zoom: 0.3 }, w, h).zoom).toBe(1);
      expect(clampCrop({ cx: 0.5, cy: 0.5, zoom: 99 }, w, h).zoom).toBe(MAX_ZOOM);
      expect(zoomCrop(startCrop(), w, h, 0.5, 40, -30, 300).zoom).toBe(1);
      expect(clampCrop({ cx: Number.NaN, cy: 0.5, zoom: Number.NaN }, w, h)).toEqual(startCrop());
    }
  });

  it("lo spostamento non lascia mai buchi, da nessuna parte e a nessuno zoom", () => {
    for (const [w, h] of SIZES) {
      for (const zoom of [1, 1.7, 3, MAX_ZOOM]) {
        for (const [dx, dy] of [[5000, 0], [-5000, 0], [0, 5000], [0, -5000], [3000, -3000], [12, 7]]) {
          noHoles(panCrop({ ...startCrop(), zoom }, w, h, dx!, dy!, 300), w, h);
        }
      }
    }
  });

  it("il logo segue il dito: trascinare a destra mostra la parte sinistra", () => {
    const moved = panCrop({ cx: 0.5, cy: 0.5, zoom: 2 }, 1200, 600, 60, 0, 300);
    expect(moved.cx).toBeLessThan(0.5);
    expect(moved.cy).toBe(0.5);
    // A wide logo at zoom 1 can move sideways but not up or down: there is nothing more to show.
    const still = panCrop(startCrop(), 1200, 600, 0, 80, 300);
    expect(still.cy).toBe(0.5);
    expect(panCrop(startCrop(), 1200, 600, 80, 0, 300).cx).toBeLessThan(0.5);
  });

  it("ingrandendo, il punto sotto le dita resta fermo", () => {
    const [w, h, view] = [1200, 600, 300];
    const before = { cx: 0.5, cy: 0.5, zoom: 1.5 };
    const [ax, ay] = [60, -40];
    const pointUnder = (c: Crop): [number, number] => {
      const { sx, sy, side } = cropSource(c, w, h);
      return [sx + (view / 2 + ax) * (side / view), sy + (view / 2 + ay) * (side / view)];
    };
    const after = zoomCrop(before, w, h, 2.5, ax, ay, view);
    expect(after.zoom).toBe(2.5);
    const [x0, y0] = pointUnder(before);
    const [x1, y1] = pointUnder(after);
    expect(x1).toBeCloseTo(x0, 6);
    expect(y1).toBeCloseTo(y0, 6);
    noHoles(after, w, h);
  });
});
