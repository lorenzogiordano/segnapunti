import { describe, expect, it } from "vitest";
import { MISTO_E_BELLO, type Match, type MatchEvent, type Team } from "@segnapunti/engine";
import { GOLD, PATTERNS, hexRgb, keyLine, keyRing, patternPixels, veinColor, type Pattern } from "../src/backdrop";
import { STORY_SAFE, extent, layoutResult, resultData, withTeamColor, type Item, type Layout } from "../src/result-layout";
import { contrast } from "../src/util";

const START = Date.UTC(2026, 11, 4, 20, 30);
const PETROL = "#203f45";

function match(us: Team | null = "home"): Match {
  return {
    id: "prova", createdAt: START - 3_600_000, timeZone: "Europe/Rome",
    home: { name: "Squadra Casa", color: "#1e88e5" }, guest: { name: "Squadra Ospite", color: "#e53935" },
    us, scoring: "official", rules: MISTO_E_BELLO, left: "home", start: null, setTimes: null, device: "prova", appVersion: "0",
  };
}

function events(sets: [number, number][]): MatchEvent[] {
  const out: MatchEvent[] = [];
  const add = (team: Team): void => {
    const seq = out.length + 1;
    out.push({ id: `e${seq}`, seq, t: START + seq * 20_000, tz: 60, type: "point", team });
  };
  for (const [home, guest] of sets) {
    const win: Team = home > guest ? "home" : "guest";
    for (let i = 0; i < Math.min(home, guest); i += 1) {
      add("home");
      add("guest");
    }
    for (let i = 0; i < Math.abs(home - guest); i += 1) add(win);
  }
  return out;
}

const measure = (text: string, size: number): number => text.length * size * 0.5;
const FIVE: [number, number][] = [[25, 23], [23, 25], [25, 20], [18, 25], [15, 13]];
const luminance = (hex: string): number => contrast(hex, "#000000");
const texts = (layout: Layout) => layout.items.filter((i): i is Extract<Item, { kind: "text" }> => i.kind === "text");
const badges = (layout: Layout) => layout.items.filter((i): i is Extract<Item, { kind: "badge" }> => i.kind === "badge");

describe("sfondi delle immagini", () => {
  it("si sceglie fra nero, quattro motivi e una foto", () => {
    expect(PATTERNS.map((p) => p.label)).toEqual(["Nero", "Venature", "Pannelli", "Greca", "Fasce oro", "Foto"]);
  });

  it("le venature prendono il colore della squadra, sempre scuro: il petrolio resta petrolio", () => {
    expect(veinColor(PETROL)).toBe(PETROL);
    for (const bright of ["#1e88e5", "#e53935", "#ffd54a", "#ffffff", "#43a047"]) {
      const vein = veinColor(bright);
      expect(luminance(vein)).toBeLessThan(2.6);
      expect(luminance(vein)).toBeGreaterThan(1.2);
    }
    // Same family of colour: a blue stays blue, a red stays red.
    const [r, , b] = hexRgb(veinColor("#1e88e5"));
    expect(b).toBeGreaterThan(r);
    const [r2, , b2] = hexRgb(veinColor("#e53935"));
    expect(r2).toBeGreaterThan(b2);
  });

  it("il colore scelto per le immagini vale per la nostra squadra, anche quando siamo ospiti", () => {
    const data = resultData(match("guest"), events([[25, 20]]));
    const ours = withTeamColor(data, "guest", PETROL);
    expect(ours.teams.guest.color).toBe(PETROL);
    expect(ours.teams.home.color).toBe("#1e88e5");
    expect(data.teams.guest.color).toBe("#e53935");
    expect(layoutResult(ours, "story", measure, "venature").backdrop.vein).toBe(PETROL);
    expect(withTeamColor(data, "guest", null)).toBe(data);
  });

  it("«Nero» resta l'immagine di sempre", () => {
    const data = resultData(match(), events([[25, 20], [25, 18], [25, 19]]));
    const plain = layoutResult(data, "story", measure);
    expect(plain.background).toBe("#0e1014");
    expect(plain.backdrop).toMatchObject({ pattern: "nero", veil: null, band: 0, medallion: null });
    expect(texts(plain)[0]!.color).toBe("#ffd54a");
    expect(badges(plain).map((b) => b.rim)).toEqual(["light", "light"]);
  });

  it("su ogni motivo i testi restano nelle zone sicure, sopra un velo scuro, con i dettagli oro", () => {
    const data = withTeamColor(resultData(match(), events(FIVE)), "home", PETROL);
    for (const pattern of ["venature", "pannelli", "greca", "fasce", "foto"] as Pattern[]) {
      const story = layoutResult(data, "story", measure, pattern);
      const { veil } = story.backdrop;
      expect(veil).not.toBeNull();
      for (const item of story.items) {
        const [top, bottom] = extent(item);
        expect(top).toBeGreaterThanOrEqual(STORY_SAFE.top);
        expect(bottom).toBeLessThanOrEqual(STORY_SAFE.bottom);
        expect(top).toBeGreaterThanOrEqual(veil!.top);
        expect(bottom).toBeLessThanOrEqual(veil!.bottom);
      }
      expect(veil!.alpha).toBeGreaterThanOrEqual(0.5);
      expect(texts(story)[0]!.color).toBe(GOLD.text);
      expect(badges(story).every((b) => b.ring && b.rim === "gold")).toBe(true);
      // The dim numbers of the loser are solid, darker than white and still readable.
      const loser = texts(story).find((t) => t.text === "2" && t.size > 200)!;
      expect(loser.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(loser.color, story.backdrop.base)).toBeGreaterThan(2.5);
    }
  });

  it("con le fasce oro ai lati i nomi non le toccano, anche se lunghi", () => {
    const long = match();
    long.home.name = "Associazione Pallavolo Ventotto";
    long.guest.name = "Polisportiva Lunghissima Nord";
    const data = resultData(long, events(FIVE));
    for (const format of ["story", "post"] as const) {
      const layout = layoutResult(data, format, measure, "fasce");
      const band = layout.backdrop.band;
      expect(band).toBeGreaterThan(40);
      for (const t of texts(layout)) {
        const w = measure(t.text, t.size);
        expect(t.x - w / 2).toBeGreaterThanOrEqual(band);
        expect(t.x + w / 2).toBeLessThanOrEqual(layout.width - band);
      }
      for (const b of badges(layout)) expect(b.cx - b.d / 2).toBeGreaterThan(band);
    }
  });

  it("la greca ha il medaglione intorno al punteggio, gli altri no", () => {
    const data = resultData(match(), events([[25, 20]]));
    const greca = layoutResult(data, "post", measure, "greca").backdrop;
    expect(greca.medallion).not.toBeNull();
    expect(greca.medallion!.cx).toBe(540);
    expect(layoutResult(data, "post", measure, "venature").backdrop.medallion).toBeNull();
  });

  it("le venature sono pixel veri, sempre uguali, col colore della squadra sul quasi nero", () => {
    expect(patternPixels("nero", 20, 20, 1, PETROL)).toBeNull();
    expect(patternPixels("foto", 20, 20, 1, PETROL)).toBeNull();
    const a = patternPixels("venature", 120, 200, 0.25, PETROL)!;
    const b = patternPixels("venature", 120, 200, 0.25, PETROL)!;
    expect(a.data.length).toBe(120 * 200 * 4);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    const [pr, pg, pb] = hexRgb(PETROL);
    let vein = 0;
    let dark = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const [r, g, bl] = [a.data[i]!, a.data[i + 1]!, a.data[i + 2]!];
      expect(r).toBeLessThanOrEqual(pr + 1);
      expect(g).toBeLessThanOrEqual(pg + 1);
      expect(bl).toBeLessThanOrEqual(pb + 1);
      if (g > pg * 0.75) vein += 1;
      if (g < 20) dark += 1;
    }
    expect(vein / (120 * 200)).toBeGreaterThan(0.15);
    expect(dark / (120 * 200)).toBeGreaterThan(0.15);
    // Panels: the same veins cut into diamonds, so the picture is not the same.
    const panels = patternPixels("pannelli", 120, 200, 0.25, PETROL)!;
    expect(Buffer.from(panels.data).equals(Buffer.from(a.data))).toBe(false);
  });

  it("la greca è una linea sola ad angoli retti, che nel medaglione si chiude", () => {
    const line = keyLine(3);
    expect(line[0]).toEqual([0, 0]);
    expect(line[line.length - 1]).toEqual([15, 0]);
    for (let i = 1; i < line.length; i += 1) {
      const [[x0, y0], [x1, y1]] = [line[i - 1]!, line[i]!];
      expect(x0 === x1 || y0 === y1).toBe(true);
      expect(Math.max(...[y0, y1])).toBeLessThanOrEqual(4);
    }
    const ring = keyRing(540, 700, 300, 360, 40);
    const [first, last] = [ring[0]!, ring[ring.length - 1]!];
    expect(first[0]).toBeCloseTo(last[0], 6);
    expect(first[1]).toBeCloseTo(last[1], 6);
    for (const [x, y] of ring) {
      const r = Math.hypot(x - 540, y - 700);
      expect(r).toBeGreaterThanOrEqual(300 - 1e-6);
      expect(r).toBeLessThanOrEqual(360 + 1e-6);
    }
  });
});
