import type { ReplenishmentRule } from "../entities/replenishment-rule.js";

/** Le port d'**écriture** des seuils, par lot : une pose en touche autant qu'un produit a de tailles. */
export abstract class ReplenishmentRuleRepository {
  /** Par SKU ; les retirés compris. Un SKU sans seuil n'a pas d'entrée. */
  abstract loadMany(
    locationId: string,
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, ReplenishmentRule>>;

  abstract saveMany(rules: readonly ReplenishmentRule[]): Promise<void>;
}
