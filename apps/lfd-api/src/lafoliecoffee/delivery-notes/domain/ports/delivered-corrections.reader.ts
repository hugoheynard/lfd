import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";

/**
 * Port de **lecture** du livré corrigé, pour les écrivains du bon
 * (`DepartureSources`) : ce qui est vraiment parti, sans les ajustements
 * d'argent, qui se relisent sur la commande. Séparé de l'écriture (ISP).
 */
export abstract class DeliveredCorrectionsReader {
  /** Le livré de la correction vivante de ces commandes ; une commande sans correction n'y est pas. */
  abstract liveDepartingFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DepartingQuantity[]>>;
}
