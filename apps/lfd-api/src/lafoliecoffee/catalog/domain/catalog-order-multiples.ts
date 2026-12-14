/**
 * **Le multiple de commande d'un article**, tel que le référentiel le publie
 * (fil v20, `documentation/catalogue/plan-multiple-de-commande.md`) : en
 * pièces, un multiple par clientèle — la quantité commandée d'un SKU doit en
 * être un multiple. EFFECTIF — l'héritage du défaut est résolu là-bas, et un
 * article au poids n'en porte jamais. `null` = aucun multiple, y compris pour
 * un article reçu avant le fil v20.
 *
 * Dans son fichier pour que le port de lecture et l'entité le partagent sans
 * s'importer l'un l'autre, comme `CatalogMinQuantities`.
 */
export interface CatalogOrderMultiples {
  readonly pro: number | null;
  readonly public: number | null;
}

/** Ce que porte un article reçu avant le fil v20, ou sans multiple. */
export const NO_CATALOG_ORDER_MULTIPLES: CatalogOrderMultiples = { pro: null, public: null };

/** **Le multiple de qui commande** — celui de sa clientèle. `null` = aucun multiple. */
export function orderMultipleFor(
  multiples: CatalogOrderMultiples,
  audience: keyof CatalogOrderMultiples,
): number | null {
  return multiples[audience];
}
