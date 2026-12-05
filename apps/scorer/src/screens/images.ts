import { replay, type Match, type MatchEvent, type Team } from "@segnapunti/engine";
import { DEFAULT_PATTERN, PATTERNS, TEAM_COLORS, isHex, isPattern, type Pattern } from "../backdrop";
import { loadEvents, loadMatch } from "../db";
import { editLogo } from "../logo-editor";
import { getLogo, getLook, getPhoto, logoThumb, readLogo, removeLogo, removePhoto, saveLogo, saveLook, savePhoto, type Logo, type Look } from "../logos";
import {
  dropImages,
  fillPreviews,
  loadFont,
  loadImage,
  makeImages,
  ourTeam,
  paintThumb,
  pictureData,
  previewsHtml,
  type ResultImage,
} from "../result-image";
import { initials } from "../result-layout";
import { canShareImages, shareImages } from "../share";
import { esc, textOn, toast } from "../util";

let shown: ResultImage[] | null = null;

/** Label of the button that sends both pictures: where sharing files is impossible, they are downloaded. */
export const imagesButtonLabel = (): string => (canShareImages() ? "Condividi immagini" : "Scarica immagini");

const BAD_PICTURE = "Non riesco ad aprire questa immagine: prova con un PNG o un JPG.";

async function teamRow(match: Match, team: Team): Promise<string> {
  const { name, color } = match[team];
  const logo = await getLogo(name);
  return `
    <li class="logo-row" data-team="${team}">
      ${logoThumb(logo, initials(name), color, textOn(color))}
      <span class="logo-name">${esc(name)}</span>
      <span class="logo-actions">
        <label class="btn">Scegli logo<input type="file" accept="image/*" data-pick="${team}" hidden /></label>
        ${logo ? `<button class="btn" data-edit-logo="${team}">Modifica logo</button><button class="btn" data-remove-logo="${team}">Togli logo</button>` : ""}
      </span>
    </li>`;
}

function backdropChoices(look: Look, hasPhoto: boolean): string {
  return PATTERNS.map(
    ({ id, label }) => `
      <label class="backdrop-choice${id === "foto" && !hasPhoto ? " empty" : ""}">
        <input type="radio" name="sfondo" value="${id}" ${look.pattern === id ? "checked" : ""} />
        <canvas width="120" data-thumb="${id}" aria-hidden="true"></canvas>
        <span>${esc(label)}</span>
      </label>`,
  ).join("");
}

function colorChoices(look: Look, matchColor: string): string {
  const options = [{ label: "Partita", color: "" }, ...TEAM_COLORS];
  const other = look.color && !TEAM_COLORS.some((c) => c.color === look.color) ? look.color : null;
  return `${options
    .map(
      ({ label, color }) => `
      <label class="swatch">
        <input type="radio" name="colore" value="${color}" ${(look.color ?? "") === color ? "checked" : ""} />
        <i style="background:${esc(color || matchColor)}"></i><span>${esc(label)}</span>
      </label>`,
    )
    .join("")}
    <label class="swatch other${other ? " picked" : ""}">
      <input type="color" value="${esc(other ?? look.color ?? matchColor)}" aria-label="Altro colore" />
      <span>Altro</span>
    </label>`;
}

/** Result pictures of a finished match: background, our team's colour and the logos of the two teams. */
export async function imagesScreen(root: HTMLElement, id: string): Promise<void> {
  const match = await loadMatch(id);
  if (!match) {
    location.hash = "#/";
    return;
  }
  const events: MatchEvent[] = await loadEvents(id);
  const { state } = replay(match, events);
  dropImages(shown);
  shown = null;
  const ours = ourTeam(match);
  const ourName = match[ours].name;
  let look = await getLook(ourName);
  const photoSrc = await getPhoto(ourName);

  root.innerHTML = `
    <main class="page images">
      <header class="page-head"><h1>Immagini per Instagram</h1></header>
      ${state.over ? "" : `<p class="notice">La partita non è finita: le immagini mostrano i set chiusi finora.</p>`}
      <div class="images-grid">
        <section class="images-show">
          ${previewsHtml(null, true)}
          <div class="actions">
            <button class="btn primary" id="share-images" disabled>${imagesButtonLabel()}</button>
            <button class="btn" id="back">Indietro</button>
          </div>
        </section>
        <section class="images-options">
          <h2>Sfondo</h2>
          <div class="backdrops" role="radiogroup" aria-label="Sfondo">${backdropChoices(look, Boolean(photoSrc))}</div>
          <div class="photo-actions">
            <label class="btn">Carica immagine<input type="file" accept="image/*" id="photo" hidden /></label>
            ${photoSrc ? `<button class="btn" id="remove-photo">Togli immagine</button>` : ""}
          </div>
          <h2>Colore della squadra: ${esc(ourName)}</h2>
          <div class="swatches" role="radiogroup" aria-label="Colore della squadra">${colorChoices(look, match[ours].color)}</div>
          <p class="hint">Sfondo e colore valgono solo per le immagini di ${esc(ourName)} e restano su questo dispositivo. Il tabellone non cambia.</p>
          <h2>Loghi</h2>
          <ul class="logos">${(await teamRow(match, "home")) + (await teamRow(match, "guest"))}</ul>
          <p class="hint">Il logo resta su questo dispositivo e torna da solo in ogni partita con lo stesso nome di squadra.</p>
        </section>
      </div>
    </main>`;

  const share = root.querySelector<HTMLButtonElement>("#share-images")!;
  share.addEventListener("click", () => {
    if (shown) void shareImages(shown.map((i) => i.file));
  });
  root.querySelector("#back")!.addEventListener("click", () => {
    if (history.length > 1) history.back();
    else location.hash = `#/report/${encodeURIComponent(id)}`;
  });

  // The pictures, made again after every choice; only the latest ones stay.
  let job = 0;
  const refresh = async (): Promise<void> => {
    const mine = (job += 1);
    share.disabled = true;
    try {
      const images = await makeImages(match, events);
      if (mine !== job || !root.contains(share)) return dropImages(images);
      dropImages(shown);
      shown = images;
      fillPreviews(root, images);
      share.disabled = false;
    } catch {
      toast("Non riesco a preparare le immagini.");
    }
  };

  // Small previews of every background, in our team's colour.
  const photo = photoSrc ? await loadImage(photoSrc) : null;
  const paintThumbs = async (): Promise<void> => {
    await loadFont();
    const data = pictureData(match, events, look);
    root.querySelectorAll<HTMLCanvasElement>("canvas[data-thumb]").forEach((canvas) => {
      paintThumb(canvas, data, canvas.dataset.thumb as Pattern, photo);
    });
  };

  const photoInput = root.querySelector<HTMLInputElement>("#photo")!;
  const setLook = async (next: Look): Promise<void> => {
    // The pictures on screen are out of date until the new ones are made.
    share.disabled = true;
    look = next;
    await saveLook(ourName, look);
  };

  root.querySelectorAll<HTMLInputElement>('input[name="sfondo"]').forEach((radio) =>
    radio.addEventListener("change", async () => {
      if (!isPattern(radio.value)) return;
      if (radio.value === "foto" && !photo) {
        // No photo yet: choosing "Foto" means choosing one.
        root.querySelector<HTMLInputElement>(`input[name="sfondo"][value="${look.pattern}"]`)!.checked = true;
        photoInput.click();
        return;
      }
      await setLook({ ...look, pattern: radio.value });
      await refresh();
    }),
  );
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    try {
      await savePhoto(ourName, file);
    } catch {
      toast(BAD_PICTURE);
      return;
    }
    await setLook({ ...look, pattern: "foto" });
    await imagesScreen(root, id);
  });
  root.querySelector("#remove-photo")?.addEventListener("click", async () => {
    await removePhoto(ourName);
    if (look.pattern === "foto") await setLook({ ...look, pattern: DEFAULT_PATTERN });
    await imagesScreen(root, id);
  });

  const colorInput = root.querySelector<HTMLInputElement>('.swatch input[type="color"]')!;
  const setColor = async (color: string | null): Promise<void> => {
    await setLook({ ...look, color });
    colorInput.closest(".swatch")!.classList.toggle("picked", Boolean(color) && !TEAM_COLORS.some((c) => c.color === color));
    await paintThumbs();
    await refresh();
  };
  root.querySelectorAll<HTMLInputElement>('input[name="colore"]').forEach((radio) =>
    radio.addEventListener("change", () => void setColor(radio.value || null)),
  );
  colorInput.addEventListener("change", () => {
    if (!isHex(colorInput.value)) return;
    root.querySelectorAll<HTMLInputElement>('input[name="colore"]').forEach((radio) => (radio.checked = false));
    void setColor(colorInput.value.toLowerCase());
  });

  // Logos: a new one opens the editor; "Modifica logo" opens it again on the saved picture.
  const keepLogo = async (team: Team, logo: Logo | undefined): Promise<void> => {
    const cut = logo ? await editLogo(logo) : null;
    if (!cut) return;
    await saveLogo(match[team].name, cut);
    await imagesScreen(root, id);
  };
  root.querySelectorAll<HTMLInputElement>("[data-pick]").forEach((input) =>
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      let logo: Logo;
      try {
        logo = await readLogo(file);
      } catch {
        toast(BAD_PICTURE);
        return;
      }
      await keepLogo(input.dataset.pick as Team, logo);
    }),
  );
  root.querySelectorAll<HTMLElement>("[data-edit-logo]").forEach((button) =>
    button.addEventListener("click", async () => {
      const team = button.dataset.editLogo as Team;
      await keepLogo(team, await getLogo(match[team].name));
    }),
  );
  root.querySelectorAll<HTMLElement>("[data-remove-logo]").forEach((button) =>
    button.addEventListener("click", async () => {
      await removeLogo(match[button.dataset.removeLogo as Team].name);
      await imagesScreen(root, id);
    }),
  );

  await paintThumbs();
  await refresh();
}
