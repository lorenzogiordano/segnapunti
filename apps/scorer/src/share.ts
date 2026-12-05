import { exportMatch, fileName, replay, resultText, type Match, type MatchEvent } from "@segnapunti/engine";
import { native } from "./native";
import { toast } from "./util";

const cancelled = (e: unknown): boolean => e instanceof DOMException && e.name === "AbortError";

export async function shareResult(match: Match, events: MatchEvent[]): Promise<void> {
  const text = resultText(match, replay(match, events).state);
  if (native) return void (await native.postMessage({ action: "share", text }));
  try {
    if (navigator.share) return await navigator.share({ text });
  } catch (e) {
    if (cancelled(e)) return;
  }
  await navigator.clipboard?.writeText(text);
  toast(`Copiato: ${text}`);
}

/** Tells the truth about the copy: a failed one must not look like a success. */
export async function copyLink(url: string): Promise<void> {
  try {
    if (native) await native.postMessage({ action: "copy", text: url });
    else await navigator.clipboard.writeText(url);
    toast("Link copiato");
  } catch {
    toast("Non riesco a copiare: tieni premuto sul link qui sopra");
  }
}

export async function shareLink(text: string, url: string): Promise<void> {
  if (native) return void (await native.postMessage({ action: "share", text, url }));
  try {
    if (navigator.share) return await navigator.share({ text, url });
  } catch (e) {
    if (cancelled(e)) return;
  }
  await copyLink(url);
}

function save(file: File): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function download(file: File): void {
  save(file);
  toast(`Salvato: ${file.name}`);
}

const pngProbe = (): File => new File([new Uint8Array(8)], "prova.png", { type: "image/png" });

/** True where pictures can go to the share sheet; elsewhere the button downloads them. */
export function canShareImages(): boolean {
  if (native) return true;
  try {
    return Boolean(navigator.canShare?.({ files: [pngProbe()] }));
  } catch {
    return false;
  }
}

function base64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Called straight from a tap, with the files already made: browsers allow sharing only
 * right after a touch, so nothing slow may run before navigator.share.
 */
export async function shareImages(files: File[]): Promise<void> {
  if (native) {
    try {
      const images = await Promise.all(files.map(async (f) => ({ name: f.name, data: await base64(f) })));
      await native.postMessage({ action: "shareImages", images });
    } catch {
      toast("Non riesco ad aprire la condivisione delle immagini");
    }
    return;
  }
  if (navigator.canShare?.({ files })) {
    try {
      return await navigator.share({ files });
    } catch (e) {
      if (cancelled(e)) return;
    }
  }
  files.forEach(save);
  toast(files.length === 1 ? `Salvata: ${files[0]!.name}` : `Salvate ${files.length} immagini`);
}

/** Android refuses to share .json files, so a plain text copy of the same content is the fallback. */
export async function exportFile(match: Match, events: MatchEvent[]): Promise<void> {
  const name = fileName(match, replay(match, events).state);
  const body = JSON.stringify(exportMatch(match, events));
  if (native) return void (await native.postMessage({ action: "shareFile", name: `${name}.json`, text: body }));
  const json = new File([body], `${name}.json`, { type: "application/json" });
  const text = new File([body], `${name}.partita.txt`, { type: "text/plain" });
  for (const file of [json, text]) {
    if (!navigator.canShare?.({ files: [file] })) continue;
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if (cancelled(e)) return;
    }
  }
  download(json);
}
