import { CategorySlugTakenError } from "../errors/category-errors.js";

/** Ce qu'il faut savoir de la catégorie qui tient — ou a tenu — une adresse. */
export interface CategorySlugHolder {
  readonly categoryId: string;
  readonly name: string;
  readonly status: "active" | "archived" | "deleted";
  /** `true` si c'est son adresse courante, `false` pour une ancienne qui redirige. */
  readonly current: boolean;
}

/**
 * Refuse une adresse tenue par une AUTRE catégorie, courante ou ancienne,
 * même supprimée (`plan-catalogue.md`, § 5.9) : une adresse n'est jamais
 * reprise. Reprendre une de SES anciennes adresses est permis.
 *
 * @throws {CategorySlugTakenError}
 */
export function assertCategorySlugFree(
  slug: string,
  holder: CategorySlugHolder | null,
  selfId: string,
): void {
  if (holder !== null && holder.categoryId !== selfId) {
    throw new CategorySlugTakenError(slug, holder);
  }
}
