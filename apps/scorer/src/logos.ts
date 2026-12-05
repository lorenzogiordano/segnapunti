import { DEFAULT_PATTERN, isHex, isPattern, type Pattern } from "./backdrop";
import { cropBox, startCrop, type Crop } from "./crop";
import { deleteValue, getValue, setValue } from "./db";
import { esc } from "./util";

/**
 * What this device remembers per team name, for the result pictures: the logo (the original
 * picture and how it is cut into the circle) and the background. A team's logo is chosen once
 * and comes back in every match with the same name. Nothing is uploaded.
 */

const norm = (name: string): string => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("it");
const key = (name: string): string => `logo:${norm(name)}`;

export interface Logo {
  /** The picture as chosen, made smaller: kept whole, so the cut can be changed later. */
  src: string;
  /** Its size in pixels; missing in logos saved before the cut existed. */
  w?: number;
  h?: number;
  crop: Crop;
}

/** Logos saved before the editor were a bare data URL: they start centred, filling the circle. */
function asLogo(value: unknown): Logo | undefined {
  if (typeof value === "string") return { src: value, crop: startCrop() };
  if (!value || typeof value !== "object") return undefined;
  const logo = value as Partial<Logo>;
  if (typeof logo.src !== "string") return undefined;
  return { src: logo.src, w: logo.w, h: logo.h, crop: { ...startCrop(), ...logo.crop } };
}

export const getLogo = async (name: string): Promise<Logo | undefined> => asLogo(await getValue<unknown>(key(name)));

export const saveLogo = (name: string, logo: Logo): Promise<void> => setValue(key(name), logo);

export const removeLogo = (name: string): Promise<void> => deleteValue(key(name));

const LONGEST_SIDE = 1200;

/** Opens a picture the user chose and makes it at most `longest` pixels on its long side. */
async function shrink(file: File, longest: number, keepClear: boolean): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // PNG keeps transparent logos transparent; a picture with no clear pixel is lighter as JPEG.
    let clear = false;
    if (keepClear) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length && !clear; i += 4) clear = pixels[i]! < 255;
    }
    const src = clear ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9);
    return { src, w: canvas.width, h: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Any picture the browser can open, made smaller, starting centred and filling the circle. */
export async function readLogo(file: File): Promise<Logo> {
  return { ...(await shrink(file, LONGEST_SIDE, true)), crop: startCrop() };
}

/** Small round preview of a logo as it is cut, or of the initials when there is none. */
export function logoThumb(logo: Logo | undefined, initials: string, color: string, ink: string): string {
  if (!logo) return `<span class="logo-thumb" style="background:${esc(color)};color:${ink}">${esc(initials)}</span>`;
  // Without its size (old logos) the cut is the starting one, which is what "cover" shows.
  const box = logo.w && logo.h ? cropBox(logo.crop, logo.w, logo.h) : null;
  const style = box
    ? ` style="left:${box.left.toFixed(2)}%;top:${box.top.toFixed(2)}%;width:${box.width.toFixed(2)}%;height:${box.height.toFixed(2)}%"`
    : "";
  return `<span class="logo-thumb has-logo"><img class="${box ? "cut" : "cover"}" src="${esc(logo.src)}" alt=""${style} /></span>`;
}

// ---------------------------------------------------------------------------------------------
// Background of the pictures, remembered for our team.

export interface Look {
  pattern: Pattern;
  /** Team colour for the pictures; null: the one of the match. */
  color: string | null;
}

const lookKey = (name: string): string => `sfondo:${norm(name)}`;
const photoKey = (name: string): string => `sfondo-foto:${norm(name)}`;

export async function getLook(name: string): Promise<Look> {
  const look = await getValue<Partial<Look>>(lookKey(name));
  return { pattern: isPattern(look?.pattern) ? look.pattern : DEFAULT_PATTERN, color: isHex(look?.color) ? look.color : null };
}

export const saveLook = (name: string, look: Look): Promise<void> => setValue(lookKey(name), look);

/** The picture chosen with "Carica immagine", as a data URL. */
export const getPhoto = (name: string): Promise<string | undefined> => getValue<string>(photoKey(name));

export const removePhoto = (name: string): Promise<void> => deleteValue(photoKey(name));

/** A photo for the background: big enough to fill a 1080×1920 picture, light enough to keep. */
export async function savePhoto(name: string, file: File): Promise<void> {
  await setValue(photoKey(name), (await shrink(file, 2000, false)).src);
}
