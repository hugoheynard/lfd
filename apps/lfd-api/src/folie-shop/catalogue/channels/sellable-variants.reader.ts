/** Ce qu'on peut dire d'un SKU au panier ou au stock. */
export interface Sellability {
  /** Active : ni arrêtée, ni supprimée. */
  readonly active: boolean;
  readonly productPublished: boolean;
  /** Les deux, et un prix : un client peut l'acheter. */
  readonly sellable: boolean;
}

/**
 * **Ces déclinaisons se vendent-elles ?** (`plan-catalogue.md`, § 6) Par lot
 * de SKU, en une requête : pour le panier et le stock. Le stock lui-même
 * n'entre pas dans la réponse : le catalogue ne le connaît pas.
 */
export abstract class SellableVariantsReader {
  /** Un SKU inconnu ou supprimé n'a pas d'entrée : il n'existe pas. */
  abstract sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>>;
}
