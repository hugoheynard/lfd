import { CollectionSlugTakenError } from "../errors/collection-errors.js";

/** Ce qu'il faut savoir de la collection qui tient — ou a tenu — une adresse. */
export interface CollectionSlugHolder {
  readonly collectionId: string;
  readonly name: string;
  readonly status: "active" | "archived" | "deleted";
  /** `true` si c'est son adresse courante, `false` pour une ancienne qui redirige. */
  readonly current: boolean;
}

/**
 * Refuse une adresse tenue par une AUTRE collection, courante ou ancienne,
 * même supprimée (`plan-catalogue.md`, § 5.9) : une adresse n'est jamais
 * reprise. Reprendre une de SES anciennes adresses est permis.
 *
 * @throws {CollectionSlugTakenError}
 */
export function assertCollectionSlugFree(
  slug: string,
  holder: CollectionSlugHolder | null,
  selfId: string,
): void {
  if (holder !== null && holder.collectionId !== selfId) {
    throw new CollectionSlugTakenError(slug, holder);
  }
}

/**
 * Les anciennes adresses après le passage de `current` à `next` : la courante
 * y entre, et `next` en sort si c'était une des siennes (elle redevient la
 * courante). Elles redirigent vers la courante (§ 5.9).
 */
export function formerSlugsAfter(
  former: readonly string[],
  current: string,
  next: string,
): readonly string[] {
  return [...former.filter((slug) => slug !== next), current];
}
