import { replay, type Match, type MatchEvent, type Team } from "@segnapunti/engine";
import { GOLD, baseColor, mix, veinColor, type Pattern } from "./backdrop";
import { contrast, textOn } from "./util";

/**
 * Result pictures for Instagram, as data: what goes where, in which size and colour.
 * No canvas here, so every position can be tested; result-image.ts only paints the list.
 */

export type Format = "story" | "post";

export const FORMATS: Record<Format, { width: number; height: number; label: string }> = {
  story: { width: 1080, height: 1920, label: "9x16" },
  post: { width: 1080, height: 1350, label: "4x5" },
};

/** Instagram covers the top 250 px and the bottom 340 px of a story with names, caption and buttons. */
export const STORY_SAFE = { top: 250, bottom: 1920 - 340 };

export const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
export const BACKGROUND = "#0e1014";
const INK = "#ffffff";
const DIM = "rgba(255, 255, 255, 0.34)";
const LABEL = "rgba(255, 255, 255, 0.5)";
const ACCENT = "#ffd54a";
/** Height of capitals and digits in Barlow Condensed, per em. */
export const CAP = 0.7;
const LINE = 1.02;

export interface Partial {
  label: string;
  home: number;
  guest: number;
  winner: Team | null;
}

export interface ResultData {
  date: string;
  /** Our team: its colour paints the background patterns. */
  us: Team | null;
  teams: Record<Team, { name: string; color: string; initials: string }>;
  sets: Record<Team, number>;
  winner: Team | null;
  partials: Partial[];
}

export type Measure = (text: string, size: number) => number;

export type Item =
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string }
  /** `y` is the baseline. */
  | { kind: "text"; text: string; x: number; y: number; size: number; color: string; align: "left" | "center" | "right"; tracking: number }
  /**
   * The team's logo filling the disc, or its initials on a disc of its colour. A logo always
   * has a thin rim; initials only when `ring` (a dark colour, or a patterned background).
   */
  | { kind: "badge"; team: Team; cx: number; cy: number; d: number; color: string; initials: string; ink: string; initialsSize: number; ring: boolean; rim: "light" | "gold" };

/** What goes behind the texts; backdrop-paint.ts paints it. */
export interface Backdrop {
  pattern: Pattern;
  /** Almost black, under everything. */
  base: string;
  /** Our team's colour, made dark and quiet, for the veins and the key. */
  vein: string;
  /** Dark band behind the texts, from `top` to `bottom`, fading out over `feather` pixels. */
  veil: { top: number; bottom: number; feather: number; alpha: number } | null;
  /** Width of the gold bands on both sides ("Fasce oro"), else 0. */
  band: number;
  /** The round key ("Greca"), around the score. */
  medallion: { cx: number; cy: number; r: number } | null;
}

export interface Layout {
  format: Format;
  width: number;
  height: number;
  background: string;
  backdrop: Backdrop;
  items: Item[];
}

const SKIP = new Set(["il", "lo", "la", "i", "gli", "le", "l", "un", "una", "uno", "di", "da", "del", "della", "dello", "dei", "degli", "delle", "e", "ed", "the", "of"]);

/** Up to two letters for the disc of a team without a logo: articles and prepositions do not count. */
export function initials(name: string): string {
  const words = name.normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const main = words.filter((w) => !SKIP.has(w.toLocaleLowerCase("it")));
  const use = main.length ? main : words;
  if (!use.length) return "?";
  return use
    .slice(0, 2)
    .map((w) => [...w][0]!.toLocaleUpperCase("it"))
    .join("");
}

/** Day of the first point, or of the match when no point has a time. */
function matchDay(match: Match, events: MatchEvent[]): number {
  return events.find((e) => e.t !== null)?.t ?? match.setTimes?.[0]?.start ?? match.createdAt;
}

export function resultData(match: Match, events: MatchEvent[]): ResultData {
  const { state } = replay(match, events);
  const team = (t: Team) => ({ name: match[t].name, color: match[t].color, initials: initials(match[t].name) });
  return {
    date: new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: match.timeZone })
      .format(matchDay(match, events))
      .toLocaleUpperCase("it"),
    us: match.us,
    teams: { home: team("home"), guest: team("guest") },
    sets: { ...state.setsWon },
    winner: state.winner,
    partials: state.sets.map((s, i) => ({
      label: `${i + 1}°`,
      home: s.home,
      guest: s.guest,
      winner: s.home > s.guest ? "home" : s.guest > s.home ? "guest" : null,
    })),
  };
}

/** The pictures with another colour for one team, as chosen on this device; the match stays as it is. */
export function withTeamColor(data: ResultData, team: Team, color: string | null): ResultData {
  if (!color) return data;
  return { ...data, teams: { ...data.teams, [team]: { ...data.teams[team], color } } };
}

/** Partials as written in the league group: home first. */
export const partialTexts = (data: ResultData): string[] => data.partials.map((p) => `${p.home}-${p.guest}`);

interface Spec {
  top: number;
  bottom: number;
  date: number;
  gapDate: number;
  badge: number;
  gapBadge: number;
  barW: number;
  bar: number;
  gapBar: number;
  name: number;
  nameMax: number;
  gapName: number;
  score: number;
  gapScore: number;
  partial: number;
  pitch: number;
  partialX: number;
}

/** Sizes before fitting; the whole block shrinks evenly when a long match does not fit. */
const SPECS: Record<Format, Spec> = {
  story: {
    top: STORY_SAFE.top + 50, bottom: STORY_SAFE.bottom - 50,
    date: 46, gapDate: 76, badge: 270, gapBadge: 54, barW: 84, bar: 10, gapBar: 24,
    name: 66, nameMax: 420, gapName: 76, score: 330, gapScore: 84, partial: 72, pitch: 96, partialX: 270,
  },
  post: {
    top: 84, bottom: 1350 - 84,
    date: 40, gapDate: 58, badge: 226, gapBadge: 44, barW: 72, bar: 9, gapBar: 20,
    name: 58, nameMax: 420, gapName: 58, score: 270, gapScore: 64, partial: 58, pitch: 76, partialX: 270,
  },
};

const COLUMN: Record<Team, number> = { home: 270, guest: 810 };
const MIDDLE = 540;
/** Gold bands of "Fasce oro", and the gap the names keep from them. */
const BAND = 64;
const BAND_GAP = 22;

/** One line if it fits, else two lines split at a space; never cut, only smaller. */
function fitName(name: string, size: number, maxW: number, measure: Measure): { size: number; lines: string[] } {
  const text = name.trim().toLocaleUpperCase("it") || "?";
  const width = measure(text, size);
  if (width <= maxW) return { size, lines: [text] };
  const one = { size: (size * maxW) / width, lines: [text] };
  const words = text.split(/\s+/);
  if (words.length < 2 || one.size >= size * 0.85) return one;
  let best: { size: number; lines: string[] } = one;
  for (let i = 1; i < words.length; i += 1) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const widest = Math.max(...lines.map((l) => measure(l, size)));
    const fit = Math.min(size, (size * maxW) / widest);
    if (fit > best.size) best = { size: fit, lines };
  }
  return best;
}

/** Both names at the same size, so neither team looks bigger than the other. */
function fitNames(data: ResultData, spec: Spec, measure: Measure): { size: number; lines: Record<Team, string[]> } {
  const home = fitName(data.teams.home.name, spec.name, spec.nameMax, measure);
  const guest = fitName(data.teams.guest.name, spec.name, spec.nameMax, measure);
  return { size: Math.min(home.size, guest.size), lines: { home: home.lines, guest: guest.lines } };
}

export function layoutResult(data: ResultData, format: Format, measure: Measure, pattern: Pattern = "nero"): Layout {
  const band = pattern === "fasce" ? BAND : 0;
  const plain = pattern === "nero";
  const vein = veinColor(data.teams[data.us ?? "home"].color);
  const ground = plain ? BACKGROUND : baseColor(vein);
  // On the patterns the dim greys are solid, so the veins do not show through the numbers.
  const dim = plain ? DIM : mix(ground, "#ffffff", pattern === "foto" ? 0.45 : 0.34);
  const label = plain ? LABEL : mix(ground, "#ffffff", 0.5);
  const base = SPECS[format];
  const spec = band ? { ...base, nameMax: Math.min(base.nameMax, 2 * (COLUMN.home - band - BAND_GAP)) } : base;
  const { width, height } = FORMATS[format];
  const names = fitNames(data, spec, measure);
  const nameLines = Math.max(names.lines.home.length, names.lines.guest.length);
  const rows = data.partials.length;

  const nameBlock = names.size * CAP + (nameLines - 1) * names.size * LINE;
  const partialBlock = rows ? spec.partial * CAP + (rows - 1) * spec.pitch : 0;
  const natural =
    spec.date * CAP + spec.gapDate + spec.badge + spec.gapBadge + spec.bar + spec.gapBar + nameBlock + spec.gapName + spec.score * CAP +
    (rows ? spec.gapScore + partialBlock : 0);
  const room = spec.bottom - spec.top;
  const k = Math.min(1, room / natural);
  let y = spec.top + (room - natural * k) / 2;

  const items: Item[] = [];
  const text = (t: string, x: number, base: number, size: number, color: string, tracking = 0): void => {
    items.push({ kind: "text", text: t, x, y: base, size, color, align: "center", tracking });
  };
  const teams: Team[] = ["home", "guest"];
  const tone = (team: Team, winner: Team | null): string => (winner && winner !== team ? dim : INK);

  // Date, in the accent of the video graphics; gold on the patterns.
  const date = spec.date * k;
  text(data.date, MIDDLE, y + date * CAP, date, plain ? ACCENT : GOLD.text, date * 0.1);
  y += date * CAP + spec.gapDate * k;

  // Logos or initials, same disc for both teams.
  const d = spec.badge * k;
  for (const team of teams) {
    const { color, initials: letters } = data.teams[team];
    items.push({
      kind: "badge", team, cx: COLUMN[team], cy: y + d / 2, d, color, initials: letters, ink: textOn(color),
      initialsSize: d * (letters.length > 1 ? 0.4 : 0.5),
      // A dark team colour would vanish into the background: a faint ring keeps the disc visible.
      // On the patterns every disc gets a thin gold rim, like the details of a kit.
      ring: !plain || contrast(color, BACKGROUND) < 2,
      rim: plain ? "light" : "gold",
    });
  }
  y += d + spec.gapBadge * k;

  // A short bar in the team colour, as next to the names in the video; lighter if it would vanish.
  for (const team of teams) {
    const { color } = data.teams[team];
    const bar = contrast(color, ground) < 1.8 ? mix(color, "#ffffff", 0.4) : color;
    items.push({ kind: "rect", x: COLUMN[team] - (spec.barW * k) / 2, y, w: spec.barW * k, h: spec.bar * k, color: bar });
  }
  y += (spec.bar + spec.gapBar) * k;

  const nameSize = names.size * k;
  for (const team of teams) {
    names.lines[team].forEach((line, i) => text(line, COLUMN[team], y + nameSize * CAP + i * nameSize * LINE, nameSize, INK));
  }
  y += nameBlock * k + spec.gapName * k;

  // Sets won: the loser's number is dimmed, so the winner shows at a glance.
  const score = spec.score * k;
  const scoreMiddle = y + (score * CAP) / 2;
  for (const team of teams) text(String(data.sets[team]), COLUMN[team], y + score * CAP, score, tone(team, data.winner));
  const dashW = score * 0.16;
  const dashH = score * 0.045;
  items.push({ kind: "rect", x: MIDDLE - dashW / 2, y: y + (score * CAP) / 2 - dashH / 2, w: dashW, h: dashH, color: dim });
  y += score * CAP;

  // Partials: home under home, guest under guest, set number in the middle.
  if (rows) {
    y += spec.gapScore * k;
    const size = spec.partial * k;
    const small = size * 0.56;
    data.partials.forEach((p, i) => {
      const base = y + size * CAP + i * spec.pitch * k;
      text(String(p.home), MIDDLE - spec.partialX, base, size, tone("home", p.winner));
      text(String(p.guest), MIDDLE + spec.partialX, base, size, tone("guest", p.winner));
      text(p.label, MIDDLE, base - (size * CAP - small * CAP) / 2, small, label);
    });
  }

  const backdrop = backdropFor(pattern, vein, ground, items, width, scoreMiddle, band);
  return { format, width, height, background: backdrop.base, backdrop, items };
}

/** Top and bottom of what an item paints. */
export function extent(item: Item): [number, number] {
  if (item.kind === "rect") return [item.y, item.y + item.h];
  if (item.kind === "badge") return [item.cy - item.d / 2, item.cy + item.d / 2];
  return [item.y - item.size * CAP * 1.07, item.y + item.size * 0.05];
}

function backdropFor(pattern: Pattern, vein: string, base: string, items: Item[], width: number, scoreMiddle: number, band: number): Backdrop {
  if (pattern === "nero") return { pattern, base, vein, veil: null, band: 0, medallion: null };
  const tops = items.map((i) => extent(i)[0]);
  const bottoms = items.map((i) => extent(i)[1]);
  const veil = { top: Math.min(...tops) - 40, bottom: Math.max(...bottoms) + 40, feather: 170, alpha: pattern === "foto" ? 0.5 : 0.56 };
  return {
    pattern,
    base,
    vein,
    veil,
    band,
    medallion: pattern === "greca" ? { cx: MIDDLE, cy: scoreMiddle, r: width * 0.47 } : null,
  };
}
