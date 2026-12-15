import type { LandedCost } from "../entities/landed-costs.js";

export interface LandedCostsView {
  readonly shipmentId: string;
  readonly reference: string;
  /** Les frais qui comptent, dans l'ordre de saisie. */
  readonly costs: readonly Omit<LandedCost, "withdrawnAt">[];
  /** Leur somme, en centimes d'euro. */
  readonly totalCents: number;
}

/** Le port de **lecture des frais** d'un conteneur, sous `folie_shop_stock_value` (`plan-stock.md`, § 2). */
export abstract class LandedCostsReader {
  abstract of(shipmentId: string): Promise<LandedCostsView | null>;
}
