import type { Product } from "../entities/product.js";

/**
 * **Ce que la fiche et les galeries disent à la publication** (`plan-catalogue.md`,
 * § 5.6) : deux questions pures, que la règle de publication posera. Elles
 * ne refusent rien ici — un brouillon incomplet s'enregistre — et c'est la
 * publication qui décide, avec le gabarit de la catégorie, si un manque
 * l'arrête.
 */

/** La composition est-elle dite ? (Exigée à la publication si le gabarit l'exige.) */
export function hasComposition(product: Product): boolean {
  return product.presentation.garment.composition !== null;
}

/**
 * Les couleurs **actives** sans image, dans l'ordre de l'axe : celles de
 * l'axe que porte au moins une déclinaison active. Une couleur de l'axe
 * qu'aucune déclinaison active ne porte ne se vend pas, et n'a pas à se
 * montrer ; une couleur retirée de l'axe n'est plus proposée du tout.
 *
 * @returns les identifiants des couleurs à illustrer ; vide : chaque couleur active a son image.
 */
export function missingColourImages(product: Product): readonly string[] {
  const sold = new Set(
    product.variants.flatMap((variant) =>
      variant.status === "active" && variant.colourId !== null ? [variant.colourId] : [],
    ),
  );
  const { galleries } = product.presentation;
  return product.axes.colourIds.filter(
    (colourId) => sold.has(colourId) && galleries.colour(colourId).length === 0,
  );
}
