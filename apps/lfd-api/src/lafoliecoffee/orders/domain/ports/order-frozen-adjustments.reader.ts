import type { FrozenOrderAdjustments } from "./shortfall-decision.reader.js";

/**
 * **Les règles d'argent figées d'une commande** — remises de panier, frais,
 * surtaxe, mode de TVA du port, TTC d'une commande `exact_ht` —, celles avec
 * lesquelles un bon recompose ce qui est parti. Port de lecture déclaré par
 * les commandes, qui possèdent `orders` ; lu par les bons de livraison pour
 * le livré corrigé (`plan-pointage-avant-facture.md`, § 34), avec la même
 * sélection que la décision de départ.
 */
export abstract class OrderFrozenAdjustmentsReader {
  /** Les règles de ces commandes ; une commande inconnue n'y est pas. */
  abstract adjustmentsFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, FrozenOrderAdjustments>>;
}
