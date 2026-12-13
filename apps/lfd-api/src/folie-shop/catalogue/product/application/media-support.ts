import { UnknownProductImageError } from "../domain/errors/media-errors.js";
import type { ProductImageLibrary } from "../domain/ports/product-image-library.js";

/**
 * Chaque image citée doit être déposée à la médiathèque, avant d'ouvrir le
 * produit : la question part hors de son verrou.
 *
 * @throws {UnknownProductImageError} la première image inconnue, nommée.
 */
export async function assertImagesKnown(
  library: ProductImageLibrary,
  urls: readonly string[],
): Promise<void> {
  const cited = [...new Set(urls.map((url) => url.trim()))];
  if (cited.length === 0) {
    return;
  }
  const known = await library.known(cited);
  const unknown = cited.find((url) => !known.has(url));
  if (unknown !== undefined) {
    throw new UnknownProductImageError(unknown);
  }
}
