/**
 * **Les articles qui donnent droit au cadeau** : ceux de l'opération, sauf les
 * déclinaisons du produit offert — acheter un cidre ne donne pas de cidre.
 *
 * La seule règle d'éligibilité : l'annonce, le devis, la passation et la
 * modification la lisent toutes ici.
 *
 * @param products le produit de chaque article ; un article absent est d'un
 *   produit inconnu, donc d'un autre que l'offert.
 */
export function eligibleSkusOf(
  operationSkus: readonly string[],
  offeredProductId: string | null,
  products: ReadonlyMap<string, string>,
): readonly string[] {
  return offeredProductId === null
    ? operationSkus
    : operationSkus.filter((sku) => products.get(sku) !== offeredProductId);
}
