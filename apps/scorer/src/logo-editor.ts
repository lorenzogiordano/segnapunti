import { MAX_ZOOM, clampCrop, cropSide, panCrop, zoomCrop, type Crop } from "./crop";
import type { Logo } from "./logos";
import { toast } from "./util";

/**
 * The logo editor: the picture behind a round window, darker outside it. Drag with a finger or
 * the mouse to move it; pinch, the mouse wheel or the slider to zoom. "Usa" keeps the cut,
 * "Annulla" leaves everything as it was.
 */

/** Part of the square stage taken by the circle: the rest shows the picture, darkened. */
const WINDOW = 0.76;

export async function editLogo(logo: Logo): Promise<Logo | null> {
  const img = new Image();
  img.src = logo.src;
  try {
    await img.decode();
  } catch {
    toast("Non riesco ad aprire questa immagine: prova con un PNG o un JPG.");
    return null;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  let crop: Crop = clampCrop(logo.crop, w, h);

  const sheet = document.createElement("div");
  sheet.className = "sheet logo-editor";
  sheet.innerHTML = `
    <div class="sheet-box" role="dialog" aria-modal="true" aria-label="Ritaglia il logo">
      <h2>Ritaglia il logo</h2>
      <p class="hint">Trascina per spostarlo. Per ingrandire: due dita, la rotellina o il cursore.</p>
      <div class="crop-stage" data-crop><canvas></canvas></div>
      <label class="crop-zoom"><span>Zoom</span><input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="1" aria-label="Zoom" /></label>
      <div class="card-actions">
        <button class="btn" data-answer="no">Annulla</button>
        <button class="btn primary" data-answer="yes">Usa</button>
      </div>
    </div>`;
  document.body.append(sheet);
  const stage = sheet.querySelector<HTMLElement>(".crop-stage")!;
  const canvas = stage.querySelector("canvas")!;
  const slider = sheet.querySelector<HTMLInputElement>('input[type="range"]')!;
  const ctx = canvas.getContext("2d")!;

  /** Stage size in CSS pixels, and the circle's diameter. */
  const size = (): { side: number; view: number } => {
    const side = stage.clientWidth || 300;
    return { side, view: side * WINDOW };
  };

  const draw = (): void => {
    const { side, view } = size();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const px = Math.round(side * dpr);
    if (canvas.width !== px) canvas.width = canvas.height = px;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = side / 2;
    const r = view / 2;
    const scale = view / cropSide(w, h, crop.zoom); // screen pixels per picture pixel
    ctx.fillStyle = "#0b0c0e";
    ctx.fillRect(0, 0, side, side);
    // White under the circle, as in the pictures: clear logos look the same here.
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, c - crop.cx * w * scale, c - crop.cy * h * scale, w * scale, h * scale);
    // Darker outside the circle.
    ctx.beginPath();
    ctx.rect(0, 0, side, side);
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 9, 11, 0.66)";
    ctx.fill("evenodd");
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.stroke();
    slider.value = String(crop.zoom);
    // Read by the browser tests, and handy when checking by hand.
    stage.dataset.zoom = crop.zoom.toFixed(3);
    stage.dataset.cx = crop.cx.toFixed(4);
    stage.dataset.cy = crop.cy.toFixed(4);
  };

  // Where a pointer is, in CSS pixels from the centre of the circle.
  const at = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const box = stage.getBoundingClientRect();
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
  };

  // One finger moves; two fingers zoom around their middle and move with it.
  const pointers = new Map<number, { x: number; y: number }>();
  const pair = (): [{ x: number; y: number }, { x: number; y: number }] | null => {
    const list = [...pointers.values()];
    return list.length >= 2 ? [list[0]!, list[1]!] : null;
  };
  stage.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // Pointers made up by a test cannot be captured: the moves still arrive on the stage.
    }
    pointers.set(e.pointerId, at(e));
  });
  stage.addEventListener("pointermove", (e) => {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    e.preventDefault();
    const { view } = size();
    const twoBefore = pair();
    const now = at(e);
    pointers.set(e.pointerId, now);
    const twoNow = pair();
    if (twoBefore && twoNow) {
      const mid = (p: typeof twoNow) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
      const dist = (p: typeof twoNow) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const m0 = mid(twoBefore);
      const m1 = mid(twoNow);
      const ratio = dist(twoBefore) > 0 ? dist(twoNow) / dist(twoBefore) : 1;
      crop = zoomCrop(crop, w, h, crop.zoom * ratio, m0.x, m0.y, view);
      crop = panCrop(crop, w, h, m1.x - m0.x, m1.y - m0.y, view);
    } else {
      crop = panCrop(crop, w, h, now.x - before.x, now.y - before.y, view);
    }
    draw();
  });
  const lift = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
  };
  stage.addEventListener("pointerup", lift);
  stage.addEventListener("pointercancel", lift);
  stage.addEventListener("lostpointercapture", lift);
  // Safari's own pinch would zoom the page instead of the logo.
  stage.addEventListener("gesturestart", (e) => e.preventDefault());
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const p = at(e);
      crop = zoomCrop(crop, w, h, crop.zoom * Math.exp(-e.deltaY * 0.0015), p.x, p.y, size().view);
      draw();
    },
    { passive: false },
  );
  slider.addEventListener("input", () => {
    crop = zoomCrop(crop, w, h, Number(slider.value), 0, 0, size().view);
    draw();
  });
  const resize = (): void => draw();
  window.addEventListener("resize", resize);
  draw();

  return new Promise((resolve) => {
    sheet.addEventListener("click", (e) => {
      const answer = (e.target as HTMLElement).closest<HTMLElement>("[data-answer]")?.dataset.answer;
      if (!answer) return;
      window.removeEventListener("resize", resize);
      sheet.remove();
      resolve(answer === "yes" ? { ...logo, w, h, crop } : null);
    });
  });
}
