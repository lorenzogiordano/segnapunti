import { fileName, replay, type Match, type MatchEvent, type Team } from "@segnapunti/engine";
import { DEFAULT_PATTERN, type Pattern } from "./backdrop";
import { goldGradient, paintBackdrop } from "./backdrop-paint";
import { cropSource, type Crop } from "./crop";
import { getLogo, getLook, getPhoto, type Look } from "./logos";
import { FONT, FORMATS, layoutResult, resultData, withTeamColor, type Format, type Item, type Layout, type ResultData } from "./result-layout";

/** Paints the result pictures (result-layout.ts says what goes where) and turns them into PNG files. */

export interface ResultImage {
  format: Format;
  file: File;
  url: string;
}

let fontReady: Promise<void> | null = null;

/** Barlow Condensed 800 ships with the app (public/fonts, OFL licence): no network needed. */
export function loadFont(): Promise<void> {
  fontReady ??= (async () => {
    try {
      const face = new FontFace("Barlow Condensed", `url("${import.meta.env.BASE_URL}fonts/barlow-condensed-latin-800-normal.woff2") format("woff2")`, {
        weight: "800",
      });
      document.fonts.add(face);
      await face.load();
      await document.fonts.load(`800 64px ${FONT}`);
    } catch {
      // A narrow system font stands in: the pictures still come out.
    }
  })();
  return fontReady;
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface LogoImage {
  img: HTMLImageElement;
  crop: Crop;
}

async function teamLogo(name: string): Promise<LogoImage | null> {
  try {
    const logo = await getLogo(name);
    const img = logo ? await loadImage(logo.src) : null;
    return img && logo ? { img, crop: logo.crop } : null;
  } catch {
    return null;
  }
}

function measurer(): (text: string, size: number) => number {
  const ctx = document.createElement("canvas").getContext("2d")!;
  return (text, size) => {
    ctx.font = `800 ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
}

function paintText(ctx: CanvasRenderingContext2D, item: Extract<Item, { kind: "text" }>): void {
  ctx.font = `800 ${item.size}px ${FONT}`;
  ctx.fillStyle = item.color;
  ctx.textBaseline = "alphabetic";
  if (!item.tracking) {
    ctx.textAlign = item.align;
    ctx.fillText(item.text, item.x, item.y);
    return;
  }
  // Spaced capitals, one letter at a time: letterSpacing is not in every WebKit.
  const chars = [...item.text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + item.tracking * (chars.length - 1);
  let x = item.align === "center" ? item.x - total / 2 : item.align === "right" ? item.x - total : item.x;
  ctx.textAlign = "left";
  chars.forEach((c, i) => {
    ctx.fillText(c, x, item.y);
    x += widths[i]! + item.tracking;
  });
}

function paintBadge(ctx: CanvasRenderingContext2D, item: Extract<Item, { kind: "badge" }>, logo: LogoImage | null): void {
  const { cx, cy, d } = item;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = logo ? "#ffffff" : item.color;
  ctx.fill();
  if (logo) {
    // The logo fills the disc, cut as chosen in the editor; white shows through clear parts.
    ctx.clip();
    const { sx, sy, side } = cropSource(logo.crop, logo.img.naturalWidth, logo.img.naturalHeight);
    ctx.drawImage(logo.img, sx, sy, side, side, cx - d / 2, cy - d / 2, d, d);
  }
  ctx.restore();
  if (logo || item.ring) {
    // A thin rim just outside the disc: gold on the patterns, faint white on black.
    const width = Math.max(2, d * (item.rim === "gold" ? 0.016 : 0.012));
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2 + width * 0.3, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = item.rim === "gold" ? goldGradient(ctx, cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2) : "rgba(255, 255, 255, 0.28)";
    ctx.stroke();
  }
  if (logo) return;
  ctx.font = `800 ${item.initialsSize}px ${FONT}`;
  ctx.fillStyle = item.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(item.initials, cx, cy + (item.initialsSize * 0.7) / 2);
}

export function paint(layout: Layout, logos: Record<Team, LogoImage | null>, photo: HTMLImageElement | null = null): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  paintBackdrop(ctx, layout.backdrop, layout.width, layout.height, 1, photo);
  for (const item of layout.items) {
    if (item.kind === "rect") {
      ctx.fillStyle = item.color;
      ctx.fillRect(item.x, item.y, item.w, item.h);
    } else if (item.kind === "text") {
      // On patterns and photos a soft dark halo keeps every number clean against what is behind it.
      if (layout.backdrop.pattern !== "nero") {
        ctx.shadowColor = layout.backdrop.pattern === "foto" ? "rgba(0, 0, 0, 0.75)" : "rgba(0, 0, 0, 0.5)";
        ctx.shadowBlur = Math.max(6, item.size * 0.14);
      }
      paintText(ctx, item);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    } else {
      paintBadge(ctx, item, logos[item.team]);
    }
  }
  return canvas;
}

function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("immagine non creata"))), "image/png"),
  );
}

/** Our team: the background and its colour are remembered under its name. */
export const ourTeam = (match: Match): Team => match.us ?? "home";

/** The background chosen for our team on this device, with its photo when it is "Foto". */
export async function lookOf(match: Match): Promise<{ look: Look; photo: HTMLImageElement | null }> {
  const name = match[ourTeam(match)].name;
  const look = await getLook(name);
  if (look.pattern !== "foto") return { look, photo: null };
  const src = await getPhoto(name);
  const photo = src ? await loadImage(src) : null;
  // A chosen photo that is gone: the default background rather than an empty one.
  return { look: photo ? look : { ...look, pattern: DEFAULT_PATTERN }, photo };
}

/** The pictures' data with our team in the colour chosen for the pictures. */
export const pictureData = (match: Match, events: MatchEvent[], look: Look): ResultData =>
  withTeamColor(resultData(match, events), ourTeam(match), look.color);

/** A small preview of one background, for the "Sfondo" buttons: what the 9:16 would have behind the texts. */
export function paintThumb(canvas: HTMLCanvasElement, data: ResultData, pattern: Pattern, photo: HTMLImageElement | null): void {
  const layout = layoutResult(data, "story", measurer(), pattern);
  const scale = canvas.width / layout.width;
  canvas.height = Math.round(layout.height * scale);
  paintBackdrop(canvas.getContext("2d")!, layout.backdrop, layout.width, layout.height, scale, photo);
}

/** The two pictures of a match, 9:16 for stories and 4:5 for posts, named like the match file. */
export async function makeImages(match: Match, events: MatchEvent[]): Promise<ResultImage[]> {
  await loadFont();
  const { look, photo } = await lookOf(match);
  const data = pictureData(match, events, look);
  const logos = { home: await teamLogo(match.home.name), guest: await teamLogo(match.guest.name) };
  const measure = measurer();
  const base = fileName(match, replay(match, events).state);
  const images: ResultImage[] = [];
  for (const format of ["story", "post"] as Format[]) {
    const blob = await png(paint(layoutResult(data, format, measure, look.pattern), logos, photo));
    const file = new File([blob], `${base} ${FORMATS[format].label}.png`, { type: "image/png" });
    images.push({ format, file, url: URL.createObjectURL(file) });
  }
  return images;
}

export const dropImages = (images: ResultImage[] | null): void => images?.forEach((i) => URL.revokeObjectURL(i.url));

/** Two framed previews; the pictures arrive later in the img tags. */
export function previewsHtml(images: ResultImage[] | null, big = false): string {
  const src = (format: Format): string => {
    const url = images?.find((i) => i.format === format)?.url;
    return url ? `src="${url}"` : "";
  };
  return `<div class="ig-previews${big ? " big" : ""}">
    <img class="ig story" data-format="story" alt="Risultato 9:16" ${src("story")} />
    <img class="ig post" data-format="post" alt="Risultato 4:5" ${src("post")} />
  </div>`;
}

/** Puts finished pictures into previews already on screen. */
export function fillPreviews(root: HTMLElement, images: ResultImage[]): void {
  for (const image of images) {
    const img = root.querySelector<HTMLImageElement>(`.ig-previews img[data-format="${image.format}"]`);
    if (img) img.src = image.url;
  }
}
