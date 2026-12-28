import { UnknownLogoError, UnknownPosterError } from "../domain/poster-errors.js";
import type { PosterLibrary } from "../domain/poster-library.js";

/** L'affiche doit être déposée à la médiathèque. La question part hors du verrou. */
export async function assertPosterKnown(
  library: PosterLibrary,
  posterUrl: string | null,
): Promise<void> {
  const url = posterUrl?.trim() ?? "";
  if (url !== "" && !(await library.known([url])).has(url)) {
    throw new UnknownPosterError();
  }
}

/** Plusieurs affiches, en une seule question. */
export async function assertPostersKnown(
  library: PosterLibrary,
  posterUrls: readonly (string | null | undefined)[],
): Promise<void> {
  const urls = [...new Set(posterUrls.map((url) => url?.trim() ?? "").filter((url) => url !== ""))];
  if (urls.length === 0) {
    return;
  }
  const known = await library.known(urls);
  if (urls.some((url) => !known.has(url))) {
    throw new UnknownPosterError();
  }
}

/** Chaque logo aussi, en une seule question. */
export async function assertLogosKnown(
  library: PosterLibrary,
  logoUrls: readonly (string | null)[],
): Promise<void> {
  const urls = [...new Set(logoUrls.map((url) => url?.trim() ?? "").filter((url) => url !== ""))];
  if (urls.length === 0) {
    return;
  }
  const known = await library.known(urls);
  if (urls.some((url) => !known.has(url))) {
    throw new UnknownLogoError();
  }
}
