import { UnknownPosterError } from "../domain/poster-errors.js";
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
