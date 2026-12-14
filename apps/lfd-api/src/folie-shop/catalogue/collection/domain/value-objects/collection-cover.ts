import { InvalidCollectionCoverError } from "../errors/collection-errors.js";

/**
 * L'URL de médiathèque d'une couverture, sans blanc autour : c'est l'identité
 * d'une image à la médiathèque (`plan-catalogue.md`, § 5.8). Vide, ce n'est
 * pas une image.
 *
 * @throws {InvalidCollectionCoverError}
 */
export function coverUrlOf(url: string): string {
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    throw new InvalidCollectionCoverError();
  }
  return trimmed;
}
