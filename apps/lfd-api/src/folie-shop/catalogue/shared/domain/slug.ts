import { InvalidSlugError } from "./shared-errors.js";

/** La longueur d'une adresse de page, au plus (`plan-catalogue.md`, § 5.5). */
export const SLUG_MAX_LENGTH = 80;

// Minuscules, chiffres, tirets ; ni en tête ni en fin.
const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u;

/**
 * **L'adresse d'une page** de la boutique (`/t-shirts-enfant`) — § 5.5 et
 * § 5.9 du plan. Elle ne se traduit pas (§ 9.4) : une adresse par langue
 * serait un sujet de référencement à part.
 *
 * L'unicité n'est PAS ici : elle vaut **par type de page**. Les catégories
 * ont leur espace (`folie_shop.category_slug`), les produits auront le leur ;
 * une même adresse peut désigner une catégorie et un produit, la boutique les
 * route sous des chemins distincts.
 */
export class Slug {
  private constructor(readonly value: string) {}

  /** @throws {InvalidSlugError} une adresse hors de la forme. */
  static of(raw: string): Slug {
    const value = raw.trim();
    if (value.length > SLUG_MAX_LENGTH || !SLUG.test(value)) {
      throw new InvalidSlugError(raw, SLUG_MAX_LENGTH);
    }
    return new Slug(value);
  }

  equals(other: Slug): boolean {
    return this.value === other.value;
  }
}
