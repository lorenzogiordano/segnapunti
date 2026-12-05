import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("../../../packages/engine/test/fixtures/partita-2026-11-02.json", import.meta.url));
const GREEN = "#00a000";

const half = (page: Page, team: "home" | "guest") => page.locator(`[data-team=${team}]`);

async function tap(page: Page, team: "home" | "guest", times = 1): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await half(page, team).click({ position: { x: 200, y: 300 } });
    await page.clock.fastForward(2100);
  }
}

/** Width and height written in the PNG header. */
function pngSize(bytes: Uint8Array): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect([...bytes.subarray(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
  return [view.getUint32(16), view.getUint32(20)];
}

/** Records what the page shares instead of opening a real share sheet. */
async function fakeShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as Window & { shared?: { name: string; type: string; bytes: number[] }[] };
    w.shared = [];
    navigator.canShare = () => true;
    navigator.share = async (data?: ShareData) => {
      for (const file of data?.files ?? []) {
        w.shared!.push({ name: file.name, type: file.type, bytes: [...new Uint8Array(await file.arrayBuffer())] });
      }
    };
  });
}

/** A plain green square, standing in for a team logo. */
async function greenLogo(page: Page): Promise<Buffer> {
  const url = await page.evaluate((color) => {
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 200, 200);
    return c.toDataURL("image/png");
  }, GREEN);
  return Buffer.from(url.split(",")[1]!, "base64");
}

/** True if the 9:16 preview has logo-green pixels in the home column. */
async function homeLogoShown(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('.ig-previews img[data-format="story"]')!;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const column = ctx.getImageData(270, 250, 1, 900).data;
    for (let i = 0; i < column.length; i += 4) {
      if (column[i]! < 30 && column[i + 1]! > 130 && column[i + 1]! < 190 && column[i + 2]! < 30) return true;
    }
    return false;
  });
}

/** The pictures' font, shipped with the app, is really in use (not a system stand-in). */
const fontLoaded = (page: Page): Promise<boolean> =>
  page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Barlow Condensed" && f.status === "loaded"));

async function previewSizes(page: Page): Promise<[number, number][]> {
  const story = page.locator('.ig-previews img[data-format="story"]');
  await expect(story).toHaveAttribute("src", /^blob:/);
  return page.evaluate(async () =>
    Promise.all(
      [...document.querySelectorAll<HTMLImageElement>(".ig-previews img")].map(async (img) => {
        await img.decode();
        return [img.naturalWidth, img.naturalHeight] as [number, number];
      }),
    ),
  );
}

async function openImagesOfFixture(page: Page): Promise<void> {
  await page.goto("./");
  await page.locator("#import").setInputFiles(FIXTURE);
  await page.locator(".matches li", { hasText: "3–2" }).locator("a").click();
  await page.getByRole("link", { name: "Immagini per Instagram" }).click();
  await expect(page.getByRole("heading", { name: "Immagini per Instagram" })).toBeVisible();
}

test("a fine partita le due immagini sono già pronte e si condividono insieme", async ({ page }) => {
  await fakeShare(page);
  await page.clock.install();
  await page.goto("./");
  await page.getByRole("link", { name: "Nuova partita" }).click();
  await page.getByRole("button", { name: "Inizia" }).click();
  await tap(page, "guest", 75);
  await expect(page.locator(".card")).toContainText("PARTITA FINITA");
  expect(await previewSizes(page)).toEqual([[1080, 1920], [1080, 1350]]);

  await page.getByRole("button", { name: "Condividi immagini" }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { shared?: unknown[] }).shared!.length)).toBe(2);
  const shared = await page.evaluate(() => (window as Window & { shared?: { name: string; type: string; bytes: number[] }[] }).shared!);
  expect(shared.map((f) => f.type)).toEqual(["image/png", "image/png"]);
  expect(shared[0]!.name).toMatch(/ Casa - Ospiti 0-3 9x16\.png$/);
  expect(shared[1]!.name).toMatch(/ Casa - Ospiti 0-3 4x5\.png$/);
  expect(shared.map((f) => pngSize(new Uint8Array(f.bytes)))).toEqual([[1080, 1920], [1080, 1350]]);

  // From the end card to the logos and the background.
  await page.getByRole("link", { name: "Loghi e sfondo" }).click();
  await expect(page.locator(".logo-row")).toHaveCount(2);
  await expect(page.locator(".logo-row").first()).toContainText("Casa");
});

test("una partita vecchia rifà le immagini dal report; senza condivisione di file si scaricano", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined });
  });
  await openImagesOfFixture(page);
  expect(await previewSizes(page)).toEqual([[1080, 1920], [1080, 1350]]);
  expect(await fontLoaded(page)).toBe(true);
  const button = page.getByRole("button", { name: "Scarica immagini" });
  await expect(button).toBeEnabled();
  const downloads: Promise<import("@playwright/test").Download>[] = [];
  page.on("download", (d) => downloads.push(Promise.resolve(d)));
  await button.click();
  await expect.poll(() => downloads.length).toBe(2);
  const files = await Promise.all(downloads);
  expect(files.map((d) => d.suggestedFilename())).toEqual([
    "2026-11-02 Casa - Ospite 3-2 9x16.png",
    "2026-11-02 Casa - Ospite 3-2 4x5.png",
  ]);
  const sizes = await Promise.all(files.map(async (d) => pngSize(readFileSync((await d.path())!))));
  expect(sizes).toEqual([[1080, 1920], [1080, 1350]]);
});

test("il logo si sceglie una volta, resta sul dispositivo e torna con lo stesso nome", async ({ page }) => {
  await page.goto("./");
  const logo = await greenLogo(page);
  await page.getByRole("link", { name: "Nuova partita" }).click();
  await page.locator('[data-logo="home"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await page.getByRole("button", { name: "Usa" }).click();
  await expect(page.locator('[data-thumb="home"] img')).toBeVisible();
  await page.getByRole("button", { name: "Inizia" }).click();
  await expect(half(page, "home").locator(".pts")).toHaveText("0");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Torna alle partite" }).click();
  await expect(page.getByRole("heading", { name: "Segnapunti" })).toBeVisible();

  // A new match: the same name, typed differently, brings the logo back by itself.
  await page.goto("./#/nuova");
  await page.getByLabel("Squadra ospite").fill("  casa ");
  await expect(page.locator('[data-thumb="guest"] img')).toBeVisible();
  await page.getByLabel("Squadra ospite").fill("Altra squadra");
  await expect(page.locator('[data-thumb="guest"] img')).toHaveCount(0);
  await expect(page.locator('[data-thumb="guest"] .logo-thumb')).toHaveText("AS");

  // An old match with the same home name gets the logo in its pictures; it can be taken away.
  await openImagesOfFixture(page);
  await expect(page.locator('.logo-row[data-team="home"] img')).toBeVisible();
  await previewSizes(page);
  expect(await homeLogoShown(page)).toBe(true);
  await page.getByRole("button", { name: "Togli logo" }).click();
  await expect(page.locator('.logo-row[data-team="home"] .logo-thumb')).toHaveText("C");
  await previewSizes(page);
  expect(await homeLogoShown(page)).toBe(false);

  // And chosen again from the pictures screen.
  await page.locator('[data-pick="home"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await page.getByRole("button", { name: "Usa" }).click();
  await expect(page.getByRole("button", { name: "Togli logo" })).toBeVisible();
  await previewSizes(page);
  expect(await homeLogoShown(page)).toBe(true);
});

/** A wide logo, 2:1: green on the left half, blue on the right. */
async function wideLogo(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#00a000";
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = "#0000c0";
    ctx.fillRect(200, 0, 200, 200);
    return c.toDataURL("image/png");
  });
  return Buffer.from(url.split(",")[1]!, "base64");
}

/**
 * Where the home logo shows in the 9:16 preview: how far its green and blue pixels reach along
 * the column of the badge and along the row through its middle, and the colour in the middle.
 */
async function homeBadge(page: Page): Promise<{ tall: number; wide: number; middle: "green" | "blue" | "other" }> {
  const story = page.locator('.ig-previews img[data-format="story"]');
  await expect(story).toHaveAttribute("src", /^blob:/);
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('.ig-previews img[data-format="story"]')!;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const kind = (d: Uint8ClampedArray, i: number): "green" | "blue" | "other" =>
      d[i]! < 40 && d[i + 1]! > 130 && d[i + 2]! < 40 ? "green" : d[i]! < 40 && d[i + 1]! < 40 && d[i + 2]! > 150 ? "blue" : "other";
    const column = ctx.getImageData(270, 0, 1, c.height).data;
    const ys: number[] = [];
    for (let y = 0; y < c.height; y += 1) if (kind(column, y * 4) !== "other") ys.push(y);
    if (!ys.length) return { tall: 0, wide: 0, middle: "other" as const };
    const cy = Math.round((ys[0]! + ys[ys.length - 1]!) / 2);
    const row = ctx.getImageData(0, cy, 540, 1).data;
    const xs: number[] = [];
    for (let x = 0; x < 540; x += 1) if (kind(row, x * 4) !== "other") xs.push(x);
    return { tall: ys[ys.length - 1]! - ys[0]!, wide: xs[xs.length - 1]! - xs[0]!, middle: kind(row, 270 * 4) };
  });
}

const stageCrop = async (page: Page): Promise<{ zoom: number; cx: number; cy: number }> => {
  const stage = page.locator(".crop-stage");
  return {
    zoom: Number(await stage.getAttribute("data-zoom")),
    cx: Number(await stage.getAttribute("data-cx")),
    cy: Number(await stage.getAttribute("data-cy")),
  };
};

/** Two fingers on the stage moving apart, as pointer events: what an iPad sends for a pinch. */
async function pinchOut(page: Page): Promise<void> {
  await page.locator(".crop-stage").evaluate((stage) => {
    const box = stage.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const send = (type: string, pointerId: number, dx: number): void => {
      stage.dispatchEvent(
        new PointerEvent(type, { pointerId, pointerType: "touch", isPrimary: pointerId === 11, clientX: x + dx, clientY: y, bubbles: true, cancelable: true }),
      );
    };
    send("pointerdown", 11, -40);
    send("pointerdown", 12, 40);
    for (let step = 1; step <= 5; step += 1) send("pointermove", 12, 40 + step * 16);
    send("pointerup", 12, 120);
    send("pointerup", 11, -40);
  });
}

test("un logo rettangolare si ritaglia a cerchio: si sposta, si ingrandisce e si riapre con «Modifica logo»", async ({ page }) => {
  await openImagesOfFixture(page);
  const logo = await wideLogo(page);
  await page.locator('[data-pick="home"]').setInputFiles({ name: "largo.png", mimeType: "image/png", buffer: logo });
  const editor = page.getByRole("dialog", { name: "Ritaglia il logo" });
  await expect(editor).toBeVisible();
  // It starts centred and filling the circle.
  expect(await stageCrop(page)).toEqual({ zoom: 1, cx: 0.5, cy: 0.5 });

  // Dragged to the right: the green left half comes to the middle.
  const box = (await page.locator(".crop-stage").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  const dragged = await stageCrop(page);
  expect(dragged.cx).toBeLessThan(0.5);
  expect(dragged.cy).toBe(0.5); // nothing more to show above or below at zoom 1
  expect(dragged.zoom).toBe(1);

  // Bigger with two fingers, with the wheel and with the slider; never smaller than the circle.
  await pinchOut(page);
  const pinched = await stageCrop(page);
  expect(pinched.zoom).toBeGreaterThan(1.5);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 2000);
  expect((await stageCrop(page)).zoom).toBe(1);
  await page.getByRole("slider", { name: "Zoom" }).fill("1.6");
  const chosen = await stageCrop(page);
  expect(chosen.zoom).toBeCloseTo(1.6, 2);
  await page.getByRole("button", { name: "Usa" }).click();
  await expect(editor).toHaveCount(0);

  // In the picture the logo fills the round badge: as tall as it is wide, green in the middle.
  await expect(page.getByRole("button", { name: "Modifica logo" })).toBeVisible();
  const badge = await homeBadge(page);
  expect(badge.middle).toBe("green");
  expect(badge.tall).toBeGreaterThan(150);
  expect(Math.abs(badge.tall - badge.wide)).toBeLessThan(6);

  // "Modifica logo" opens the same cut; "Annulla" changes nothing; it is still there after a reload.
  await page.getByRole("button", { name: "Modifica logo" }).click();
  await expect(editor).toBeVisible();
  expect(await stageCrop(page)).toEqual(chosen);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Annulla" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Modifica logo" }).click();
  expect(await stageCrop(page)).toEqual(chosen);
  await page.getByRole("button", { name: "Annulla" }).click();
});

test("un logo salvato prima del ritaglio si apre centrato e riempie il bollino", async ({ page }) => {
  await page.goto("./");
  const logo = await wideLogo(page);
  // The way logos were kept before: a bare data URL under the team name.
  await page.evaluate(async (data) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("segnapunti", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(`data:image/png;base64,${data}`, "logo:casa");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }, logo.toString("base64"));
  await openImagesOfFixture(page);
  await expect(page.locator('.logo-row[data-team="home"] img')).toBeVisible();
  const badge = await homeBadge(page);
  expect(badge.tall).toBeGreaterThan(150);
  expect(Math.abs(badge.tall - badge.wide)).toBeLessThan(6);
  await page.getByRole("button", { name: "Modifica logo" }).click();
  expect(await stageCrop(page)).toEqual({ zoom: 1, cx: 0.5, cy: 0.5 });
  await page.getByRole("button", { name: "Usa" }).click();
  await expect(page.getByRole("dialog", { name: "Ritaglia il logo" })).toHaveCount(0);
});

/** How much the top of the 9:16 preview varies: 0 on plain black, more with a pattern. */
async function topVariety(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('.ig-previews img[data-format="story"]')!;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(100, 20, 880, 160).data;
    let lo = 255;
    let hi = 0;
    for (let i = 0; i < d.length; i += 4) {
      lo = Math.min(lo, d[i + 1]!);
      hi = Math.max(hi, d[i + 1]!);
    }
    return hi - lo;
  });
}

test("lo sfondo e il colore scelti si ricordano per la nostra squadra", async ({ page }) => {
  await openImagesOfFixture(page);
  // Until one is chosen the background is "Venature" (chosen on 5 Dec 2026).
  await expect(page.getByRole("radio", { name: "Venature" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Partita" })).toBeChecked();
  await previewSizes(page);
  await expect.poll(() => topVariety(page)).toBeGreaterThan(15);
  const before = await page.locator('.ig-previews img[data-format="story"]').getAttribute("src");

  await page.getByText("Nero", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Nero" })).toBeChecked();
  await expect(page.locator('.ig-previews img[data-format="story"]')).not.toHaveAttribute("src", before!);
  await expect.poll(() => topVariety(page)).toBeLessThan(3);
  await page.getByText("Venature", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Venature" })).toBeChecked();
  await expect.poll(() => topVariety(page)).toBeGreaterThan(15);
  const veins = await page.locator('.ig-previews img[data-format="story"]').getAttribute("src");
  await page.getByText("Petrolio", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Petrolio" })).toBeChecked();
  await expect(page.locator('.ig-previews img[data-format="story"]')).not.toHaveAttribute("src", veins!);
  await expect(page.locator("#share-images")).toBeEnabled();

  // Another visit: the same choices, and the pictures already with the veins.
  await page.reload();
  await expect(page.getByRole("radio", { name: "Venature" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Petrolio" })).toBeChecked();
  expect(await previewSizes(page)).toEqual([[1080, 1920], [1080, 1350]]);
  expect(await topVariety(page)).toBeGreaterThan(15);

  // A photo of one's own: chosen with "Carica immagine", it becomes the background.
  const photo = await wideLogo(page);
  await page.locator("#photo").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByRole("radio", { name: "Foto" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Togli immagine" })).toBeVisible();
  await previewSizes(page);
  await page.getByRole("button", { name: "Togli immagine" }).click();
  await expect(page.getByRole("radio", { name: "Venature" })).toBeChecked();
});

test.describe("senza internet", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "il service worker si prova su Chromium");

  test("le immagini escono anche offline, con il font dell'app", async ({ page, context }) => {
    await page.goto("./");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect(page.locator(".status.ok")).toBeVisible();
    await context.setOffline(true);
    await openImagesOfFixture(page);
    expect(await previewSizes(page)).toEqual([[1080, 1920], [1080, 1350]]);
    expect(await fontLoaded(page)).toBe(true);
  });
});
