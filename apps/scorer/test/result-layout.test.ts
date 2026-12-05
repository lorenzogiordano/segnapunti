import { describe, expect, it } from "vitest";
import { MISTO_E_BELLO, type Match, type MatchEvent, type Team } from "@segnapunti/engine";
import { STORY_SAFE, initials, layoutResult, partialTexts, resultData, type Item, type Layout } from "../src/result-layout";

const START = Date.UTC(2026, 10, 20, 20, 30);

function match(home = "Squadra Casa", guest = "Squadra Ospite"): Match {
  return {
    id: "prova", createdAt: START - 3_600_000, timeZone: "Europe/Rome",
    home: { name: home, color: "#1e88e5" }, guest: { name: guest, color: "#e53935" },
    us: "home", scoring: "official", rules: MISTO_E_BELLO, left: "home", start: null, setTimes: null,
    device: "prova", appVersion: "0",
  };
}

/** Points of finished sets: tied rallies first, then the winner's last points. */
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
const texts = (layout: Layout): string[] => layout.items.flatMap((i) => (i.kind === "text" ? [i.text] : []));
const badges = (layout: Layout) => layout.items.filter((i): i is Extract<Item, { kind: "badge" }> => i.kind === "badge");

/** Top and bottom of what an item paints. */
function extent(item: Item): [number, number] {
  if (item.kind === "rect") return [item.y, item.y + item.h];
  if (item.kind === "badge") return [item.cy - item.d / 2, item.cy + item.d / 2];
  return [item.y - item.size * 0.75, item.y + item.size * 0.05];
}

describe("immagini del risultato", () => {
  it("le iniziali saltano articoli e preposizioni", () => {
    expect(initials("La Squadra Rossa")).toBe("SR");
    expect(initials("Aquile")).toBe("A");
    expect(initials("L'Aquila di Mare")).toBe("AM");
    expect(initials("volley 2000")).toBe("V2");
    expect(initials("Le")).toBe("L");
    expect(initials("  ")).toBe("?");
  });

  it("i parziali sono casa-ospiti, con chi ha vinto ogni set", () => {
    const data = resultData(match(), events([[25, 27], [25, 13], [25, 16], [25, 20]]));
    expect(partialTexts(data)).toEqual(["25-27", "25-13", "25-16", "25-20"]);
    expect(data.partials.map((p) => p.winner)).toEqual(["guest", "home", "home", "home"]);
    expect(data.partials.map((p) => p.label)).toEqual(["1°", "2°", "3°", "4°"]);
    expect(data.sets).toEqual({ home: 3, guest: 1 });
    expect(data.winner).toBe("home");
    expect(data.date).toBe("20 NOVEMBRE 2026");
    expect(data.teams.home.initials).toBe("SC");
  });

  it("la 9:16 tiene tutto fuori dalle zone di Instagram, anche con cinque set e nomi lunghi", () => {
    const long = match("Associazione Pallavolo Ventotto", "Polisportiva Lunghissima Nord");
    const data = resultData(long, events([[25, 23], [23, 25], [25, 20], [18, 25], [15, 13]]));
    const layout = layoutResult(data, "story", measure);
    expect([layout.width, layout.height]).toEqual([1080, 1920]);
    for (const item of layout.items) {
      const [top, bottom] = extent(item);
      expect(top).toBeGreaterThanOrEqual(STORY_SAFE.top);
      expect(bottom).toBeLessThanOrEqual(STORY_SAFE.bottom);
    }
    expect(texts(layout).filter((t) => /°$/.test(t))).toHaveLength(5);
  });

  it("la 4:5 sta tutta nell'immagine e i nomi non escono dalla loro colonna", () => {
    const data = resultData(match("Associazione Pallavolo Ventotto", "B"), events([[25, 10], [25, 10], [25, 10]]));
    const layout = layoutResult(data, "post", measure);
    expect([layout.width, layout.height]).toEqual([1080, 1350]);
    for (const item of layout.items) {
      const [top, bottom] = extent(item);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(1350);
      if (item.kind === "text" && /^[A-Z ]+$/.test(item.text) && item.text.length > 2) {
        expect(measure(item.text, item.size)).toBeLessThanOrEqual(420 + 0.001);
      }
    }
    const lines = texts(layout).filter((t) => /^[A-Z ]{3,}$/.test(t));
    expect(lines.join(" ")).toBe("ASSOCIAZIONE PALLAVOLO VENTOTTO");
  });

  it("casa a sinistra, ospiti a destra, bollini uguali; chi perde ha il numero spento", () => {
    const data = resultData(match(), events([[25, 27], [25, 13], [25, 16], [25, 20]]));
    for (const format of ["story", "post"] as const) {
      const layout = layoutResult(data, format, measure);
      const [home, guest] = badges(layout);
      expect(home!.team).toBe("home");
      expect(home!.cx).toBeLessThan(guest!.cx);
      expect(home!.d).toBe(guest!.d);
      expect(home!.cy).toBe(guest!.cy);
      const score = layout.items.filter((i): i is Extract<Item, { kind: "text" }> => i.kind === "text" && (i.text === "3" || i.text === "1"));
      const winner = score.find((i) => i.text === "3")!;
      const loser = score.find((i) => i.text === "1")!;
      expect(winner.x).toBeLessThan(loser.x);
      expect(winner.color).toBe("#ffffff");
      expect(loser.color).not.toBe("#ffffff");
      expect(texts(layout)).toContain("SQUADRA CASA");
      expect(texts(layout)).toContain("20 NOVEMBRE 2026");
    }
  });

  it("senza logo il bollino ha le iniziali nel colore della squadra", () => {
    const data = resultData(match("La Squadra Rossa", "Aquile"), events([[25, 10]]));
    const [home, guest] = badges(layoutResult(data, "post", measure));
    expect(home).toMatchObject({ initials: "SR", color: "#1e88e5", ink: "#ffffff" });
    expect(guest).toMatchObject({ initials: "A", color: "#e53935" });
    expect([home!.ring, guest!.ring]).toEqual([false, false]);
    const dark = match("Nera", "Bianca");
    dark.home.color = "#101010";
    dark.guest.color = "#f5f5f5";
    const [black, white] = badges(layoutResult(resultData(dark, events([[25, 10]])), "story", measure));
    expect(black).toMatchObject({ ring: true, ink: "#ffffff" });
    expect(white).toMatchObject({ ring: false, ink: "#0b0b0b" });
  });
});
