import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";

/** Le livré d'une correction vivante : ce qui est parti, et les gestes commerciaux dessus. */
export interface CorrectedDeparture {
  readonly departing: readonly DepartingQuantity[];
  /** Dans l'ordre de leurs rangs ; vide sans geste. */
  readonly gestures: readonly DepartingGesture[];
}

/**
 * Port de **lecture** du livré corrigé, pour les écrivains du bon
 * (`DepartureSources`) : ce qui est vraiment parti et ses gestes, sans les ajustements
 * d'argent, qui se relisent sur la commande. Séparé de l'écriture (ISP).
 */
export abstract class DeliveredCorrectionsReader {
  /** Le livré de la correction vivante de ces commandes ; une commande sans correction n'y est pas. */
  abstract liveDepartingFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, CorrectedDeparture>>;
}
