import {
  DiscontinuedSkuError,
  UnknownSkuError,
  VirtualKitNotOrderableError,
} from "./purchasing-shared-errors.js";

/** Ce que les achats doivent savoir d'un SKU : existe-t-il, est-il arrêté, est-ce un kit monté à la vente ? */
export interface SkuStanding {
  /** Ni arrêtée, ni supprimée. */
  readonly active: boolean;
  /** Un kit virtuel : il n'a pas de stock à lui, ses composants s'achètent à sa place (§ 7.5). */
  readonly virtualKit?: boolean | undefined;
}

/**
 * Un carton ou une ligne de commande ne vise qu'un SKU qui existe et n'est
 * pas arrêté (`plan-stock.md`, § 4.3), lu au geste qui l'écrit.
 *
 * @param standings le catalogue, par SKU ; un SKU absent n'existe pas.
 * @throws {UnknownSkuError} un SKU n'existe pas au catalogue.
 * @throws {DiscontinuedSkuError} un SKU est arrêté.
 * @throws {VirtualKitNotOrderableError} un SKU est un kit virtuel.
 */
export function assertOrderable(
  skus: readonly string[],
  standings: ReadonlyMap<string, SkuStanding>,
): void {
  for (const sku of skus) {
    const standing = standings.get(sku);
    if (standing === undefined) {
      throw new UnknownSkuError(sku);
    }
    if (!standing.active) {
      throw new DiscontinuedSkuError(sku);
    }
    if (standing.virtualKit === true) {
      throw new VirtualKitNotOrderableError(sku);
    }
  }
}
